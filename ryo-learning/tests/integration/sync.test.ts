import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRemote } from "@/lib/sync/remote";
import { syncNow } from "@/lib/sync/engine";
import { getAllCards, getAllLogs, getBookmarks, getDB, outboxCount, recordReview, saveTerm, setSetting, toggleBookmark, getSetting } from "@/lib/db/local";
import type { ReviewLog } from "@/lib/learning/scheduler";
import type { Term } from "@/lib/content/types";
import { newDevice, useDevice } from "./helpers";

const log = (id: string, q: string, at: string, grade: ReviewLog["grade"] = 3): ReviewLog => ({ id, questionId: q, grade, correct: grade >= 3, reviewedAt: at, durationMs: 5000 });
const term = (id: string, summary: string): Term => ({
  id, category: "bookkeeping", term: "テスト用語", reading: "てすとようご", summary, detail: "詳細", purpose: "目的", example: "例", usage: "実務", related: [], pitfalls: "注意",
  sources: [{ title: "国税庁", url: "https://www.nta.go.jp/", publisher: "国税庁" }], fiscalYear: null, lastVerified: "2026-12-01", level: 1, status: "unverified", custom: true, version: 1,
});

describe("同期エンジン（2端末）", () => {
  let remote: MemoryRemote;
  const A = newDevice();
  const B = newDevice();
  beforeEach(async () => {
    remote = new MemoryRemote("user-1");
  });

  it("端末Aの学習記録が端末Bに届き、カード状態が一致する", async () => {
    await useDevice(A);
    await recordReview(log("00000000-0000-4000-8000-000000000001", "bk-q001", "2026-12-01T00:00:00.000Z"));
    await recordReview(log("00000000-0000-4000-8000-000000000002", "bk-q001", "2026-12-03T00:00:00.000Z", 4));
    const ra = await syncNow(remote);
    expect(ra.ok).toBe(true);
    expect(ra.pushed).toBeGreaterThan(0);
    expect(await outboxCount()).toBe(0);
    const cardA = (await getAllCards()).find((c) => c.questionId === "bk-q001")!;

    await useDevice(B);
    const rb = await syncNow(remote);
    expect(rb.ok).toBe(true);
    expect(rb.pulledLogs).toBe(2);
    const cardB = (await getAllCards()).find((c) => c.questionId === "bk-q001")!;
    expect(cardB.due).toBe(cardA.due);
    expect(cardB.reps).toBe(cardA.reps);
  });

  it("同じログを何度送っても重複しない", async () => {
    await useDevice(newDevice());
    const l = log("00000000-0000-4000-8000-000000000010", "bk-q002", "2026-12-01T00:00:00.000Z");
    await recordReview(l);
    await recordReview(l); // 二重タップ
    expect((await getAllLogs()).length).toBe(1);
    await syncNow(remote);
    await syncNow(remote);
    expect(remote.logs.size).toBe(1);
  });

  it("両端末でオフライン中に回答しても、マージ後は両方のログから同じ状態になる", async () => {
    const C = newDevice();
    const D = newDevice();
    await useDevice(C);
    await recordReview(log("00000000-0000-4000-8000-000000000020", "bk-q003", "2026-12-01T00:00:00.000Z", 3));
    await useDevice(D);
    await recordReview(log("00000000-0000-4000-8000-000000000021", "bk-q003", "2026-12-02T00:00:00.000Z", 1));
    await syncNow(remote); // D 送信
    await useDevice(C);
    await syncNow(remote); // C 送信＋D受信
    await useDevice(D);
    await syncNow(remote); // C のログを受信
    const cardD = (await getAllCards()).find((c) => c.questionId === "bk-q003")!;
    await useDevice(C);
    const cardC = (await getAllCards()).find((c) => c.questionId === "bk-q003")!;
    expect(cardC.reps).toBe(2);
    expect(cardC.lapses).toBe(cardD.lapses);
    expect(cardC.due).toBe(cardD.due);
  });

  it("通信失敗時は outbox に残り、次回に再送される", async () => {
    await useDevice(newDevice());
    await recordReview(log("00000000-0000-4000-8000-000000000030", "bk-q004", "2026-12-01T00:00:00.000Z"));
    remote.failNext = true;
    const r1 = await syncNow(remote);
    expect(r1.ok).toBe(false);
    expect(r1.error).toMatch(/network/);
    expect(await outboxCount()).toBeGreaterThan(0);
    expect(await getSetting("sync.lastError", null)).toMatch(/network/);
    const r2 = await syncNow(remote);
    expect(r2.ok).toBe(true);
    expect(await outboxCount()).toBe(0);
    expect(remote.logs.size).toBe(1);
  });

  it("オフライン・未ログインのときは同期しない", async () => {
    await useDevice(newDevice());
    expect((await syncNow(remote, { online: false })).skipped).toBe("offline");
    expect((await syncNow(new MemoryRemote(null))).skipped).toBe("signed_out");
  });

  it("お気に入り・設定・自作教材は新しい方が優先される（LWW）", async () => {
    const E = newDevice();
    const F = newDevice();
    await useDevice(E);
    await toggleBookmark("bk-shiwake");
    await setSetting("dailyGoal", 20);
    await saveTerm(term("my-sync1", "古い説明"), "作成");
    await syncNow(remote);

    await useDevice(F);
    await syncNow(remote);
    expect((await getBookmarks()).map((b) => b.termId)).toContain("bk-shiwake");
    expect(await getSetting("dailyGoal", 10)).toBe(20);
    expect((await (await getDB()).get("terms", "my-sync1"))?.summary).toBe("古い説明");

    await new Promise((r) => setTimeout(r, 5));
    await saveTerm(term("my-sync1", "新しい説明"), "編集");
    await setSetting("dailyGoal", 5);
    await toggleBookmark("bk-shiwake"); // 解除
    await syncNow(remote);

    await useDevice(E);
    await syncNow(remote);
    expect((await (await getDB()).get("terms", "my-sync1"))?.summary).toBe("新しい説明");
    expect(await getSetting("dailyGoal", 10)).toBe(5);
    expect((await getBookmarks()).map((b) => b.termId)).not.toContain("bk-shiwake");
  });

  it("他のユーザーのデータは取り込まない", async () => {
    await useDevice(newDevice());
    await recordReview(log("00000000-0000-4000-8000-000000000040", "bk-q005", "2026-12-01T00:00:00.000Z"));
    await syncNow(remote);
    await useDevice(newDevice());
    const other = remote;
    other.uid = "user-2";
    const r = await syncNow(other);
    expect(r.ok).toBe(true);
    expect(r.pulledLogs).toBe(0);
    expect(await getAllLogs()).toHaveLength(0);
  });
});
