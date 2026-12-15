import { describe, expect, it } from "vitest";
import { SEED_QUESTIONS, SEED_TERMS } from "@/lib/content";
import { EXAM_SIZE, planStudy } from "@/lib/learning/plan";
import { computeStats } from "@/lib/stats";
import { applyReview, type CardState, type ReviewLog } from "@/lib/learning/scheduler";
import { TermIndex } from "@/lib/search";
import { createNextYearVersion, detectStale, termForYear } from "@/lib/content/lifecycle";

const NOW = new Date("2026-12-14T03:00:00.000Z"); // JST 12:00
let n = 0;
const mk = (q: string, at: string, grade: ReviewLog["grade"]): ReviewLog => ({ id: `id-${++n}`, questionId: q, grade, correct: grade >= 3, reviewedAt: at, durationMs: 8000 });

function replay(logs: ReviewLog[]): CardState[] {
  const m = new Map<string, CardState>();
  for (const l of [...logs].sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))) m.set(l.questionId, applyReview(m.get(l.questionId), l));
  return [...m.values()];
}

describe("出題計画", () => {
  it("初回は目標数だけ新しい問題を出す", () => {
    const p = planStudy(SEED_QUESTIONS, [], [], { mode: "auto", dailyGoal: 10, now: NOW });
    expect(p.items).toHaveLength(10);
    expect(p.items.every((i) => i.reason === "new")).toBe(true);
    expect(new Set(p.items.map((i) => i.questionId)).size).toBe(10);
  });

  it("目標 5/10/20/30/50 で出題数が変わる", () => {
    for (const g of [5, 10, 20, 30, 50]) expect(planStudy(SEED_QUESTIONS, [], [], { mode: "auto", dailyGoal: g, now: NOW }).items.length).toBe(g);
  });

  it("期限が来た復習を優先し、多すぎる復習は先送りする", () => {
    const qs = SEED_QUESTIONS.filter((q) => q.type === "choice").slice(0, 60);
    const logs = qs.map((q) => mk(q.id, "2026-11-01T00:00:00.000Z", 3));
    const cards = replay(logs);
    const p = planStudy(SEED_QUESTIONS, cards, logs, { mode: "auto", dailyGoal: 10, now: NOW });
    expect(p.dueCount).toBe(60);
    expect(p.items.length).toBeLessThanOrEqual(20);
    expect(p.items.filter((i) => i.reason !== "new").length).toBeGreaterThan(0);
    expect(p.deferredReviews).toBeGreaterThan(0);
  });

  it("苦手モードは間違えた問題を抽出する", () => {
    const [a, b] = SEED_QUESTIONS.filter((q) => q.type === "choice");
    const logs = [mk(a.id, "2026-12-10T00:00:00.000Z", 1), mk(a.id, "2026-12-11T00:00:00.000Z", 1), mk(b.id, "2026-12-10T00:00:00.000Z", 4)];
    const p = planStudy(SEED_QUESTIONS, replay(logs), logs, { mode: "weak", dailyGoal: 10, now: NOW });
    expect(p.items.map((i) => i.questionId)).toContain(a.id);
    expect(p.items.map((i) => i.questionId)).not.toContain(b.id);
  });

  it("今日の目標を達成したら自動出題は空になり、「もう1セット」は目標と同じ数を出す", () => {
    const done = SEED_QUESTIONS.filter((q) => q.type === "choice").slice(0, 10);
    const logs = done.map((q, i) => mk(q.id, `2026-12-14T0${Math.floor(i / 6)}:${String((i % 6) * 10).padStart(2, "0")}:00.000Z`, 3));
    const cards = replay(logs);
    expect(planStudy(SEED_QUESTIONS, cards, logs, { mode: "auto", dailyGoal: 10, now: NOW }).items).toHaveLength(0);
    const more = planStudy(SEED_QUESTIONS, cards, logs, { mode: "more", dailyGoal: 10, now: NOW });
    expect(more.items).toHaveLength(10);
  });

  it("資格試験（生命保険）は今日の学習に混ざらず、模擬テストは○×と択一だけを出す", () => {
    const map = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));
    const daily = planStudy(SEED_QUESTIONS, [], [], { mode: "auto", dailyGoal: 50, now: NOW });
    expect(daily.items.some((i) => map.get(i.questionId)!.category === "lifeins")).toBe(false);
    const chosen = planStudy(SEED_QUESTIONS, [], [], { mode: "auto", dailyGoal: 10, now: NOW, studyCategories: ["lifeins"] });
    expect(chosen.items.every((i) => map.get(i.questionId)!.category === "lifeins")).toBe(true);
    const exam = planStudy(SEED_QUESTIONS, [], [], { mode: "exam", category: "lifeins", dailyGoal: 10, now: NOW });
    expect(exam.items).toHaveLength(EXAM_SIZE);
    expect(exam.items.every((i) => ["choice", "truefalse"].includes(map.get(i.questionId)!.type) && map.get(i.questionId)!.category === "lifeins")).toBe(true);
    const boki = planStudy(SEED_QUESTIONS, [], [], { mode: "exam", category: "boki3", dailyGoal: 10, now: NOW });
    expect(boki.items.length).toBe(30);
    expect(boki.items.every((i) => map.get(i.questionId)!.category === "boki3" && ["choice", "truefalse", "journal", "numeric"].includes(map.get(i.questionId)!.type))).toBe(true);
  });

  it("分野指定ではその分野だけを出す", () => {
    const p = planStudy(SEED_QUESTIONS, [], [], { mode: "category", category: "consumption", dailyGoal: 10, now: NOW });
    const map = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items.every((i) => map.get(i.questionId)!.category === "consumption")).toBe(true);
  });
});

describe("学習分析", () => {
  it("正答率・連続学習日数・弱点を計算する", () => {
    const [a, b] = SEED_QUESTIONS.filter((q) => q.type === "choice");
    const logs = [
      mk(a.id, "2026-12-12T01:00:00.000Z", 1),
      mk(a.id, "2026-12-13T01:00:00.000Z", 1),
      mk(b.id, "2026-12-13T01:00:00.000Z", 3),
      mk(b.id, "2026-12-14T01:00:00.000Z", 3),
    ];
    const s = computeStats({ logs, cards: replay(logs), questions: SEED_QUESTIONS, terms: SEED_TERMS, now: NOW });
    expect(s.totalAnswers).toBe(4);
    expect(s.accuracy).toBeCloseTo(0.5);
    expect(s.streak).toBe(3);
    expect(s.today.done).toBe(1);
    expect(s.weak.some((w) => w.termId === a.termId)).toBe(true);
    expect(s.retention).not.toBeNull();
  });
});

describe("辞典検索", () => {
  const idx = new TermIndex(SEED_TERMS);
  it("日本語・読み仮名・部分一致で探せる", () => {
    expect(idx.search("減価償却")[0].term.term).toContain("減価償却");
    expect(idx.search("げんかしょうきゃく").length).toBeGreaterThan(0);
    expect(idx.search("インボイス").length).toBeGreaterThan(0);
    expect(idx.search("ｲﾝﾎﾞｲｽ").length).toBeGreaterThan(0);
  });
  it("分野で絞り込める", () => {
    expect(idx.search("税", { category: "consumption" }).every((h) => h.term.category === "consumption")).toBe(true);
  });
});

describe("税制年度の切り替え", () => {
  const base = { ...SEED_TERMS.find((t) => t.fiscalYear !== null)! };
  it("旧年度を選ぶと改正前の内容を返す", () => {
    const next = createNextYearVersion(base, (base.fiscalYear ?? 2026) + 1);
    expect(next.status).toBe("needs_update");
    expect(next.previous?.fiscalYear).toBe(base.fiscalYear);
    const old = termForYear(next, base.fiscalYear);
    expect(old.showingPrevious).toBe(true);
    expect(old.previousSummary).toBe(base.summary);
    expect(termForYear(next, next.fiscalYear).showingPrevious).toBe(false);
    expect(termForYear(next, 1999).unavailable).toBe(true);
  });
  it("有効期限切れ・古い年分を検出する", () => {
    const stale = detectStale([{ ...base, validUntil: "2026-01-01" }, { ...base, id: "x2", fiscalYear: 2020, fiscalYearKind: "calendar", validUntil: null }], NOW);
    expect(stale.map((s) => s.reason)).toEqual(["expired", "old_year"]);
  });
});
