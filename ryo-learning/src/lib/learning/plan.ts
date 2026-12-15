import type { CategoryId, Question, QuestionType } from "../content/types";
import type { CardState, ReviewLog } from "./scheduler";
import { AUTO_TYPES, buildSession, studyDay, weaknessScore, type SessionItem } from "./session";
import { CATEGORIES } from "../content/categories";
import { seededRandom, shuffle } from "../text";
import { groupLogs } from "../stats";

/**
 * auto：今日の目標分 / more：目標達成後のもう1セット（目標と同じ問題数）/ exam：資格試験の模擬テスト
 */
export type StudyMode = "auto" | "more" | "weak" | "category" | "type" | "term" | "review" | "exam";

/** 模擬テストの問題数と既定の出題形式（○× と択一。分野ごとに exam.types で変えられる） */
export const EXAM_SIZE = 30;
const EXAM_TYPES: QuestionType[] = ["choice", "truefalse"];

/** 資格試験の分野は「今日の学習」には混ぜない（設定で学習分野に選んだ場合だけ混ぜる） */
export const DAILY_CATEGORY_IDS = CATEGORIES.filter((c) => !c.exam).map((c) => c.id);

export interface PlanRequest {
  mode: StudyMode;
  category?: CategoryId | null;
  type?: QuestionType | null;
  termId?: string | null;
  dailyGoal: number;
  studyCategories?: CategoryId[];
  now?: Date;
}

export interface PlanResult {
  items: SessionItem[];
  dueCount: number;
  deferredReviews: number;
  newAvailable: number;
  doneToday: number;
}

/** 学習モードに応じて出題リストを作る */
export function planStudy(questions: Question[], cards: CardState[], logs: ReviewLog[], req: PlanRequest): PlanResult {
  const now = req.now ?? new Date();
  const states = new Map(cards.map((c) => [c.questionId, c]));
  const byQ = groupLogs(logs);
  const today = studyDay(now);
  const doneToday = logs.filter((l) => studyDay(new Date(l.reviewedAt)) === today).length;
  const base = { dueCount: 0, deferredReviews: 0, newAvailable: 0, doneToday };

  const dailyCats = req.studyCategories?.length ? req.studyCategories : DAILY_CATEGORY_IDS;

  switch (req.mode) {
    case "exam": {
      const types = CATEGORIES.find((c) => c.id === req.category)?.exam?.types ?? EXAM_TYPES;
      const pool = questions.filter((q) => q.category === req.category && types.includes(q.type) && q.status !== "pending_review" && q.status !== "rejected");
      const picked = shuffle(pool, seededRandom(now.toISOString())).slice(0, EXAM_SIZE);
      return { ...base, items: picked.map((q) => ({ questionId: q.id, reason: states.get(q.id) ? "review" : "new" })) };
    }
    case "more": {
      // 目標達成後の追加分：今日すでに解いた数は差し引かず、目標と同じ数を出す
      const plan = buildSession(questions, states, byQ, { dailyGoal: req.dailyGoal, now, seed: now.toISOString(), categories: dailyCats });
      return { ...base, ...plan };
    }
    case "weak": {
      const scored = questions
        .filter((q) => AUTO_TYPES.includes(q.type))
        .map((q) => ({ q, w: weaknessScore(states.get(q.id), byQ.get(q.id) ?? [], now) }))
        .filter((x) => x.w > 0.3)
        .sort((a, b) => b.w - a.w)
        .slice(0, Math.max(req.dailyGoal, 10));
      return { ...base, items: scored.map((x) => ({ questionId: x.q.id, reason: "weak" })) };
    }
    case "term": {
      const qs = questions.filter((q) => q.termId === req.termId && AUTO_TYPES.includes(q.type));
      return { ...base, items: qs.map((q) => ({ questionId: q.id, reason: states.get(q.id) ? "review" : "new" })) };
    }
    case "review": {
      const plan = buildSession(questions, states, byQ, { dailyGoal: req.dailyGoal, now, minNewRatio: 0, maxReviewFactor: 5 });
      return { ...base, ...plan, items: plan.items.filter((i) => i.reason !== "new") };
    }
    case "category":
    case "type": {
      const plan = buildSession(questions, states, byQ, {
        dailyGoal: req.dailyGoal,
        now,
        categories: req.mode === "category" && req.category ? [req.category] : undefined,
        types: req.mode === "type" && req.type ? [req.type] : undefined,
      });
      return { ...base, ...plan };
    }
    default: {
      // 今日の目標を達成済みなら空にして、画面で「もう1セット」を案内する
      if (doneToday >= req.dailyGoal) return { ...base, items: [] };
      const plan = buildSession(questions, states, byQ, {
        dailyGoal: req.dailyGoal,
        doneToday,
        now,
        categories: dailyCats,
      });
      return { ...base, ...plan };
    }
  }
}
