import { NextResponse } from "next/server";
import { z } from "zod";
import { identify, isSameOrigin, jsonError, readJson } from "@/lib/security/request";
import { getAdminSupabase, getServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { hashId, logError, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";

/**
 * アカウント削除。確認文字列「削除する」が必要。
 * auth.users を削除すると、外部キーのカスケードで学習記録・設定・自作教材などがすべて削除される。
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden");
  const who = await identify(req);
  if (!who.ok) return who.res;
  if (!who.userId) return jsonError(400, "local_mode", "ローカルモードではアカウントがありません。端末のデータ削除をお使いください");
  if (!(await checkRateLimit(`delete:${who.key}`, 5, 3600))) return jsonError(429, "rate_limited");
  try {
    z.object({ confirm: z.literal("削除する") }).parse(await readJson(req, 1000));
  } catch {
    return jsonError(400, "invalid", "確認のため「削除する」と入力してください");
  }
  const admin = getAdminSupabase();
  if (!admin) return jsonError(503, "not_configured", "サーバーの設定（SUPABASE_SERVICE_ROLE_KEY）が未設定のため削除できません");
  const { error } = await admin.auth.admin.deleteUser(who.userId);
  if (error) {
    logError("account.delete", error, { user: hashId(who.userId) });
    return jsonError(500, "failed", "削除に失敗しました。時間をおいて再度お試しください");
  }
  const sb = await getServerSupabase();
  await sb?.auth.signOut().catch(() => undefined);
  logEvent("account.deleted", { user: hashId(who.userId) });
  return NextResponse.json({ ok: true });
}
