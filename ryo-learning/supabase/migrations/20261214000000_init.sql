-- =====================================================================
-- RYO LEARNING 初期スキーマ
-- - 公式（初期）教材: owner_id IS NULL。全ユーザーが参照のみ可能
-- - 利用者の教材・学習記録: owner_id / user_id = auth.uid() の行のみ操作可能（RLS）
-- - 学習記録 review_logs は追記型。id はクライアント生成 UUID（二重登録防止）
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- 共通: updated_at 自動更新 ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- users（auth.users と 1:1） ----------
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id) values (new.id) on conflict do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.notification_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ---------- 設定 ----------
create table public.user_settings (
  user_id uuid primary key references public.users(id) on delete cascade,
  daily_goal smallint not null default 10 check (daily_goal between 1 and 200),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  retention numeric(3,2) not null default 0.90 check (retention between 0.80 and 0.97),
  fiscal_year_view smallint check (fiscal_year_view between 1989 and 2100),
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.notification_settings (
  user_id uuid primary key references public.users(id) on delete cascade,
  enabled boolean not null default false,
  timezone text not null default 'Asia/Tokyo',
  news_enabled boolean not null default true,
  news_time time not null default '08:00',
  new_enabled boolean not null default true,
  new_time time not null default '12:30',
  new_count smallint not null default 5 check (new_count between 1 and 50),
  review_enabled boolean not null default true,
  review_time time not null default '19:00',
  last_sent jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);

-- ---------- 教材 ----------
create table public.categories (
  id text primary key,
  name text not null,
  short text not null,
  description text not null,
  target smallint not null,
  sort_order smallint not null,
  glyph text not null
);

create table public.terms (
  uid uuid primary key default gen_random_uuid(),
  key text not null check (char_length(key) between 1 and 100),
  owner_id uuid references public.users(id) on delete cascade,
  category_id text not null references public.categories(id),
  term text not null check (char_length(term) between 1 and 200),
  reading text not null,
  summary text not null,
  detail text not null,
  purpose text not null,
  example text not null,
  usage text not null,
  pitfalls text not null,
  related text[] not null default '{}',
  sources jsonb not null default '[]'::jsonb,
  fiscal_year smallint check (fiscal_year between 1989 and 2100),
  fiscal_year_kind text check (fiscal_year_kind in ('calendar', 'fiscal')),
  valid_until date,
  previous jsonb,
  last_verified date not null,
  level smallint not null check (level between 1 and 3),
  status text not null default 'unverified'
    check (status in ('verified', 'unverified', 'pending_review', 'needs_update', 'rejected')),
  custom boolean not null default false,
  version integer not null default 1 check (version >= 1),
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint terms_owner_key_unique unique nulls not distinct (owner_id, key),
  -- 確認済みにするには根拠資料が必要
  constraint terms_verified_needs_source check (status <> 'verified' or jsonb_array_length(sources) > 0)
);
create index terms_category_idx on public.terms(category_id);
create index terms_owner_idx on public.terms(owner_id);
create index terms_status_idx on public.terms(status);

create table public.term_relationships (
  id bigint generated always as identity primary key,
  owner_id uuid references public.users(id) on delete cascade,
  from_key text not null,
  to_key text not null,
  relation text not null default 'related',
  constraint term_rel_unique unique nulls not distinct (owner_id, from_key, to_key),
  constraint term_rel_no_self check (from_key <> to_key)
);
create index term_rel_from_idx on public.term_relationships(from_key);
create index term_rel_to_idx on public.term_relationships(to_key);

create table public.legal_sources (
  id bigint generated always as identity primary key,
  owner_id uuid references public.users(id) on delete cascade,
  term_key text not null,
  title text not null,
  url text not null check (url ~ '^https://'),
  publisher text not null,
  constraint legal_sources_unique unique nulls not distinct (owner_id, term_key, url)
);
create index legal_sources_term_idx on public.legal_sources(term_key);

create table public.questions (
  uid uuid primary key default gen_random_uuid(),
  key text not null check (char_length(key) between 1 and 100),
  owner_id uuid references public.users(id) on delete cascade,
  term_key text not null,
  category_id text not null references public.categories(id),
  type text not null check (type in ('flashcard', 'choice', 'truefalse', 'cloze', 'journal', 'numeric', 'simulation')),
  level smallint not null check (level between 1 and 3),
  prompt text not null,
  explanation text not null,
  -- 形式ごとの内容（answer / accepted / lines / choices など）
  payload jsonb not null default '{}'::jsonb,
  status text check (status in ('verified', 'unverified', 'pending_review', 'needs_update', 'rejected')),
  fiscal_year smallint,
  custom boolean not null default false,
  version integer not null default 1,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_owner_key_unique unique nulls not distinct (owner_id, key)
);
create index questions_category_idx on public.questions(category_id);
create index questions_term_idx on public.questions(term_key);
create index questions_owner_idx on public.questions(owner_id);

create table public.question_choices (
  id bigint generated always as identity primary key,
  owner_id uuid references public.users(id) on delete cascade,
  question_key text not null,
  position smallint not null,
  text text not null,
  is_correct boolean not null,
  reason text not null,
  constraint question_choices_unique unique nulls not distinct (owner_id, question_key, position)
);
create index question_choices_q_idx on public.question_choices(question_key);

-- terms.related / sources から関係テーブルを自動で保守する
create or replace function public.sync_term_children() returns trigger
language plpgsql as $$
begin
  delete from public.term_relationships where owner_id is not distinct from new.owner_id and from_key = new.key;
  delete from public.legal_sources where owner_id is not distinct from new.owner_id and term_key = new.key;
  if not new.deleted then
    insert into public.term_relationships (owner_id, from_key, to_key)
      select new.owner_id, new.key, r from unnest(new.related) as r where r <> new.key
      on conflict do nothing;
    insert into public.legal_sources (owner_id, term_key, title, url, publisher)
      select new.owner_id, new.key, s->>'title', s->>'url', coalesce(s->>'publisher', '')
      from jsonb_array_elements(new.sources) as s
      where (s->>'url') ~ '^https://'
      on conflict do nothing;
  end if;
  return new;
end $$;

create or replace function public.sync_question_choices() returns trigger
language plpgsql as $$
begin
  delete from public.question_choices where owner_id is not distinct from new.owner_id and question_key = new.key;
  if new.type = 'choice' and not new.deleted then
    insert into public.question_choices (owner_id, question_key, position, text, is_correct, reason)
      select new.owner_id, new.key, (c.ord - 1)::smallint, c.v->>'text', (c.v->>'correct')::boolean, c.v->>'reason'
      from jsonb_array_elements(new.payload->'choices') with ordinality as c(v, ord);
  end if;
  return new;
end $$;

-- ---------- 学習記録 ----------
create table public.review_logs (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  question_key text not null,
  grade smallint not null check (grade between 1 and 4),
  correct boolean not null,
  reviewed_at timestamptz not null,
  duration_ms integer not null default 0 check (duration_ms between 0 and 86400000),
  session_id uuid,
  device_id text,
  created_at timestamptz not null default now()
);
create index review_logs_user_time_idx on public.review_logs(user_id, reviewed_at);
create index review_logs_user_q_idx on public.review_logs(user_id, question_key);
create index review_logs_created_idx on public.review_logs(user_id, created_at);

create table public.review_schedules (
  user_id uuid not null references public.users(id) on delete cascade,
  question_key text not null,
  due timestamptz not null,
  stability double precision not null,
  difficulty double precision not null,
  scheduled_days integer not null,
  learning_steps integer not null default 0,
  reps integer not null,
  lapses integer not null,
  state text not null check (state in ('new', 'learning', 'review', 'relearning')),
  last_review timestamptz,
  last_log_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_key)
);
create index review_schedules_due_idx on public.review_schedules(user_id, due);

create table public.learning_sessions (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  items text[] not null default '{}',
  position integer not null default 0,
  answered integer not null default 0,
  correct integer not null default 0,
  duration_ms bigint not null default 0,
  mode text not null default 'auto',
  status text not null check (status in ('active', 'done', 'abandoned')),
  updated_at timestamptz not null default now()
);
create index learning_sessions_user_idx on public.learning_sessions(user_id, started_at desc);

create table public.daily_goals (
  user_id uuid not null references public.users(id) on delete cascade,
  day date not null,
  goal smallint not null,
  done integer not null default 0,
  correct integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table public.bookmarks (
  user_id uuid not null references public.users(id) on delete cascade,
  term_key text not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, term_key)
);

-- ---------- AI・ニュース ----------
create table public.ai_conversations (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  term_key text,
  title text not null default '',
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index ai_conversations_user_idx on public.ai_conversations(user_id, updated_at desc);

create table public.news_articles (
  id text primary key,
  title text not null,
  source text not null,
  url text not null check (url ~ '^https://'),
  published_at timestamptz not null,
  explainer jsonb,
  related_term_keys text[] not null default '{}',
  sample boolean not null default false,
  fetched_at timestamptz not null default now()
);
create index news_published_idx on public.news_articles(published_at desc);

-- 法改正候補（cron が公的資料の新着から検出。全ユーザー共通・参照のみ）
create table public.law_change_candidates (
  id text primary key,
  title text not null,
  source text not null,
  url text not null check (url ~ '^https://'),
  published_at timestamptz not null,
  matched_keywords text[] not null default '{}',
  affected_term_keys text[] not null default '{}',
  detected_at timestamptz not null default now()
);
create index law_candidates_detected_idx on public.law_change_candidates(detected_at desc);

-- ---------- 更新履歴・確認キュー ----------
create table public.content_versions (
  id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('term', 'question')),
  entity_key text not null,
  version integer not null,
  snapshot jsonb not null,
  reason text not null default '',
  changed_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index content_versions_entity_idx on public.content_versions(user_id, entity_key, version desc);

create table public.content_reviews (
  id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('ai_generated', 'law_change', 'news', 'user_edit')),
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  terms jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  notes text[] not null default '{}',
  affected_term_keys text[] not null default '{}',
  source_url text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index content_reviews_status_idx on public.content_reviews(user_id, status);

-- ---------- APIレート制限（サーバーレス環境でインスタンス間共有） ----------
create table public.api_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (bucket, window_start)
);

create or replace function public.check_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  c integer;
begin
  insert into public.api_rate_limits (bucket, window_start, count) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set count = api_rate_limits.count + 1
  returning count into c;
  delete from public.api_rate_limits where window_start < now() - interval '2 days';
  return c <= p_limit;
end $$;
revoke all on function public.check_rate_limit(text, integer, integer) from public;

-- ---------- トリガー ----------
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger terms_children after insert or update on public.terms
  for each row execute function public.sync_term_children();
create trigger questions_choices after insert or update on public.questions
  for each row execute function public.sync_question_choices();

do $$
declare t text;
begin
  foreach t in array array['users','user_settings','notification_settings','terms','questions','review_schedules',
    'learning_sessions','daily_goals','bookmarks','ai_conversations','content_reviews']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.users enable row level security;
alter table public.user_settings enable row level security;
alter table public.notification_settings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.categories enable row level security;
alter table public.terms enable row level security;
alter table public.term_relationships enable row level security;
alter table public.legal_sources enable row level security;
alter table public.questions enable row level security;
alter table public.question_choices enable row level security;
alter table public.review_logs enable row level security;
alter table public.review_schedules enable row level security;
alter table public.learning_sessions enable row level security;
alter table public.daily_goals enable row level security;
alter table public.bookmarks enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.news_articles enable row level security;
alter table public.law_change_candidates enable row level security;
alter table public.content_versions enable row level security;
alter table public.content_reviews enable row level security;
alter table public.api_rate_limits enable row level security;

-- 自分の行だけ（user_id = auth.uid()）
do $$
declare t text;
begin
  foreach t in array array['user_settings','notification_settings','push_subscriptions','review_logs','review_schedules',
    'learning_sessions','daily_goals','bookmarks','ai_conversations','content_versions','content_reviews']
  loop
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_own', t);
  end loop;
end $$;

create policy users_select_own on public.users for select to authenticated using (id = (select auth.uid()));
create policy users_update_own on public.users for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 学習記録は追記のみ（更新・削除はさせない。削除はアカウント削除のカスケードのみ）
drop policy review_logs_own on public.review_logs;
create policy review_logs_select on public.review_logs for select to authenticated using (user_id = (select auth.uid()));
create policy review_logs_insert on public.review_logs for insert to authenticated with check (user_id = (select auth.uid()));

-- 公式教材は参照のみ、自分の教材は全操作
create policy categories_read on public.categories for select to anon, authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['terms','questions','term_relationships','legal_sources','question_choices']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (owner_id is null or owner_id = (select auth.uid()))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t || '_delete', t);
  end loop;
end $$;

create policy news_read on public.news_articles for select to authenticated using (true);
create policy law_candidates_read on public.law_change_candidates for select to authenticated using (true);
-- api_rate_limits: ポリシーなし＝ service_role と security definer 関数のみアクセス可

-- 権限
revoke all on all tables in schema public from anon;
grant select on public.categories to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.api_rate_limits from authenticated;
grant usage on all sequences in schema public to authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
