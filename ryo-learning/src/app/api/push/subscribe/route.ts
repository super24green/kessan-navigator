import { NextResponse } from "next/server";
import { z } from "zod";
import { SubscribeBodySchema } from "@/lib/notify/prefs-schema";
import { identify, isSameOrigin, jsonError, readJson } from "@/lib/security/request";
import { getAdminSupabase, getServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { logError, logEvent, hashId } from "@/lib/log";

export const dynamic = "force-dynamic";

async function guard(req: Request) {
  if (!isSameOrigin(req)) return { res: jsonError(403, "forbidden", "不正なリクエストです") };
  const who = await identify(req);
  if (!who.ok) return { res: who.res };
  if (!who.userId) return { res: jsonError(400, "local_mode", "ローカルモードではサーバー通知を使えません") };
  if (!(await checkRateLimit(`push:${who.key}`, 30, 3600))) return { res: jsonError(429, "rate_limited", "しばらく待ってから再度お試しください") };
  const sb = await getServerSupabase();
  return { userId: who.userId, sb: sb! };
}

/** 通知設定の保存と、この端末の購読登録 */
export async function POST(req: Request) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  let body;
  try {
    body = SubscribeBodySchema.parse(await readJson(req, 8000));
  } catch {
    return jsonError(400, "invalid", "入力内容が正しくありません");
  }
  const { prefs, subscription } = body;
  const { error: e1 } = await g.sb.from("notification_settings").upsert({
    user_id: g.userId,
    enabled: prefs.enabled,
    news_enabled: prefs.news,
    news_time: prefs.newsTime,
    new_enabled: prefs.newCards,
    new_time: prefs.newTime,
    new_count: prefs.newCount,
    review_enabled: prefs.review,
    review_time: prefs.reviewTime,
  });
  if (e1) {
    logError("push.prefs", e1, { user: hashId(g.userId) });
    return jsonError(500, "failed", "保存に失敗しました");
  }
  if (subscription) {
    // 同じ端末で別アカウントが以前に購読していた場合は付け替える
    await getAdminSupabase()?.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint).neq("user_id", g.userId);
    const { error } = await g.sb.from("push_subscriptions").upsert(
      { user_id: g.userId, endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, user_agent: (req.headers.get("user-agent") ?? "").slice(0, 200) },
      { onConflict: "endpoint" },
    );
    if (error) {
      logError("push.subscribe", error, { user: hashId(g.userId) });
      return jsonError(500, "failed", "この端末の登録に失敗しました");
    }
  }
  logEvent("push.saved", { user: hashId(g.userId), subscribed: Boolean(subscription) });
  return NextResponse.json({ ok: true });
}

/** この端末の購読解除 */
export async function DELETE(req: Request) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  let endpoint: string;
  try {
    endpoint = z.object({ endpoint: z.string().url().max(1000) }).parse(await readJson(req, 2000)).endpoint;
  } catch {
    return jsonError(400, "invalid", "入力内容が正しくありません");
  }
  await g.sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
