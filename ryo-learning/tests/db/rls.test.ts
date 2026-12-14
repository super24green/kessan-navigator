/**
 * マイグレーション・RLS の検証（scripts/test-db.sh から実行）
 * 実際の PostgreSQL 上で、authenticated ロール＋JWTクレームを切り替えて他ユーザーのデータへのアクセスが拒否されることを確認する。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
const pool = new pg.Pool({ connectionString: url });
const alice = randomUUID();
const bob = randomUUID();

/** 指定ユーザーとして（RLS 有効の authenticated ロールで）SQL を実行 */
async function asUser<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(uid ? "set local role authenticated" : "set local role anon");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role: "authenticated" } : { role: "anon" })]);
    const r = await c.query(sql, params);
    await c.query("commit");
    return r.rows as T[];
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL is required (run via npm run test:db)");
  await pool.query("insert into auth.users (id, email) values ($1, 'alice@example.test'), ($2, 'bob@example.test')", [alice, bob]);
});
afterAll(async () => {
  await pool.end();
});

describe("初期データ", () => {
  it("9分野と初期教材が投入されている", async () => {
    const [c] = (await pool.query("select count(*)::int n from public.categories")).rows;
    expect(c.n).toBe(9);
    const [t] = (await pool.query("select count(*)::int n from public.terms where owner_id is null")).rows;
    expect(t.n).toBeGreaterThan(0);
    const [rel] = (await pool.query("select count(*)::int n from public.term_relationships where owner_id is null")).rows;
    expect(rel.n).toBeGreaterThan(0);
    const [ch] = (await pool.query("select count(*)::int n from public.question_choices where owner_id is null")).rows;
    expect(ch.n).toBeGreaterThan(0);
    const [src] = (await pool.query("select count(*)::int n from public.legal_sources where owner_id is null")).rows;
    expect(src.n).toBeGreaterThan(0);
  });

  it("サインアップ時に users / user_settings / notification_settings が作られる", async () => {
    const rows = await asUser<{ daily_goal: number }>(alice, "select daily_goal from public.user_settings");
    expect(rows).toHaveLength(1);
    expect(rows[0].daily_goal).toBe(10);
    const n = await asUser(alice, "select * from public.notification_settings");
    expect(n).toHaveLength(1);
  });
});

describe("他ユーザーのデータへのアクセス拒否（RLS）", () => {
  const logId = randomUUID();

  it("自分の学習記録は登録・参照できる", async () => {
    await asUser(alice, "insert into public.review_logs (id, user_id, question_key, grade, correct, reviewed_at) values ($1, $2, 'nc-q001', 3, true, now())", [logId, alice]);
    const rows = await asUser(alice, "select id from public.review_logs");
    expect(rows).toHaveLength(1);
  });

  it("他人の学習記録は見えない", async () => {
    const rows = await asUser(bob, "select id from public.review_logs");
    expect(rows).toHaveLength(0);
  });

  it("他人名義で学習記録を登録できない", async () => {
    await expect(
      asUser(bob, "insert into public.review_logs (id, user_id, question_key, grade, correct, reviewed_at) values ($1, $2, 'nc-q001', 1, false, now())", [randomUUID(), alice]),
    ).rejects.toThrow(/row-level security/);
  });

  it("学習記録は追記のみ（本人でも更新・削除できない）", async () => {
    const upd = await asUser(alice, "update public.review_logs set grade = 4 where id = $1 returning id", [logId]);
    expect(upd).toHaveLength(0);
    const del = await asUser(alice, "delete from public.review_logs where id = $1 returning id", [logId]);
    expect(del).toHaveLength(0);
  });

  it("同じIDの学習記録は二重登録されない（on conflict do nothing）", async () => {
    await asUser(alice, "insert into public.review_logs (id, user_id, question_key, grade, correct, reviewed_at) values ($1, $2, 'nc-q001', 3, true, now()) on conflict (id) do nothing", [logId, alice]);
    const rows = await asUser(alice, "select id from public.review_logs where id = $1", [logId]);
    expect(rows).toHaveLength(1);
  });

  it("他人の設定・お気に入り・AI会話・確認キューを更新できない", async () => {
    await asUser(alice, "insert into public.bookmarks (user_id, term_key) values ($1, 'nc-kiso')", [alice]);
    await asUser(alice, "insert into public.ai_conversations (id, user_id, title) values ($1, $2, 'test')", [randomUUID(), alice]);
    await asUser(alice, "insert into public.content_reviews (id, user_id, kind, title) values ('r1', $1, 'ai_generated', 'x')", [alice]);
    for (const t of ["bookmarks", "ai_conversations", "content_reviews"]) {
      expect(await asUser(bob, `select * from public.${t}`)).toHaveLength(0);
    }
    const upd = await asUser(bob, "update public.user_settings set daily_goal = 99 where user_id = $1 returning user_id", [alice]);
    expect(upd).toHaveLength(0);
    const [s] = await asUser<{ daily_goal: number }>(alice, "select daily_goal from public.user_settings");
    expect(s.daily_goal).toBe(10);
  });

  it("公式教材は参照できるが、一般ユーザーは編集できない", async () => {
    const rows = await asUser(bob, "select key from public.terms where owner_id is null limit 1");
    expect(rows).toHaveLength(1);
    const upd = await asUser(bob, "update public.terms set summary = 'x' where owner_id is null returning key");
    expect(upd).toHaveLength(0);
    await expect(
      asUser(bob, "insert into public.terms (key, owner_id, category_id, term, reading, summary, detail, purpose, example, usage, pitfalls, last_verified, level) values ('hack', null, 'nencho', 'x','x','x','x','x','x','x','x', current_date, 1)"),
    ).rejects.toThrow(/row-level security/);
  });

  it("自分の教材は追加・編集でき、他人からは見えない", async () => {
    await asUser(alice, "insert into public.terms (key, owner_id, category_id, term, reading, summary, detail, purpose, example, usage, pitfalls, related, sources, last_verified, level, custom) values ('my-term', $1, 'nencho', '自作用語','じさく','s','d','p','e','u','pf', array['nc-kiso'], '[{\"title\":\"t\",\"url\":\"https://www.nta.go.jp/\",\"publisher\":\"国税庁\"}]', current_date, 1, true)", [alice]);
    expect(await asUser(alice, "select key from public.terms where key = 'my-term'")).toHaveLength(1);
    expect(await asUser(bob, "select key from public.terms where key = 'my-term'")).toHaveLength(0);
    // トリガーで関係・根拠資料が保守される
    expect(await asUser(alice, "select * from public.term_relationships where from_key = 'my-term'")).toHaveLength(1);
    expect(await asUser(alice, "select * from public.legal_sources where term_key = 'my-term'")).toHaveLength(1);
    expect(await asUser(bob, "select * from public.legal_sources where term_key = 'my-term'")).toHaveLength(0);
  });

  it("根拠資料のない教材は確認済みにできない", async () => {
    await expect(
      asUser(alice, "insert into public.terms (key, owner_id, category_id, term, reading, summary, detail, purpose, example, usage, pitfalls, last_verified, level, status) values ('no-src', $1, 'nencho', 'x','x','x','x','x','x','x','x', current_date, 1, 'verified')", [alice]),
    ).rejects.toThrow(/terms_verified_needs_source/);
  });

  it("未ログイン（anon）は学習記録・教材を読めない", async () => {
    await expect(asUser(null, "select * from public.review_logs")).rejects.toThrow(/permission denied/);
    await expect(asUser(null, "select * from public.terms")).rejects.toThrow(/permission denied/);
    expect(await asUser(null, "select id from public.categories")).toHaveLength(9);
  });

  it("レート制限テーブルは一般ユーザーから触れない", async () => {
    await expect(asUser(alice, "select * from public.api_rate_limits")).rejects.toThrow(/permission denied/);
  });

  it("レート制限関数は上限で false を返す", async () => {
    const r: boolean[] = [];
    for (let i = 0; i < 3; i++) r.push((await pool.query("select public.check_rate_limit('test', 2, 3600) ok")).rows[0].ok);
    expect(r).toEqual([true, true, false]);
  });

  it("アカウント削除で本人のデータがすべて削除される（他人のデータは残る）", async () => {
    await asUser(bob, "insert into public.review_logs (id, user_id, question_key, grade, correct, reviewed_at) values ($1, $2, 'nc-q002', 3, true, now())", [randomUUID(), bob]);
    await pool.query("delete from auth.users where id = $1", [alice]);
    const left = (await pool.query("select count(*)::int n from public.review_logs where user_id = $1", [alice])).rows[0].n;
    expect(left).toBe(0);
    expect((await pool.query("select count(*)::int n from public.terms where owner_id = $1", [alice])).rows[0].n).toBe(0);
    expect((await pool.query("select count(*)::int n from public.review_logs where user_id = $1", [bob])).rows[0].n).toBe(1);
  });
});
