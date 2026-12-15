import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/config";
import { isAiConfigured } from "@/lib/server-config";
import { isPushConfigured } from "@/lib/notify/push-server";

export const dynamic = "force-dynamic";

/** 稼働確認（設定の有無のみ返す。値は返さない） */
export function GET() {
  return NextResponse.json(
    { ok: true, supabase: isSupabaseConfigured(), ai: isAiConfigured(), push: isPushConfigured(), cron: Boolean(process.env.CRON_SECRET) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
