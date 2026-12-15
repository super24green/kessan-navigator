import "server-only";
import { SEED_TERMS } from "../content";
import type { NewsArticle } from "../db/schema";
import { BASE_SYSTEM, generateStructured, quote } from "../ai/server";
import { NewsExplainerSchema } from "../ai/schemas";
import { isAiConfigured } from "../server-config";
import { getAdminSupabase } from "../supabase/server";
import { logError } from "../log";
import { parseFeed, type FeedItem } from "./rss";
import { newsSources, relevance } from "./sources";

type Fetch = typeof fetch;

export interface Candidate extends FeedItem {
  source: string;
}

async function fetchFeed(url: string, f: Fetch): Promise<FeedItem[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await f(url, { signal: ctrl.signal, headers: { "User-Agent": "RYO-LEARNING-NewsBot/1.0" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseFeed(await res.text());
  } finally {
    clearTimeout(timer);
  }
}

/** 各取得元の新着から、学習に関係が深く新しいものを選ぶ */
export async function collectCandidates(f: Fetch = fetch, now = new Date()): Promise<{ items: Candidate[]; errors: string[] }> {
  const errors: string[] = [];
  const all: Candidate[] = [];
  await Promise.all(
    newsSources().map(async (s) => {
      try {
        for (const it of await fetchFeed(s.url, f)) all.push({ ...it, source: s.name });
      } catch (e) {
        errors.push(`${s.name}: ${(e as Error).message}`);
      }
    }),
  );
  const weekAgo = now.getTime() - 7 * 86400000;
  const fresh = all.filter((i) => !i.publishedAt || new Date(i.publishedAt).getTime() >= weekAgo);
  fresh.sort((a, b) => relevance(b.title) - relevance(a.title) || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const seen = new Set<string>();
  return { items: fresh.filter((i) => !seen.has(i.link) && seen.add(i.link)), errors };
}

export function articleId(link: string): string {
  let h = 5381;
  for (let i = 0; i < link.length; i++) h = ((h << 5) + h + link.charCodeAt(i)) >>> 0;
  return `n-${h.toString(36)}`;
}

export function matchTerms(names: string[], text: string): string[] {
  const ids = new Set<string>();
  for (const t of SEED_TERMS) {
    const base = t.term.replace(/（.*?）/g, "");
    if (names.some((n) => n.includes(base) || base.includes(n)) || (base.length >= 3 && text.includes(base))) ids.add(t.id);
  }
  return [...ids].slice(0, 6);
}

/** 見出しと公式の概要文だけを材料に、AIで解説を作る（本文の転載はしない） */
export async function explain(c: Candidate) {
  const prompt = `${quote("news", `見出し：${c.title}\n発表元：${c.source}\n日付：${c.publishedAt ?? "不明"}\n公式の概要：${c.description || "（概要なし）"}`)}
この発表について、税理士事務所の新人向けに解説してください。
- facts には見出し・概要から確実に言える事実だけを書き、推測や見通しは forecasts に分けます。
- 見出しと概要から分からない数値は作らず、numbers では「仮に〜なら」と前置きした計算例にします。
- 本文を確認していないため、断定できない点は「発表資料で要確認」と書きます。`;
  return generateStructured({ system: BASE_SYSTEM, prompt, schema: NewsExplainerSchema, maxTokens: 6000, effort: "low" });
}

/** 今日の3件を作る（AI未設定なら解説なし） */
export async function buildDailyNews(f: Fetch = fetch, now = new Date(), count = 3, opts: { explain?: boolean } = {}): Promise<{ articles: NewsArticle[]; errors: string[] }> {
  const { items, errors } = await collectCandidates(f, now);
  const picked = items.slice(0, count);
  const articles: NewsArticle[] = [];
  for (const c of picked) {
    let explainer: NewsArticle["explainer"] = null;
    if (isAiConfigured() && opts.explain !== false) {
      try {
        explainer = await explain(c);
      } catch (e) {
        logError("news.explain.failed", e);
        errors.push("解説の生成に失敗しました");
      }
    }
    articles.push({
      id: articleId(c.link),
      title: c.title,
      source: c.source,
      url: c.link,
      publishedAt: c.publishedAt ?? now.toISOString(),
      explainer,
      relatedTermIds: matchTerms(explainer?.terms ?? [], c.title + c.description),
      fetchedAt: now.toISOString(),
    });
  }
  return { articles, errors };
}

export async function storeNews(articles: NewsArticle[]) {
  const admin = getAdminSupabase();
  if (!admin || !articles.length) return;
  const { error } = await admin.from("news_articles").upsert(
    articles.map((a) => ({ id: a.id, title: a.title, source: a.source, url: a.url, published_at: a.publishedAt, explainer: a.explainer, related_term_keys: a.relatedTermIds, sample: false, fetched_at: a.fetchedAt })),
    { onConflict: "id" },
  );
  if (error) throw new Error(error.message);
}

export async function loadStoredNews(sinceIso: string): Promise<NewsArticle[] | null> {
  const admin = getAdminSupabase();
  if (!admin) return null;
  const { data, error } = await admin.from("news_articles").select("*").gte("fetched_at", sinceIso).order("fetched_at", { ascending: false }).limit(3);
  if (error || !data) return null;
  return data.map((r) => ({
    id: r.id, title: r.title, source: r.source, url: r.url, publishedAt: new Date(r.published_at).toISOString(), explainer: r.explainer,
    relatedTermIds: r.related_term_keys ?? [], sample: r.sample, fetchedAt: new Date(r.fetched_at).toISOString(),
  }));
}
