import "server-only";
import { isSupabaseConfigured } from "../config";
import { serverConfig } from "../server-config";

export const ACCESS_HEADER = "x-ryo-access-code";

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * AI（有料API）を使ってよいリクエストか。
 * - Supabase 設定時：ログイン確認（identify）で利用者を限定するため、ここでは常に可
 * - 未設定（ログインなしの公開環境）：AI_ACCESS_CODE の一致が必要。未設定なら誰にも使わせない
 */
export function aiAccess(req: Request): "ok" | "code_not_set" | "bad_code" {
  if (isSupabaseConfigured()) return "ok";
  const code = serverConfig().aiAccessCode;
  if (!code) return "code_not_set";
  return safeEqual(req.headers.get(ACCESS_HEADER) ?? "", code) ? "ok" : "bad_code";
}

/** 画面表示用：アクセスコードの入力が必要な構成か */
export function needsAccessCode() {
  return !isSupabaseConfigured();
}
