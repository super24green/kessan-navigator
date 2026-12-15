import { describe, expect, it } from "vitest";
import { applyReview, isDue, isMastered, previewIntervals, replayLogs, retrievability, type ReviewLog } from "@/lib/learning/scheduler";

const log = (id: string, grade: 1 | 2 | 3 | 4, at: string, questionId = "q1"): ReviewLog => ({
  id, questionId, grade, correct: grade >= 3, reviewedAt: at, durationMs: 1000,
});

describe("自動復習日の計算（FSRS）", () => {
  it("新規カードを「覚えている」で回答すると次回は未来になる", () => {
    const s = applyReview(undefined, log("a", 3, "2026-01-01T09:00:00.000Z"));
    expect(new Date(s.due).getTime()).toBeGreaterThan(new Date("2026-01-01T09:00:00.000Z").getTime());
    expect(s.reps).toBe(1);
  });

  it("理解度が高いほど次回の間隔が長い（忘れた < 難しい < 覚えている < 完全に理解）", () => {
    const at = "2026-01-01T09:00:00.000Z";
    const dues = ([1, 2, 3, 4] as const).map((g) => new Date(applyReview(undefined, log("x" + g, g, at)).due).getTime());
    expect(dues[0]).toBeLessThan(dues[1]);
    expect(dues[1]).toBeLessThan(dues[2]);
    expect(dues[2]).toBeLessThan(dues[3]);
  });

  it("覚えた問題は回答を重ねるごとに出題間隔が延びる", () => {
    let s = applyReview(undefined, log("1", 3, "2026-01-01T00:00:00.000Z"));
    const intervals: number[] = [];
    for (let i = 2; i <= 6; i++) {
      const at = s.due;
      s = applyReview(s, log(String(i), 3, at));
      intervals.push(new Date(s.due).getTime() - new Date(at).getTime());
    }
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]).toBeGreaterThanOrEqual(intervals[i - 1]);
  });

  it("忘れた場合は lapses が増え、間隔が短くなる", () => {
    let s = applyReview(undefined, log("1", 4, "2026-01-01T00:00:00.000Z"));
    s = applyReview(s, log("2", 3, s.due));
    const before = s.stability;
    s = applyReview(s, log("3", 1, s.due));
    expect(s.lapses).toBe(1);
    expect(s.stability).toBeLessThan(before);
  });

  it("ログの再生は順序に依存せず同じ状態になる（同期競合の解決）", () => {
    const logs = [
      log("b", 3, "2026-01-03T00:00:00.000Z"),
      log("a", 4, "2026-01-01T00:00:00.000Z"),
      log("c", 1, "2026-01-10T00:00:00.000Z"),
    ];
    const s1 = replayLogs("q1", logs)!;
    const s2 = replayLogs("q1", [...logs].reverse())!;
    expect(s1).toEqual(s2);
    expect(s1.lastLogId).toBe("c");
  });

  it("想起確率は時間とともに下がり、期限判定ができる", () => {
    const s = applyReview(undefined, log("1", 3, "2026-01-01T00:00:00.000Z"));
    const r1 = retrievability(s, new Date("2026-01-02T00:00:00.000Z"));
    const r2 = retrievability(s, new Date("2026-03-01T00:00:00.000Z"));
    expect(r1).toBeGreaterThan(r2);
    expect(isDue(s, new Date("2027-01-01T00:00:00.000Z"))).toBe(true);
    expect(isMastered(s)).toBe(false);
  });

  it("4段階ボタン用の次回間隔プレビューを返す", () => {
    const p = previewIntervals(undefined, "q1", new Date("2026-01-01T00:00:00.000Z"));
    expect(Object.keys(p)).toHaveLength(4);
    expect(p[1]).toMatch(/分後|時間後|日後/);
  });
});
