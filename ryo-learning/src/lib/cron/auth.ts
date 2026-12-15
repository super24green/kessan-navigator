import "server-only";
import { serverConfig } from "../server-config";

/** Vercel Cron は Authorization: Bearer <CRON_SECRET> を付けて呼び出す */
export function isCronAuthorized(req: Request): boolean {
  const secret = serverConfig().cronSecret;
  if (!secret) return false;
  const h = req.headers.get("authorization") ?? "";
  // 長さが違えば即 false、同じなら定数時間比較
  const expected = `Bearer ${secret}`;
  if (h.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
