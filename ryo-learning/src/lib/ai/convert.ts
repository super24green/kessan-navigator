import type { CategoryId, Question, Term } from "../content/types";
import { validateQuestion, validateTerm } from "../content/validate";
import { containsSensitiveData } from "../security/sensitive";
import type { GeneratedItem } from "./schemas";

/** 根拠資料として受け付ける公的機関のドメイン */
const OFFICIAL_HOSTS = ["nta.go.jp", "mof.go.jp", "mhlw.go.jp", "nenkin.go.jp", "kyoukaikenpo.or.jp", "boj.or.jp", "cao.go.jp", "stat.go.jp", "fsa.go.jp", "e-gov.go.jp", "elaws.e-gov.go.jp", "chusho.meti.go.jp", "meti.go.jp", "cfa.go.jp", "soumu.go.jp", "asb-j.jp", "asb.or.jp", "eltax.lta.go.jp"];
export const isOfficialUrl = (u: string) => {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && OFFICIAL_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith("." + h));
  } catch {
    return false;
  }
};

export interface ConvertedBatch {
  terms: Term[];
  questions: Question[];
  notes: string[];
}

/**
 * AI 出力を教材形式に変換する。必ず「確認待ち（pending_review）」とし、
 * 公的機関以外の URL は除外、根拠資料がないものは注意書きを付ける。
 */
export function convertGenerated(items: GeneratedItem[], opts: { category: CategoryId; idPrefix: string; termNameToId: Map<string, string>; today: string; existing: Set<string> }): ConvertedBatch {
  const terms: Term[] = [];
  const questions: Question[] = [];
  const notes: string[] = [];
  items.forEach((it, i) => {
    const name = it.term.trim();
    if (!name) return;
    if (opts.existing.has(name)) {
      notes.push(`「${name}」は既存の教材と重複するため除外しました。`);
      return;
    }
    if (containsSensitiveData(JSON.stringify(it))) {
      notes.push(`「${name}」は個人情報らしき内容を含むため除外しました。`);
      return;
    }
    const id = `${opts.idPrefix}-${i + 1}`;
    const sources = it.sources.filter((s) => isOfficialUrl(s.url)).slice(0, 5);
    const dropped = it.sources.length - sources.length;
    const related = [...new Set(it.related.map((r) => opts.termNameToId.get(r.trim())).filter((x): x is string => !!x && x !== id))];
    const term: Term = {
      id, category: opts.category, term: name, reading: it.reading.trim(), summary: it.summary, detail: it.detail, purpose: it.purpose,
      example: it.example, usage: it.usage, related, pitfalls: it.pitfalls, sources, fiscalYear: it.fiscalYear,
      fiscalYearKind: it.fiscalYear ? "calendar" : undefined, lastVerified: opts.today, level: it.level, status: "pending_review", custom: true, version: 1,
    };
    const qid = `${id}-q`;
    const qb = { id: qid, category: opts.category, termId: id, level: it.level, prompt: it.question.prompt, explanation: it.question.explanation, custom: true };
    let q: Question;
    if (it.question.type === "choice") q = { ...qb, type: "choice", choices: it.question.choices.slice(0, 4) };
    else if (it.question.type === "truefalse") q = { ...qb, type: "truefalse", answer: it.question.answerBool };
    else q = { ...qb, type: "flashcard", answer: it.question.answerText };

    const known = new Set([...opts.termNameToId.values(), id]);
    const tIssues = validateTerm(term, known).filter((x) => x.severity === "error" && x.field !== "sources");
    const qIssues = validateQuestion(q, known).filter((x) => x.severity === "error");
    if (tIssues.length) {
      notes.push(`「${name}」は形式エラーのため除外しました（${tIssues[0].message}）。`);
      return;
    }
    terms.push(term);
    if (!qIssues.length) questions.push(q);
    else notes.push(`「${name}」の問題は形式エラーのため除外しました（${qIssues[0].message}）。`);
    if (!sources.length) notes.push(`「${name}」：根拠資料（公的機関のURL）が確認できません。承認前に根拠を確認・追加してください。`);
    if (dropped) notes.push(`「${name}」：公的機関以外のURL ${dropped}件を除外しました。`);
    for (const u of it.uncertain) notes.push(`「${name}」要確認：${u}`);
  });
  notes.unshift("AIが生成した教材です。内容と根拠資料URLの実在をすべて確認してから承認してください。");
  return { terms, questions, notes };
}
