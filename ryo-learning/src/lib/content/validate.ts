import type { Question, Term } from "./types";
import { CATEGORY_IDS } from "./types";
import { containsSensitiveData } from "../security/sensitive";

export interface ValidationIssue {
  id: string;
  field: string;
  message: string;
  severity: "error" | "warning";
}

const isUrl = (u: string) => /^https:\/\/[^\s]+$/.test(u);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export function validateTerm(t: Term, knownTermIds?: Set<string>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (field: string, message: string) => issues.push({ id: t.id, field, message, severity: "error" });
  const warn = (field: string, message: string) => issues.push({ id: t.id, field, message, severity: "warning" });

  if (!t.id?.trim()) err("id", "IDがありません");
  if (!CATEGORY_IDS.includes(t.category)) err("category", "分野が不正です");
  for (const f of ["term", "reading", "summary", "detail", "purpose", "example", "usage", "pitfalls"] as const) {
    if (!t[f] || !String(t[f]).trim()) err(f, `${f} が空です`);
  }
  if (t.reading && !/^[぀-ゟー・（）()、\s]+$/.test(t.reading)) warn("reading", "読み仮名はひらがなで入力してください");
  if (!isDate(t.lastVerified)) err("lastVerified", "最終確認日の形式が不正です（YYYY-MM-DD）");
  if (![1, 2, 3].includes(t.level)) err("level", "難易度が不正です");
  if (t.fiscalYear !== null && (!Number.isInteger(t.fiscalYear) || t.fiscalYear < 1989 || t.fiscalYear > 2100))
    err("fiscalYear", "適用年度が不正です");
  if (!t.sources?.length) {
    // 根拠資料がない教材は確認済みにできない
    if (t.status === "verified") err("sources", "根拠資料がないため確認済みにできません");
    else warn("sources", "根拠資料が未登録です（根拠が確認できない旨を表示します）");
  }
  for (const s of t.sources ?? []) {
    if (!isUrl(s.url)) err("sources", `参照URLが不正です: ${s.url}`);
    if (!s.title?.trim()) err("sources", "根拠資料のタイトルが空です");
  }
  if (knownTermIds) {
    for (const r of t.related ?? []) if (!knownTermIds.has(r)) err("related", `関連用語が存在しません: ${r}`);
  }
  if ((t.related ?? []).includes(t.id)) err("related", "自分自身を関連用語にしています");
  const text = [t.term, t.summary, t.detail, t.example, t.usage, t.pitfalls].join("\n");
  const sensitive = containsSensitiveData(text);
  if (sensitive) err("content", `機密情報の可能性があるため登録できません（${sensitive}）`);
  return issues;
}

export function validateQuestion(q: Question, knownTermIds?: Set<string>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (field: string, message: string) => issues.push({ id: q.id, field, message, severity: "error" });

  if (!q.id?.trim()) err("id", "IDがありません");
  if (!q.prompt?.trim()) err("prompt", "問題文が空です");
  if (!q.explanation?.trim()) err("explanation", "解説が空です");
  if (!CATEGORY_IDS.includes(q.category)) err("category", "分野が不正です");
  if (knownTermIds && !knownTermIds.has(q.termId)) err("termId", `関連用語が存在しません: ${q.termId}`);

  switch (q.type) {
    case "flashcard":
      if (!q.answer?.trim()) err("answer", "回答が空です");
      break;
    case "choice": {
      if (q.choices.length !== 4) err("choices", "四択は選択肢が4つ必要です");
      const correct = q.choices.filter((c) => c.correct).length;
      if (correct !== 1) err("choices", "正解はちょうど1つにしてください");
      if (q.choices.some((c) => !c.reason?.trim())) err("choices", "すべての選択肢に理由が必要です");
      const texts = new Set(q.choices.map((c) => c.text));
      if (texts.size !== q.choices.length) err("choices", "選択肢が重複しています");
      break;
    }
    case "truefalse":
      if (typeof q.answer !== "boolean") err("answer", "○×の正解が不正です");
      break;
    case "cloze":
      if (!q.prompt.includes("＿＿")) err("prompt", "穴埋め箇所（＿＿）がありません");
      if (!q.accepted.length || q.accepted.some((a) => !a.trim())) err("accepted", "正解の語が空です");
      break;
    case "journal": {
      const debit = q.lines.filter((l) => l.side === "debit").reduce((s, l) => s + l.amount, 0);
      const credit = q.lines.filter((l) => l.side === "credit").reduce((s, l) => s + l.amount, 0);
      if (debit !== credit) err("lines", `貸借が一致しません（借方${debit} / 貸方${credit}）`);
      if (!q.lines.some((l) => l.side === "debit") || !q.lines.some((l) => l.side === "credit"))
        err("lines", "借方・貸方の両方が必要です");
      if (q.lines.some((l) => !(l.amount > 0) || !Number.isInteger(l.amount))) err("lines", "金額は正の整数にしてください");
      if (!q.background?.trim()) err("background", "取引の背景が空です");
      for (const l of q.lines) if (!q.accountOptions.includes(l.account)) err("accountOptions", `選択肢に ${l.account} がありません`);
      break;
    }
    case "numeric":
      if (!Number.isFinite(q.answer)) err("answer", "数値の正解が不正です");
      if (!(q.tolerance >= 0)) err("tolerance", "許容誤差が不正です");
      if (!q.method?.trim()) err("method", "暗算方法・考え方が空です");
      break;
    case "simulation":
      if (!q.scenario?.trim()) err("scenario", "状況設定が空です");
      if (q.keyPoints.length < 2) err("keyPoints", "評価ポイントを2つ以上設定してください");
      if (!q.modelAnswer?.trim()) err("modelAnswer", "模範解答が空です");
      break;
  }
  const sensitive = containsSensitiveData(JSON.stringify(q));
  if (sensitive) err("content", `機密情報の可能性があるため登録できません（${sensitive}）`);
  return issues;
}

export function validateAll(terms: Term[], questions: Question[]): ValidationIssue[] {
  const termIds = new Set(terms.map((t) => t.id));
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  for (const t of terms) {
    if (seen.has(t.id)) issues.push({ id: t.id, field: "id", message: "用語IDが重複しています", severity: "error" });
    seen.add(t.id);
    issues.push(...validateTerm(t, termIds));
  }
  const qSeen = new Set<string>();
  for (const q of questions) {
    if (qSeen.has(q.id)) issues.push({ id: q.id, field: "id", message: "問題IDが重複しています", severity: "error" });
    qSeen.add(q.id);
    issues.push(...validateQuestion(q, termIds));
    const t = terms.find((x) => x.id === q.termId);
    if (t && t.category !== q.category)
      issues.push({ id: q.id, field: "category", message: "問題と用語の分野が一致しません", severity: "warning" });
  }
  const promptSeen = new Map<string, string>();
  for (const q of questions) {
    const k = `${q.type}:${q.prompt}`;
    if (promptSeen.has(k)) issues.push({ id: q.id, field: "prompt", message: `問題文が ${promptSeen.get(k)} と重複しています`, severity: "error" });
    promptSeen.set(k, q.id);
  }
  return issues;
}
