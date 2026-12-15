import type { CategoryId, Question, Term } from "./content/types";
import { CATEGORIES } from "./content/categories";
import { isDue, isMastered, retrievability, type CardState, type ReviewLog } from "./learning/scheduler";
import { computeStreak, studyDay, weaknessScore } from "./learning/session";

export interface CategoryStat {
  id: CategoryId;
  name: string;
  total: number;
  attempted: number;
  answers: number;
  /** 正答率（その場で正解できた割合） */
  accuracy: number | null;
  /** 推定記憶保持率（いま解いたら思い出せる確率の平均＝長期的な定着） */
  retention: number | null;
  mastered: number;
  /** 理解度：網羅率×定着率（0〜1） */
  understanding: number;
}

export interface WeakTerm {
  termId: string;
  term: string;
  category: CategoryId;
  score: number;
  wrong: number;
  answers: number;
}

export interface PeriodPoint {
  label: string;
  count: number;
  correct: number;
  minutes: number;
  accuracy: number | null;
}

export interface Stats {
  totalAnswers: number;
  totalMinutes: number;
  uniqueQuestions: number;
  accuracy: number | null;
  accuracy30: number | null;
  retention: number | null;
  masteredQuestions: number;
  masteredTerms: number;
  learnedTerms: number;
  streak: number;
  today: { done: number; correct: number; minutes: number; newTerms: number };
  dueNow: number;
  forecast: { day: string; count: number }[];
  categories: CategoryStat[];
  weak: WeakTerm[];
  daily: PeriodPoint[];
  weekly: PeriodPoint[];
  monthly: PeriodPoint[];
  studyDays: Set<string>;
}

const ratio = (a: number, b: number) => (b ? a / b : null);

export function groupLogs(logs: ReviewLog[]): Map<string, ReviewLog[]> {
  const m = new Map<string, ReviewLog[]>();
  for (const l of [...logs].sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))) {
    const arr = m.get(l.questionId);
    if (arr) arr.push(l);
    else m.set(l.questionId, [l]);
  }
  return m;
}

/**
 * 学習分析。
 * 正答率（accuracy）はその場で答えられた割合、定着率（retention）は FSRS による
 * 「今この瞬間に思い出せる確率」の平均で、長期的な記憶を表す。両者は別物として表示する。
 */
export function computeStats(input: {
  logs: ReviewLog[];
  cards: CardState[];
  questions: Question[];
  terms: Term[];
  now?: Date;
}): Stats {
  const now = input.now ?? new Date();
  const qMap = new Map(input.questions.map((q) => [q.id, q]));
  const cardMap = new Map(input.cards.map((c) => [c.questionId, c]));
  const logs = input.logs.filter((l) => qMap.has(l.questionId));
  const byQ = groupLogs(logs);
  const today = studyDay(now);
  const studyDays = new Set(logs.map((l) => studyDay(new Date(l.reviewedAt))));

  const correct = logs.filter((l) => l.correct).length;
  const since30 = now.getTime() - 30 * 86400000;
  const recent = logs.filter((l) => new Date(l.reviewedAt).getTime() >= since30);
  const reviewed = input.cards.filter((c) => c.state !== "new" && qMap.has(c.questionId));
  const retention = reviewed.length ? reviewed.reduce((s, c) => s + retrievability(c, now), 0) / reviewed.length : null;

  // 用語ごとの集計
  const termAgg = new Map<string, { cards: CardState[]; wrong: number; answers: number; weak: number }>();
  for (const q of input.questions) {
    const c = cardMap.get(q.id);
    const ls = byQ.get(q.id) ?? [];
    if (!c && !ls.length) continue;
    const a = termAgg.get(q.termId) ?? { cards: [], wrong: 0, answers: 0, weak: 0 };
    if (c && c.state !== "new") a.cards.push(c);
    a.answers += ls.length;
    a.wrong += ls.filter((l) => !l.correct).length;
    a.weak = Math.max(a.weak, weaknessScore(c, ls, now));
    termAgg.set(q.termId, a);
  }
  let masteredTerms = 0;
  for (const a of termAgg.values()) {
    // 覚えた用語：解いた問題がすべて定着（安定度21日以上）している
    if (a.cards.length && a.cards.every((c) => isMastered(c))) masteredTerms++;
  }
  const termMap = new Map(input.terms.map((t) => [t.id, t]));
  const weak: WeakTerm[] = [...termAgg.entries()]
    .filter(([, a]) => a.weak > 0.3)
    .map(([termId, a]) => ({
      termId,
      term: termMap.get(termId)?.term ?? termId,
      category: (termMap.get(termId)?.category ?? "bookkeeping") as CategoryId,
      score: a.weak,
      wrong: a.wrong,
      answers: a.answers,
    }))
    .sort((x, y) => y.score - x.score)
    .slice(0, 10);

  const categories: CategoryStat[] = CATEGORIES.map((cat) => {
    const qs = input.questions.filter((q) => q.category === cat.id);
    const cs = qs.map((q) => cardMap.get(q.id)).filter((c): c is CardState => !!c && c.state !== "new");
    const ls = qs.flatMap((q) => byQ.get(q.id) ?? []);
    const ret = cs.length ? cs.reduce((s, c) => s + retrievability(c, now), 0) / cs.length : null;
    const coverage = qs.length ? cs.length / qs.length : 0;
    return {
      id: cat.id,
      name: cat.name,
      total: qs.length,
      attempted: cs.length,
      answers: ls.length,
      accuracy: ratio(ls.filter((l) => l.correct).length, ls.length),
      retention: ret,
      mastered: cs.filter((c) => isMastered(c)).length,
      understanding: coverage * (ret ?? 0),
    };
  });

  const todayLogs = logs.filter((l) => studyDay(new Date(l.reviewedAt)) === today);
  const firstSeen = new Map<string, string>();
  for (const [qid, ls] of byQ) firstSeen.set(qid, studyDay(new Date(ls[0].reviewedAt)));
  const newTermsToday = new Set(
    [...firstSeen.entries()].filter(([, d]) => d === today).map(([qid]) => qMap.get(qid)!.termId),
  ).size;

  const forecast: { day: string; count: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    forecast.push({ day: studyDay(d), count: 0 });
  }
  for (const c of reviewed) {
    const day = studyDay(new Date(c.due));
    const f = forecast.find((x) => x.day === day) ?? (day < forecast[0].day ? forecast[0] : undefined);
    if (f) f.count++;
  }

  return {
    totalAnswers: logs.length,
    totalMinutes: Math.round(logs.reduce((s, l) => s + (l.durationMs || 0), 0) / 60000),
    uniqueQuestions: byQ.size,
    accuracy: ratio(correct, logs.length),
    accuracy30: ratio(recent.filter((l) => l.correct).length, recent.length),
    retention,
    masteredQuestions: reviewed.filter((c) => isMastered(c)).length,
    masteredTerms,
    learnedTerms: termAgg.size,
    streak: computeStreak(studyDays, today),
    today: {
      done: todayLogs.length,
      correct: todayLogs.filter((l) => l.correct).length,
      minutes: Math.round(todayLogs.reduce((s, l) => s + (l.durationMs || 0), 0) / 60000),
      newTerms: newTermsToday,
    },
    dueNow: reviewed.filter((c) => isDue(c, now)).length,
    forecast,
    categories,
    weak,
    daily: series(logs, now, "day", 14),
    weekly: series(logs, now, "week", 12),
    monthly: series(logs, now, "month", 12),
    studyDays,
  };
}

function bucketKey(d: Date, unit: "day" | "week" | "month"): string {
  const day = studyDay(d);
  if (unit === "day") return day;
  if (unit === "month") return day.slice(0, 7);
  const t = new Date(`${day}T12:00:00`);
  const dow = (t.getDay() + 6) % 7; // 月曜始まり
  t.setDate(t.getDate() - dow);
  return studyDay(new Date(t.getTime() + 4 * 3600000));
}

function series(logs: ReviewLog[], now: Date, unit: "day" | "week" | "month", n: number): PeriodPoint[] {
  const keys: string[] = [];
  const cur = new Date(now);
  for (let i = 0; i < n; i++) {
    const k = bucketKey(cur, unit);
    if (!keys.includes(k)) keys.unshift(k);
    if (unit === "day") cur.setDate(cur.getDate() - 1);
    else if (unit === "week") cur.setDate(cur.getDate() - 7);
    else cur.setMonth(cur.getMonth() - 1, 15);
  }
  const map = new Map(keys.map((k) => [k, { count: 0, correct: 0, ms: 0 }]));
  for (const l of logs) {
    const b = map.get(bucketKey(new Date(l.reviewedAt), unit));
    if (!b) continue;
    b.count++;
    if (l.correct) b.correct++;
    b.ms += l.durationMs || 0;
  }
  return keys.map((k) => {
    const b = map.get(k)!;
    const label = unit === "month" ? `${Number(k.slice(5, 7))}月` : `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;
    return { label, count: b.count, correct: b.correct, minutes: Math.round(b.ms / 60000), accuracy: ratio(b.correct, b.count) };
  });
}
