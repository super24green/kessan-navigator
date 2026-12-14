import type { CategoryId, Question, QuestionType } from "../content/types";
import { isDue, retrievability, type CardState, type ReviewLog } from "./scheduler";
import { seededRandom, shuffle } from "../text";

export interface SessionOptions {
  /** 1日の目標問題数（5/10/20など） */
  dailyGoal: number;
  /** 今日すでに解いた数（目標の残りだけ出題） */
  doneToday?: number;
  /** 復習の上限（目標の何倍まで）。復習が溜まりすぎてもこの数で打ち切る */
  maxReviewFactor?: number;
  /** 新出問題の最低割合（復習が多くても新しい問題を少し混ぜる） */
  minNewRatio?: number;
  /** 長期間触れていない問題とみなす日数 */
  staleDays?: number;
  categories?: CategoryId[];
  types?: QuestionType[];
  now?: Date;
  /** 乱数シード（テスト用） */
  seed?: string;
}

export interface SessionItem {
  questionId: string;
  reason: "review" | "weak" | "new" | "stale";
}

export interface SessionPlan {
  items: SessionItem[];
  dueCount: number;
  newAvailable: number;
  /** 上限で今日は見送った復習数 */
  deferredReviews: number;
}

/** 自動出題に含める形式（実務シミュレーションは記述式なので専用画面で扱う） */
export const AUTO_TYPES: QuestionType[] = ["flashcard", "choice", "truefalse", "cloze", "journal", "numeric"];

/**
 * 苦手度スコア（0〜1+）。忘れた回数・直近の誤答・低い想起確率で上がる。
 */
export function weaknessScore(state: CardState | undefined, logs: ReviewLog[], now = new Date()): number {
  if (!state || state.state === "new") return 0;
  const recent = logs.slice(-5);
  const wrongRecent = recent.filter((l) => !l.correct).length / Math.max(1, recent.length);
  const r = retrievability(state, now);
  return state.lapses * 0.25 + wrongRecent + (1 - r) * 0.5;
}

/**
 * その日に適した問題を自動選定する。
 * 1. 期限が来た復習（苦手・期限超過が大きい順）を上限まで
 * 2. 新出問題（初級→中級→実務応用、分野は偏らないようラウンドロビン）
 * 3. 長期間触れていない問題を少し混ぜる（忘却の確認）
 */
export function buildSession(
  questions: Question[],
  states: Map<string, CardState>,
  logsByQuestion: Map<string, ReviewLog[]>,
  opts: SessionOptions,
): SessionPlan {
  const now = opts.now ?? new Date();
  const goal = Math.max(1, opts.dailyGoal - (opts.doneToday ?? 0));
  const maxReviews = Math.ceil(opts.dailyGoal * (opts.maxReviewFactor ?? 2));
  const minNew = Math.ceil(goal * (opts.minNewRatio ?? 0.2));
  const staleMs = (opts.staleDays ?? 60) * 86400000;
  const types = opts.types ?? AUTO_TYPES;
  const rand = seededRandom(opts.seed ?? now.toISOString().slice(0, 10));

  const pool = questions.filter(
    (q) =>
      types.includes(q.type) &&
      (!opts.categories?.length || opts.categories.includes(q.category)) &&
      q.status !== "pending_review" &&
      q.status !== "rejected",
  );

  const due: { q: Question; priority: number; weak: number }[] = [];
  const fresh: Question[] = [];
  const stale: Question[] = [];
  for (const q of pool) {
    const s = states.get(q.id);
    if (!s || s.state === "new") {
      fresh.push(q);
      continue;
    }
    if (isDue(s, now)) {
      const overdueDays = (now.getTime() - new Date(s.due).getTime()) / 86400000;
      const weak = weaknessScore(s, logsByQuestion.get(q.id) ?? [], now);
      // 期限超過が長いほど・苦手なほど優先。期限超過は安定度で正規化
      const priority = weak * 2 + overdueDays / Math.max(1, s.stability);
      due.push({ q, priority, weak });
    } else if (s.lastReview && now.getTime() - new Date(s.lastReview).getTime() > staleMs) {
      stale.push(q);
    }
  }

  due.sort((a, b) => b.priority - a.priority);
  // 復習が目標を大きく超える場合は新出を減らす（ただし最低限は混ぜる）。
  // 復習の積み残しが目標の3倍を超えたら新出は止めて復習に集中する。
  const backlogHeavy = due.length > opts.dailyGoal * 3;
  const reviewSlots = Math.min(due.length, maxReviews, backlogHeavy ? goal : Math.max(0, goal - Math.min(minNew, fresh.length)));
  const reviews = due.slice(0, reviewSlots);
  const deferredReviews = due.length - reviews.length;

  const items: SessionItem[] = reviews.map((d) => ({ questionId: d.q.id, reason: d.weak >= 0.75 ? "weak" : "review" }));

  // 長期未学習を1問だけ混ぜる
  if (items.length < goal && stale.length) {
    const s = shuffle(stale, rand)[0];
    items.push({ questionId: s.id, reason: "stale" });
  }

  // 新出：レベル順、分野ラウンドロビン
  const newSlots = backlogHeavy ? 0 : goal - items.length;
  if (newSlots > 0 && fresh.length) {
    const byCat = new Map<CategoryId, Question[]>();
    for (const q of shuffle(fresh, rand).sort((a, b) => a.level - b.level)) {
      const arr = byCat.get(q.category) ?? [];
      arr.push(q);
      byCat.set(q.category, arr);
    }
    const cats = shuffle([...byCat.keys()], rand);
    let added = 0;
    while (added < newSlots && cats.some((c) => byCat.get(c)!.length)) {
      for (const c of cats) {
        const q = byCat.get(c)!.shift();
        if (q) {
          items.push({ questionId: q.id, reason: "new" });
          if (++added >= newSlots) break;
        }
      }
    }
  }

  // 復習と新出を交互に近い形で並べる（同じ種類が続いて飽きないように）
  const ordered = interleave(items, rand);
  return { items: ordered, dueCount: due.length, newAvailable: fresh.length, deferredReviews };
}

function interleave(items: SessionItem[], rand: () => number): SessionItem[] {
  const reviews = items.filter((i) => i.reason !== "new");
  const news = items.filter((i) => i.reason === "new");
  const out: SessionItem[] = [];
  while (reviews.length || news.length) {
    if (reviews.length) out.push(reviews.shift()!);
    if (news.length && (rand() < 0.7 || !reviews.length)) out.push(news.shift()!);
  }
  return out;
}

/** 本日（ローカル日付）の境界。午前4時を日付の区切りとする（深夜学習を前日に含める） */
export function studyDay(d: Date, cutoffHour = 4): string {
  const t = new Date(d.getTime() - cutoffHour * 3600000);
  const y = t.getFullYear();
  const m = String(t.getMonth() + 1).padStart(2, "0");
  const day = String(t.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 連続学習日数 */
export function computeStreak(studyDays: Set<string>, today: string): number {
  let streak = 0;
  const d = new Date(`${today}T12:00:00`);
  // 今日まだ学習していなくても、昨日まで続いていれば継続中とみなす
  if (!studyDays.has(today)) d.setDate(d.getDate() - 1);
  for (;;) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!studyDays.has(key)) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}
