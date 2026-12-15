import { NextResponse } from "next/server";
import { buildDailyNews, loadStoredNews } from "@/lib/news/service";
import { sampleNews } from "@/lib/news/samples";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { clientIp, identify } from "@/lib/security/request";
import { hashId, logError } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

let cache: { at: number; body: unknown } | null = null;
const TTL = 60 * 60 * 1000;

/** 今日の経済ニュース3件。保存済み（cron）→ 直近のキャッシュ → その場で取得 → 教材用サンプル の順 */
export async function GET(req: Request) {
  const who = await identify(req);
  if (!who.ok) return who.res;
  if (!(await checkRateLimit(`news:${hashId(clientIp(req))}`, 60, 3600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const stored = await loadStoredNews(since).catch(() => null);
  if (stored?.length) return NextResponse.json({ articles: stored, origin: "stored" });
  if (cache && Date.now() - cache.at < TTL) return NextResponse.json(cache.body);
  try {
    const { articles, errors } = await buildDailyNews();
    if (articles.length) {
      const body = { articles, origin: "live", errors };
      cache = { at: Date.now(), body };
      return NextResponse.json(body);
    }
    return NextResponse.json({ articles: sampleNews(), origin: "sample", errors });
  } catch (e) {
    logError("news.fetch.failed", e);
    return NextResponse.json({ articles: sampleNews(), origin: "sample", errors: ["ニュースの取得に失敗しました"] });
  }
}
