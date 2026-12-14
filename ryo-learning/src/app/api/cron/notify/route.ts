import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { isPushConfigured, sendPush } from "@/lib/notify/push-server";
import { dueSlots, localClock, slotMessage, type NotifySlot } from "@/lib/notify/schedule";
import { hashId, logError, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * 30分ごとに呼ばれ、各ユーザーの通知時刻を過ぎた枠を1日1回だけ送る。
 * 送信内容に個人の学習内容は含めない（件数のみ）。
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = getAdminSupabase();
  if (!admin || !isPushConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const now = new Date();
  const { data: rows, error } = await admin.from("notification_settings").select("*").eq("enabled", true).limit(5000);
  if (error) {
    logError("cron.notify.query", error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  let sent = 0;
  let users = 0;
  for (const r of rows ?? []) {
    const prefs = {
      enabled: r.enabled,
      news: r.news_enabled,
      newsTime: String(r.news_time).slice(0, 5),
      newCards: r.new_enabled,
      newTime: String(r.new_time).slice(0, 5),
      newCount: r.new_count,
      review: r.review_enabled,
      reviewTime: String(r.review_time).slice(0, 5),
    };
    const lastSent = (r.last_sent ?? {}) as Partial<Record<NotifySlot, string>>;
    const slots = dueSlots(prefs, lastSent, now, r.timezone);
    if (!slots.length) continue;
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", r.user_id);
    if (!subs?.length) continue;
    users++;
    let dueCount = 0;
    if (slots.includes("review")) {
      const { count } = await admin.from("review_schedules").select("question_key", { count: "exact", head: true }).eq("user_id", r.user_id).lte("due", now.toISOString());
      dueCount = count ?? 0;
    }
    for (const slot of slots) {
      const msg = slotMessage(slot, { dueCount, newCount: prefs.newCount });
      for (const s of subs) {
        const res = await sendPush(s, { ...msg, tag: slot });
        if (res === "ok") sent++;
        if (res === "gone") await admin.from("push_subscriptions").delete().eq("id", s.id);
        else if (res === "ok") await admin.from("push_subscriptions").update({ last_used_at: now.toISOString() }).eq("id", s.id);
      }
      lastSent[slot] = localClock(now, r.timezone).date;
    }
    const { error: ue } = await admin.from("notification_settings").update({ last_sent: lastSent }).eq("user_id", r.user_id);
    if (ue) logError("cron.notify.update", ue, { user: hashId(r.user_id) });
  }
  logEvent("cron.notify", { users, sent });
  return NextResponse.json({ users, sent });
}
