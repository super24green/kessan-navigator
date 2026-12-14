import type { CategoryId, Question, QuestionType } from "../content/types";
import type { CardState, ReviewLog } from "./scheduler";
import { AUTO_TYPES, buildSession, studyDay, weaknessScore, type SessionItem } from "./session";
import { groupLogs } from "../stats";

export type StudyMode = "auto" | "weak" | "category" | "type" | "term" | "review";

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

  switch (req.mode) {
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
      const plan = buildSession(questions, states, byQ, {
        dailyGoal: req.dailyGoal,
        doneToday,
        now,
        categories: req.studyCategories?.length ? req.studyCategories : undefined,
      });
      return { ...base, ...plan };
    }
  }
}
