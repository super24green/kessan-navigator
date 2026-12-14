import { NextResponse } from "next/server";
import { identify, isSameOrigin, jsonError } from "@/lib/security/request";
import { getServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { isPushConfigured, sendPush } from "@/lib/notify/push-server";

export const dynamic = "force-dynamic";

/** 自分の端末へテスト通知を送る */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden");
  const who = await identify(req);
  if (!who.ok) return who.res;
  if (!who.userId) return jsonError(400, "local_mode", "ローカルモードではサーバー通知を使えません");
  if (!isPushConfigured()) return jsonError(503, "not_configured", "サーバーの通知設定（VAPID鍵）が未設定です");
  if (!(await checkRateLimit(`pushtest:${who.key}`, 5, 3600))) return jsonError(429, "rate_limited", "テスト通知は1時間に5回までです");
  const sb = (await getServerSupabase())!;
  const { data } = await sb.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", who.userId);
  if (!data?.length) return jsonError(404, "no_subscription", "通知が登録された端末がありません");
  let sent = 0;
  for (const s of data) {
    const r = await sendPush(s, { title: "RYO LEARNING", body: "テスト通知です。通知は正しく届いています。", url: "/settings", tag: "test" });
    if (r === "ok") sent++;
    if (r === "gone") await sb.from("push_subscriptions").delete().eq("id", s.id);
  }
  return NextResponse.json({ sent, total: data.length });
}
