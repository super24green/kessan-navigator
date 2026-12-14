"use client";
import { useEffect } from "react";
import { useApp } from "./providers";
import { dueSlots, localClock, slotMessage, type NotifySlot } from "@/lib/notify/schedule";
import { getAllCards } from "@/lib/db/local";

export const PUSH_FLAG = "ryo-push-subscribed";
const SENT_KEY = "ryo-local-notify-sent";

/**
 * 代替通知：サーバーのプッシュ通知を使っていない端末で、アプリを開いている間（バックグラウンド含む）
 * に設定時刻になったら端末の通知を表示する。
 */
export function LocalNotifier() {
  const { settings, settingsLoaded } = useApp();
  useEffect(() => {
    if (!settingsLoaded || !settings.notify.enabled) return;
    if (typeof Notification === "undefined") return;
    const tick = async () => {
      if (Notification.permission !== "granted") return;
      if (localStorage.getItem(PUSH_FLAG) === "1") return; // サーバー通知と二重にしない
      let sent: Partial<Record<NotifySlot, string>> = {};
      try {
        sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? "{}");
      } catch {
        /* 壊れていれば作り直す */
      }
      const now = new Date();
      const slots = dueSlots(settings.notify, sent, now);
      if (!slots.length) return;
      const dueCount = slots.includes("review") ? (await getAllCards()).filter((c) => new Date(c.due) <= now).length : 0;
      const reg = await navigator.serviceWorker?.getRegistration();
      for (const slot of slots) {
        const m = slotMessage(slot, { dueCount, newCount: settings.notify.newCount });
        if (reg) await reg.showNotification(m.title, { body: m.body, icon: "/icons/icon-192.png", tag: slot, data: { url: m.url } });
        else new Notification(m.title, { body: m.body, icon: "/icons/icon-192.png", tag: slot });
        sent[slot] = localClock(now).date;
      }
      localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    };
    tick();
    const iv = setInterval(tick, 60_000);
    return () => clearInterval(iv);
  }, [settings.notify, settingsLoaded]);
  return null;
}
