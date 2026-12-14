import "server-only";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "../config";
import { getServerSupabase, getUserId } from "../supabase/server";
import { hashId } from "../log";

export function jsonError(status: number, error: string, message?: string) {
  return NextResponse.json({ error, message: message ?? error }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * CSRF対策：状態を変える API は同一オリジンからのリクエストだけを受け付ける。
 * （Cookie は SameSite=Lax だが、Origin / Sec-Fetch-Site でも二重に確認する）
 */
export function isSameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.get("origin");
  if (!origin) return site === "same-origin";
  try {
    const o = new URL(origin);
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return o.host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * 認証の確認。Supabase 設定時はログイン必須。未設定（ローカルモード）は IP 単位で扱う。
 * 戻り値の key はレート制限のバケット名に使う（個人情報を含まない）。
 */
export async function identify(req: Request): Promise<{ ok: true; userId: string | null; key: string } | { ok: false; res: NextResponse }> {
  if (!isSupabaseConfigured()) return { ok: true, userId: null, key: `ip:${hashId(clientIp(req))}` };
  const sb = await getServerSupabase();
  const userId = await getUserId(sb);
  if (!userId) return { ok: false, res: jsonError(401, "unauthorized", "ログインが必要です") };
  return { ok: true, userId, key: `u:${userId}` };
}

/** JSON ボディを上限付きで読む */
export async function readJson(req: Request, maxBytes = 64_000): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text);
}
