/**
 * 通知の時刻判定（サーバーの cron とブラウザ内タイマーで共通に使う純粋関数）。
 * cron が 30 分ごとに動いても、同じ枠を 1 日に 2 回送らない。
 */
export type NotifySlot = "news" | "new" | "review";

export interface SlotPrefs {
  enabled: boolean;
  news: boolean;
  newsTime: string;
  newCards: boolean;
  newTime: string;
  newCount: number;
  review: boolean;
  reviewTime: string;
}

/** 送信が遅れても許容する時間（これを過ぎた枠はその日は送らない） */
export const SLOT_GRACE_MINUTES = 90;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export function isValidTime(t: string) {
  return TIME_RE.test(t);
}

/** 指定タイムゾーンでの日付（YYYY-MM-DD）と、0時からの分 */
export function localClock(now: Date, timeZone = "Asia/Tokyo"): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** いま送るべき枠。lastSent は { slot: "YYYY-MM-DD" }（その日に送信済み） */
export function dueSlots(prefs: SlotPrefs, lastSent: Partial<Record<NotifySlot, string>>, now: Date, timeZone = "Asia/Tokyo"): NotifySlot[] {
  if (!prefs.enabled) return [];
  const { date, minutes } = localClock(now, timeZone);
  const slots: [NotifySlot, boolean, string][] = [
    ["news", prefs.news, prefs.newsTime],
    ["new", prefs.newCards, prefs.newTime],
    ["review", prefs.review, prefs.reviewTime],
  ];
  return slots
    .filter(([slot, on, time]) => on && isValidTime(time) && lastSent[slot] !== date && minutes >= toMin(time) && minutes - toMin(time) <= SLOT_GRACE_MINUTES)
    .map(([slot]) => slot);
}

export function slotMessage(slot: NotifySlot, ctx: { dueCount?: number; newCount?: number }): { title: string; body: string; url: string } {
  switch (slot) {
    case "news":
      return { title: "今日の経済ニュース", body: "3本のニュースと用語解説が届いています。", url: "/news" };
    case "new":
      return { title: "新しい用語を学ぶ時間です", body: `今日は新しい用語を${ctx.newCount ?? 5}個学びましょう。`, url: "/study/run?mode=auto" };
    case "review":
      return {
        title: "今日の復習",
        body: ctx.dueCount ? `復習が${ctx.dueCount}件あります。忘れる前に確認しましょう。` : "今日の学習を仕上げましょう。",
        url: "/study/run?mode=review",
      };
  }
}
