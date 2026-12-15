import { NextResponse } from "next/server";
import { isAiConfigured, serverConfig } from "@/lib/server-config";
import { needsAccessCode } from "@/lib/security/access";

export const dynamic = "force-dynamic";

/** AI機能が使えるか（設定の有無のみ。キーやコードそのものは返さない） */
export function GET() {
  const needsCode = needsAccessCode();
  const codeSet = Boolean(serverConfig().aiAccessCode);
  return NextResponse.json(
    { configured: isAiConfigured() && (!needsCode || codeSet), keySet: isAiConfigured(), needsCode, codeSet },
    { headers: { "Cache-Control": "no-store" } },
  );
}
