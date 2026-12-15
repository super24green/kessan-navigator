import type { CategoryId, Question, Term } from "./types";
import * as nencho from "./data/nencho";
import * as payroll from "./data/payroll";
import * as bookkeeping from "./data/bookkeeping";
import * as monthly from "./data/monthly";
import * as closing from "./data/closing";
import * as corporate from "./data/corporate";
import * as consumption from "./data/consumption";
import * as analysis from "./data/analysis";
import * as economy from "./data/economy";
import * as lifeins from "./data/lifeins";
import * as taxplan from "./data/taxplan";
import * as boki3 from "./data/boki3";

export * from "./types";
export { CATEGORIES, CATEGORY_MAP, EXAM_CATEGORIES, TOTAL_TARGET } from "./categories";

const MODULES: Record<CategoryId, { terms: Term[]; questions: Question[] }> = {
  nencho,
  payroll,
  bookkeeping,
  monthly,
  closing,
  corporate,
  consumption,
  analysis,
  economy,
  lifeins,
  taxplan,
  boki3,
};

/** 同梱の初期教材（不変）。利用者の追加・編集分は content-store で重ね合わせる。 */
export const SEED_TERMS: Term[] = Object.values(MODULES).flatMap((m) => m.terms);
export const SEED_QUESTIONS: Question[] = Object.values(MODULES).flatMap((m) => m.questions);

export const SEED_TERM_MAP: Map<string, Term> = new Map(SEED_TERMS.map((t) => [t.id, t]));
export const SEED_QUESTION_MAP: Map<string, Question> = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));

export function questionsByCategory(questions: Question[]): Record<CategoryId, Question[]> {
  const out = {} as Record<CategoryId, Question[]>;
  for (const q of questions) (out[q.category] ??= []).push(q);
  return out;
}
