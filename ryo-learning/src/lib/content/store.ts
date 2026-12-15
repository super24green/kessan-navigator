import type { Question, Term } from "./types";
import { mergeContent } from "./lifecycle";
import { TermIndex } from "../search";
import { getCustomQuestions, getCustomTerms } from "../db/local";

export interface ContentBundle {
  terms: Term[];
  questions: Question[];
  termMap: Map<string, Term>;
  questionMap: Map<string, Question>;
  index: TermIndex;
  /** 利用者が追加・編集した教材のID */
  customIds: Set<string>;
}

/** 同梱教材（遅延読み込み）＋端末に保存した追加・編集教材をマージする */
export async function loadContent(): Promise<ContentBundle> {
  const [seed, customTerms, customQuestions] = await Promise.all([import("./index"), getCustomTerms(), getCustomQuestions()]);
  const terms = mergeContent(seed.SEED_TERMS, customTerms);
  const questions = mergeContent(seed.SEED_QUESTIONS, customQuestions);
  return {
    terms,
    questions,
    termMap: new Map(terms.map((t) => [t.id, t])),
    questionMap: new Map(questions.map((q) => [q.id, q])),
    index: new TermIndex(terms),
    customIds: new Set([...customTerms, ...customQuestions].map((x) => x.id)),
  };
}
