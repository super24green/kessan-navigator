import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron/auth";
import { buildDailyNews, storeNews } from "@/lib/news/service";
import { logError, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 毎朝のニュース取得・解説生成（Vercel Cron から呼び出し） */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const { articles, errors } = await buildDailyNews();
    await storeNews(articles);
    logEvent("cron.news", { stored: articles.length, errors: errors.length });
    return NextResponse.json({ stored: articles.length, errors });
  } catch (e) {
    logError("cron.news.failed", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
