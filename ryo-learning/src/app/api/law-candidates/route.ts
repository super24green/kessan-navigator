import { NextResponse } from "next/server";
import { detectLawChanges, type LawCandidate } from "@/lib/news/law-watch";
import { getServerSupabase } from "@/lib/supabase/server";
import { identify } from "@/lib/security/request";
import { isSupabaseConfigured } from "@/lib/config";

export const dynamic = "force-dynamic";
let cache: { at: number; items: LawCandidate[] } | null = null;

/** 法改正候補の一覧（Supabase 利用時は cron が保存したもの、ローカルモードではその場で検出） */
export async function GET(req: Request) {
  const who = await identify(req);
  if (!who.ok) return who.res;
  if (isSupabaseConfigured()) {
    const sb = await getServerSupabase();
    const { data, error } = await sb!.from("law_change_candidates").select("*").order("detected_at", { ascending: false }).limit(30);
    if (error) return NextResponse.json({ items: [], error: "failed" }, { status: 500 });
    return NextResponse.json({
      items: (data ?? []).map((r) => ({ id: r.id, title: r.title, source: r.source, url: r.url, publishedAt: r.published_at, matchedKeywords: r.matched_keywords, affectedTermIds: r.affected_term_keys })),
    });
  }
  if (!cache || Date.now() - cache.at > 3600_000) {
    try {
      cache = { at: Date.now(), items: await detectLawChanges() };
    } catch {
      return NextResponse.json({ items: [], error: "取得元に接続できませんでした" });
    }
  }
  return NextResponse.json({ items: cache.items });
}
