import { describe, expect, it } from "vitest";
import { exportAll, importAll, wipeLocal } from "@/lib/backup";
import { getAllCards, getAllLogs, getBookmarks, getSetting, recordReview, setSetting, toggleBookmark, outboxCount } from "@/lib/db/local";
import { parseFeed } from "@/lib/news/rss";
import { convertGenerated, isOfficialUrl } from "@/lib/ai/convert";
import type { GeneratedItem } from "@/lib/ai/schemas";
import { dueSlots, localClock } from "@/lib/notify/schedule";
import { buildReminderIcs } from "@/lib/notify/ics";
import { checkPushSupport, iosVersion, type EnvInfo } from "@/lib/notify/support";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { newDevice, useDevice } from "./helpers";

describe("バックアップ（書き出し・復元）", () => {
  it("書き出したデータを別端末で復元でき、二重に取り込んでも重複しない", async () => {
    await useDevice(newDevice());
    await recordReview({ id: "b-1", questionId: "bk-q001", grade: 3, correct: true, reviewedAt: "2026-12-01T00:00:00.000Z", durationMs: 1000 });
    await recordReview({ id: "b-2", questionId: "bk-q002", grade: 1, correct: false, reviewedAt: "2026-12-02T00:00:00.000Z", durationMs: 1000 });
    await toggleBookmark("bk-shiwake");
    await setSetting("dailyGoal", 20);
    await setSetting("sync.lastSyncAt", "x", { sync: false });
    const file = JSON.parse(JSON.stringify(await exportAll()));
    expect(file.format).toBe("ryo-learning-backup");
    expect(file.data.settings.some((s: { key: string }) => s.key.startsWith("sync."))).toBe(false);

    await useDevice(newDevice());
    const r1 = await importAll(file);
    expect(r1.logsAdded).toBe(2);
    expect((await getAllLogs()).length).toBe(2);
    expect((await getAllCards()).length).toBe(2);
    expect((await getBookmarks()).map((b) => b.termId)).toEqual(["bk-shiwake"]);
    expect(await getSetting("dailyGoal", 10)).toBe(20);
    expect(await outboxCount()).toBeGreaterThan(0); // 復元分はサーバーにも同期される
    const r2 = await importAll(file);
    expect(r2.logsAdded).toBe(0);
    expect((await getAllLogs()).length).toBe(2);
  });

  it("形式が違うファイル・不正な値は拒否", async () => {
    await useDevice(newDevice());
    await expect(importAll({ format: "other" })).rejects.toThrow();
    await expect(importAll({ format: "ryo-learning-backup", version: 1, exportedAt: "2026-01-01", data: { logs: [{ id: "x", questionId: "q", grade: 9 }] } })).rejects.toThrow();
  });

  it("端末データの全削除", async () => {
    await useDevice(newDevice());
    await recordReview({ id: "w-1", questionId: "bk-q001", grade: 3, correct: true, reviewedAt: "2026-12-01T00:00:00.000Z", durationMs: 1 });
    await wipeLocal();
    expect(await getAllLogs()).toHaveLength(0);
  });
});

describe("ニュース", () => {
  it("RSS 2.0 / RDF / Atom を読み、スクリプト等を除去する", () => {
    const rss = `<rss><channel><item><title>日銀、政策金利を据え置き &amp; 声明</title><link>https://www.boj.or.jp/a</link><pubDate>Mon, 14 Dec 2026 00:00:00 GMT</pubDate><description><![CDATA[<p>本文<script>alert(1)</script></p>]]></description></item></channel></rss>`;
    const atom = `<feed><entry><title>消費者物価指数</title><link href="https://www.stat.go.jp/b"/><updated>2026-12-14T00:00:00Z</updated><summary>概要</summary></entry></feed>`;
    const a = parseFeed(rss);
    expect(a[0].title).toBe("日銀、政策金利を据え置き & 声明");
    expect(a[0].link).toBe("https://www.boj.or.jp/a");
    expect(JSON.stringify(a)).not.toContain("<script");
    expect(parseFeed(atom)[0].link).toBe("https://www.stat.go.jp/b");
  });
});

describe("AI生成教材の変換（承認待ち・出典チェック）", () => {
  const item = (over: Partial<GeneratedItem> = {}): GeneratedItem => ({
    term: "仮払金", reading: "かりばらいきん", summary: "精算前の支払", detail: "d", purpose: "p", example: "e", usage: "u", pitfalls: "x", related: ["仮受金"],
    sources: [{ title: "国税庁", url: "https://www.nta.go.jp/x", publisher: "国税庁" }, { title: "ブログ", url: "https://blog.example.com/x", publisher: "個人" }],
    fiscalYear: null, level: 1, uncertain: [],
    question: { type: "truefalse", prompt: "仮払金は資産である", explanation: "e", answerText: "", answerBool: true, choices: [] },
    ...over,
  });
  it("確認待ちで登録し、公的機関以外のURLを除外して注記する", () => {
    const r = convertGenerated([item(), item({ term: "前払費用", sources: [] })], { category: "bookkeeping", idPrefix: "ai-t", termNameToId: new Map(), today: "2026-12-14", existing: new Set() });
    expect(r.terms.every((t) => t.status === "pending_review")).toBe(true);
    expect(r.terms[0].sources.map((s) => s.url)).toEqual(["https://www.nta.go.jp/x"]);
    expect(r.notes.join("\n")).toMatch(/根拠資料/);
    expect(r.questions).toHaveLength(2);
  });
  it("既存教材との重複・個人情報を含むものは除外", () => {
    const r = convertGenerated([item(), item({ term: "源泉", example: "電話 090-1234-5678" })], { category: "bookkeeping", idPrefix: "ai-t", termNameToId: new Map(), today: "2026-12-14", existing: new Set(["仮払金"]) });
    expect(r.terms).toHaveLength(0);
  });
  it("公式ドメイン判定", () => {
    expect(isOfficialUrl("https://www.nta.go.jp/a")).toBe(true);
    expect(isOfficialUrl("https://nta.go.jp.evil.com/a")).toBe(false);
    expect(isOfficialUrl("http://www.nta.go.jp/a")).toBe(false);
  });
});

describe("通知", () => {
  const prefs = { ...DEFAULT_SETTINGS.notify, enabled: true };
  const at = (jst: string) => new Date(`2026-12-14T${jst}:00+09:00`);
  it("設定時刻を過ぎた枠を1日1回だけ返す", () => {
    expect(dueSlots(prefs, {}, at("07:59"))).toEqual([]);
    expect(dueSlots(prefs, {}, at("08:00"))).toEqual(["news"]);
    expect(dueSlots(prefs, { news: "2026-12-14" }, at("08:30"))).toEqual([]);
    expect(dueSlots(prefs, {}, at("12:45"))).toEqual(["new"]);
    expect(dueSlots(prefs, {}, at("19:10"))).toEqual(["review"]);
    expect(dueSlots(prefs, {}, at("23:00"))).toEqual([]); // 猶予を過ぎたら送らない
    expect(dueSlots({ ...prefs, enabled: false }, {}, at("19:10"))).toEqual([]);
    expect(dueSlots({ ...prefs, review: false }, {}, at("19:10"))).toEqual([]);
    expect(localClock(at("00:30")).date).toBe("2026-12-14");
  });
  it("時刻を変更できる", () => {
    expect(dueSlots({ ...prefs, reviewTime: "21:15" }, {}, at("21:20"))).toEqual(["review"]);
  });
  it("カレンダー登録用 ICS を作る", () => {
    const ics = buildReminderIcs(prefs, "https://app.example.com");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toMatch(/DTSTART;TZID=Asia\/Tokyo:\d{8}T190000/);
  });
  const env = (over: Partial<EnvInfo>): EnvInfo => ({
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130", maxTouchPoints: 0, standalone: false, hasNotification: true, hasPushManager: true, hasServiceWorker: true,
    permission: "default", secure: true, vapidConfigured: true, cloud: true, ...over,
  });
  const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";
  it("iOS PWA の条件を判定する", () => {
    expect(iosVersion(IOS)).toBeCloseTo(17.04);
    expect(checkPushSupport(env({ userAgent: IOS }))).toMatchObject({ ok: false, reason: "ios_not_installed" });
    expect(checkPushSupport(env({ userAgent: IOS, standalone: true }))).toEqual({ ok: true });
    expect(checkPushSupport(env({ userAgent: IOS.replace("17_4", "16_3"), standalone: true }))).toMatchObject({ reason: "ios_old" });
    expect(checkPushSupport(env({}))).toEqual({ ok: true });
    expect(checkPushSupport(env({ permission: "denied" }))).toMatchObject({ reason: "denied" });
    expect(checkPushSupport(env({ hasPushManager: false }))).toMatchObject({ reason: "no_api" });
    expect(checkPushSupport(env({ cloud: false }))).toMatchObject({ reason: "local_mode" });
  });
});
