import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron/auth";
import { detectLawChanges } from "@/lib/news/law-watch";
import { getAdminSupabase } from "@/lib/supabase/server";
import { logError, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** 法改正候補の検出（毎日）。結果は参照専用テーブルに保存し、教材は自動では変更しない */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const found = await detectLawChanges();
    const admin = getAdminSupabase();
    if (admin && found.length) {
      const { error } = await admin.from("law_change_candidates").upsert(
        found.map((c) => ({ id: c.id, title: c.title, source: c.source, url: c.url, published_at: c.publishedAt, matched_keywords: c.matchedKeywords, affected_term_keys: c.affectedTermIds })),
        { onConflict: "id", ignoreDuplicates: true },
      );
      if (error) throw new Error(error.message);
    }
    logEvent("cron.law_watch", { found: found.length });
    return NextResponse.json({ found: found.length });
  } catch (e) {
    logError("cron.law_watch.failed", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
