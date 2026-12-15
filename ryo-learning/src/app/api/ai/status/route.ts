import { NextResponse } from "next/server";
import { isAiConfigured } from "@/lib/server-config";

export const dynamic = "force-dynamic";

/** AI機能が使えるか（APIキーの有無のみ。キーそのものは返さない） */
export function GET() {
  return NextResponse.json({ configured: isAiConfigured() }, { headers: { "Cache-Control": "no-store" } });
}
