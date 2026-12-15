import "server-only";
import type { NextResponse } from "next/server";
import { isAiConfigured, serverConfig } from "../server-config";
import { checkRateLimit } from "../security/rate-limit";
import { identify, isSameOrigin, jsonError } from "../security/request";
import { aiAccess } from "../security/access";

/** AI API 共通の入口チェック：CSRF → 設定 → 認証 → レート制限 */
export async function aiGuard(req: Request, cost = 1): Promise<{ ok: true; userId: string | null; key: string } | { ok: false; res: NextResponse }> {
  if (!isSameOrigin(req)) return { ok: false, res: jsonError(403, "forbidden", "不正なリクエスト元です") };
  if (!isAiConfigured()) return { ok: false, res: jsonError(503, "not_configured", "AI機能は未設定です") };
  const access = aiAccess(req);
  if (access === "code_not_set") return { ok: false, res: jsonError(503, "access_code_not_set", "ログイン機能のない公開環境では、サーバーに AI_ACCESS_CODE の設定が必要です") };
  if (access === "bad_code") return { ok: false, res: jsonError(401, "access_code", "AIアクセスコードが違います") };
  const who = await identify(req);
  if (!who.ok) return who;
  const limit = serverConfig().aiRateLimitPerHour;
  for (let i = 0; i < cost; i++) {
    if (!(await checkRateLimit(`ai:${who.key}`, limit, 3600))) return { ok: false, res: jsonError(429, "rate_limited", "AIの利用回数の上限に達しました") };
  }
  return who;
}
