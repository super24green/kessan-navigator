import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade as FsrsGrade } from "ts-fsrs";
import type { Grade } from "../content/types";

/**
 * 復習スケジュール（FSRS: Free Spaced Repetition Scheduler）
 *
 * 設計方針:
 * - 学習記録（ReviewLog）は追記のみの不変データ。
 * - カードの状態（CardState）はログを時系列に再生して決定的に求められる「キャッシュ」。
 *   → 複数端末のログを和集合でマージして再計算すれば、同期の競合が起きない。
 */

export interface ReviewLog {
  /** クライアント生成の UUID。二重登録防止のキー */
  id: string;
  questionId: string;
  grade: Grade;
  /** 正誤（自動採点問題のみ。暗記カードは grade>=3 を正答とみなす） */
  correct: boolean;
  reviewedAt: string; // ISO
  /** 回答にかかった時間(ms) */
  durationMs: number;
  /** 学習セッション id */
  sessionId?: string;
  /** 端末識別子（デバッグ・監査用） */
  deviceId?: string;
}

export interface CardState {
  questionId: string;
  due: string; // ISO
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: "new" | "learning" | "review" | "relearning";
  lastReview: string | null;
  /** 直近ログのID（同期時の整合確認用） */
  lastLogId: string | null;
  updatedAt: string;
}

export interface SchedulerOptions {
  /** 目標記憶保持率（0.8〜0.97）。高いほど復習頻度が上がる */
  retention?: number;
  /** 最大間隔（日） */
  maximumInterval?: number;
}

const STATE_NAME: Record<State, CardState["state"]> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Review]: "review",
  [State.Relearning]: "relearning",
};
const STATE_ENUM: Record<CardState["state"], State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

export function gradeToRating(g: Grade): FsrsGrade {
  return ([Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const)[g - 1];
}

function makeScheduler(opts: SchedulerOptions = {}) {
  return fsrs(
    generatorParameters({
      request_retention: Math.min(0.97, Math.max(0.8, opts.retention ?? 0.9)),
      maximum_interval: opts.maximumInterval ?? 3650,
      // ファジング（間隔のゆらぎ）は ts-fsrs ではカード状態から決まる seed を使うため、ログ再生でも決定的
      enable_fuzz: true,
    }),
  );
}

function toCard(s: CardState): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: 0,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: STATE_ENUM[s.state],
    last_review: s.lastReview ? new Date(s.lastReview) : undefined,
  };
}

function fromCard(questionId: string, c: Card, logId: string | null, now: Date): CardState {
  return {
    questionId,
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: STATE_NAME[c.state],
    lastReview: c.last_review ? c.last_review.toISOString() : null,
    lastLogId: logId,
    updatedAt: now.toISOString(),
  };
}

export function newCardState(questionId: string, now = new Date()): CardState {
  return fromCard(questionId, createEmptyCard(now), null, now);
}

/** 1回の回答を反映して次の状態を返す */
export function applyReview(
  prev: CardState | undefined,
  log: Pick<ReviewLog, "id" | "questionId" | "grade" | "reviewedAt">,
  opts?: SchedulerOptions,
): CardState {
  const at = new Date(log.reviewedAt);
  const base = prev ?? newCardState(log.questionId, at);
  const card = toCard(base);
  // 新規カードの due は作成時刻。過去の時刻で回答した場合に備え due を回答時刻へ寄せる
  if (base.state === "new") card.due = at;
  const result = makeScheduler(opts).next(card, at, gradeToRating(log.grade));
  return fromCard(log.questionId, result.card, log.id, at);
}

/** ログを時系列順に再生して状態を復元する（同期の競合解決に使用） */
export function replayLogs(questionId: string, logs: ReviewLog[], opts?: SchedulerOptions): CardState | undefined {
  const sorted = logs
    .filter((l) => l.questionId === questionId)
    .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt) || a.id.localeCompare(b.id));
  let state: CardState | undefined;
  for (const l of sorted) state = applyReview(state, l, opts);
  return state;
}

/** 現在の想起確率（0〜1）。未学習は 0 */
export function retrievability(s: CardState | undefined, now = new Date(), opts?: SchedulerOptions): number {
  if (!s || s.state === "new" || !s.lastReview) return 0;
  const r = makeScheduler(opts).get_retrievability(toCard(s), now, false);
  return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0;
}

export function isDue(s: CardState, now = new Date()): boolean {
  return s.state !== "new" && new Date(s.due).getTime() <= now.getTime();
}

/** 「習得済み」の判定：復習状態で安定度21日以上（=約3週間後でも90%想起できる） */
export function isMastered(s: CardState | undefined): boolean {
  return !!s && s.state === "review" && s.stability >= 21;
}

/** 次回復習までの日数の表示用 */
export function formatInterval(fromIso: string, toIso: string): string {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  const min = Math.round(ms / 60000);
  if (min < 60) return `${Math.max(1, min)}分後`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}時間後`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d}日後`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo}か月後`;
  return `${(d / 365).toFixed(1)}年後`;
}

/** 4段階の各選択肢を選んだ場合の次回間隔（ボタンに表示） */
export function previewIntervals(prev: CardState | undefined, questionId: string, now = new Date(), opts?: SchedulerOptions): Record<Grade, string> {
  const out = {} as Record<Grade, string>;
  for (const g of [1, 2, 3, 4] as Grade[]) {
    const next = applyReview(prev, { id: "preview", questionId, grade: g, reviewedAt: now.toISOString() }, opts);
    out[g] = formatInterval(now.toISOString(), next.due);
  }
  return out;
}
