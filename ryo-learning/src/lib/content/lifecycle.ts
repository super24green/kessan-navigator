import type { Question, Term } from "./types";

/**
 * 教材の重ね合わせ：初期教材に、利用者の追加・編集分（同じIDなら上書き）を重ねる。
 * deleted な教材は除外する。
 */
export function mergeContent<T extends { id: string }>(seed: T[], custom: (T & { deleted?: boolean })[]): T[] {
  const map = new Map<string, T>(seed.map((s) => [s.id, s]));
  for (const c of custom) {
    if (c.deleted) map.delete(c.id);
    else map.set(c.id, c);
  }
  return [...map.values()];
}

/** その日時点の「現在の税務年分」（暦年） */
export function currentTaxYear(today = new Date()): number {
  return today.getFullYear();
}

export interface TermForYear {
  term: Term;
  /** 表示している内容の適用年度 */
  year: number | null;
  /** 旧制度の説明を表示しているか */
  showingPrevious: boolean;
  /** 選択年度の情報が教材にない */
  unavailable: boolean;
  previousSummary?: string;
}

/**
 * 年度切り替え：選択した年度に応じた内容を返す。
 * 教材が持つ fiscalYear と previous（旧制度）を使い分ける。
 * 年度に依存しない一般知識（fiscalYear=null）はそのまま返す。
 */
export function termForYear(term: Term, year: number | null): TermForYear {
  if (term.fiscalYear === null || year === null || year === term.fiscalYear) {
    return { term, year: term.fiscalYear, showingPrevious: false, unavailable: false };
  }
  if (term.previous && term.previous.fiscalYear === year) {
    return { term, year, showingPrevious: true, unavailable: false, previousSummary: term.previous.summary };
  }
  return { term, year, showingPrevious: false, unavailable: true };
}

export type StaleReason = "expired" | "old_year" | "needs_update" | "unverified_long";

export interface StaleItem {
  term: Term;
  reason: StaleReason;
  message: string;
}

/**
 * 期限切れ・古い可能性のある教材を検出する。
 * - validUntil を過ぎた（経過措置の終了など）
 * - 暦年の税務教材で、適用年分が現在の年より前
 * - needs_update 状態
 * - 未確認のまま1年以上経過
 */
export function detectStale(terms: Term[], today = new Date()): StaleItem[] {
  const out: StaleItem[] = [];
  const ymd = today.toISOString().slice(0, 10);
  const year = currentTaxYear(today);
  for (const t of terms) {
    if (t.status === "rejected" || t.status === "pending_review") continue;
    if (t.validUntil && t.validUntil < ymd) {
      out.push({ term: t, reason: "expired", message: `有効期限（${t.validUntil}）を過ぎています。制度の終了・改正を確認してください。` });
      continue;
    }
    if (t.status === "needs_update") {
      out.push({ term: t, reason: "needs_update", message: "要更新に設定されています。" });
      continue;
    }
    if (t.fiscalYear !== null && t.fiscalYearKind === "calendar" && t.fiscalYear < year) {
      out.push({ term: t, reason: "old_year", message: `${t.fiscalYear}年分の内容です。${year}年分の改正有無を確認してください。` });
      continue;
    }
    if (t.status === "unverified") {
      const days = (today.getTime() - new Date(t.lastVerified).getTime()) / 86400000;
      if (days > 365) out.push({ term: t, reason: "unverified_long", message: "未確認のまま1年以上経過しています。" });
    }
  }
  return out;
}

/** 問題の確認状態（問題に指定がなければ用語の状態を継承） */
export function questionStatus(q: Question, termMap: Map<string, Term>): Term["status"] {
  return q.status ?? termMap.get(q.termId)?.status ?? "unverified";
}

/** 新しい年度版を作成（改正前後の教材を分離）：旧版を previous に退避した新しい教材を返す */
export function createNextYearVersion(term: Term, newYear: number): Term {
  return {
    ...term,
    fiscalYear: newYear,
    previous: term.fiscalYear !== null ? { fiscalYear: term.fiscalYear, summary: term.summary } : term.previous ?? null,
    status: "needs_update",
    version: (term.version ?? 1) + 1,
    lastVerified: new Date().toISOString().slice(0, 10),
  };
}
