import { NextResponse } from "next/server";
import { buildDailyNews, loadStoredNews } from "@/lib/news/service";
import { sampleNews } from "@/lib/news/samples";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { clientIp, identify } from "@/lib/security/request";
import { hashId, logError } from "@/lib/log";
import { aiAccess } from "@/lib/security/access";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** 解説つき（AIを使ってよい人向け）と解説なしを分けて保持 */
const cache = new Map<boolean, { at: number; body: unknown }>();
const TTL = 60 * 60 * 1000;

/** 今日の経済ニュース3件。保存済み（cron）→ 直近のキャッシュ → その場で取得 → 教材用サンプル の順 */
export async function GET(req: Request) {
  const who = await identify(req);
  if (!who.ok) return who.res;
  if (!(await checkRateLimit(`news:${hashId(clientIp(req))}`, 60, 3600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const stored = await loadStoredNews(since).catch(() => null);
  if (stored?.length) return NextResponse.json({ articles: stored, origin: "stored" });
  // その場での AI 解説は、AI を使ってよいリクエスト（ログイン済み or アクセスコード一致）のみ
  const explain = aiAccess(req) === "ok";
  const hit = cache.get(explain);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.body);
  try {
    const { articles, errors } = await buildDailyNews(fetch, new Date(), 3, { explain });
    if (articles.length) {
      const body = { articles, origin: "live", errors };
      cache.set(explain, { at: Date.now(), body });
      return NextResponse.json(body);
    }
    return NextResponse.json({ articles: sampleNews(), origin: "sample", errors });
  } catch (e) {
    logError("news.fetch.failed", e);
    return NextResponse.json({ articles: sampleNews(), origin: "sample", errors: ["ニュースの取得に失敗しました"] });
  }
}
