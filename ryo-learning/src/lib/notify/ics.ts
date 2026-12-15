import type { SlotPrefs } from "./schedule";
import { slotMessage, type NotifySlot } from "./schedule";

/**
 * Web Push が使えない環境（iOS で「ホーム画面に追加」していない等）向けの代替：
 * カレンダーアプリに毎日のリマインダーを登録する ICS ファイルを作る。
 */
function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export function buildReminderIcs(prefs: SlotPrefs, siteUrl: string, today = new Date()): string {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(today).replace(/-/g, "");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const slots: [NotifySlot, boolean, string][] = [
    ["news", prefs.news, prefs.newsTime],
    ["new", prefs.newCards, prefs.newTime],
    ["review", prefs.review, prefs.reviewTime],
  ];
  const events = slots
    .filter(([, on]) => on)
    .map(([slot, , time]) => {
      const m = slotMessage(slot, { newCount: prefs.newCount });
      const hhmm = time.replace(":", "");
      const url = siteUrl ? new URL(m.url, siteUrl).toString() : m.url;
      return [
        "BEGIN:VEVENT",
        `UID:ryo-learning-${slot}@ryo-learning`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Tokyo:${ymd}T${hhmm}00`,
        "DURATION:PT10M",
        "RRULE:FREQ=DAILY",
        `SUMMARY:${esc(`RYO LEARNING：${m.title}`)}`,
        `DESCRIPTION:${esc(`${m.body}\n${url}`)}`,
        `URL:${url}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${esc(m.title)}`,
        "TRIGGER:PT0M",
        "END:VALARM",
        "END:VEVENT",
      ].join("\r\n");
    });
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RYO LEARNING//JA",
    "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Tokyo",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0900",
    "TZOFFSETTO:+0900",
    "TZNAME:JST",
    "END:STANDARD",
    "END:VTIMEZONE",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
