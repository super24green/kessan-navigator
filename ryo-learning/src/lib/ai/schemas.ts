import { z } from "zod";
import { CATEGORY_IDS } from "../content/types";

/** AI教材生成の出力形式（構造化出力で検証） */
export const GeneratedItemSchema = z.object({
  term: z.string(),
  reading: z.string().describe("ひらがなの読み"),
  summary: z.string().describe("1〜2文の簡潔な定義"),
  detail: z.string(),
  purpose: z.string(),
  example: z.string().describe("具体的な金額を使った例"),
  usage: z.string(),
  pitfalls: z.string(),
  related: z.array(z.string()).describe("関連する用語名"),
  sources: z.array(z.object({ title: z.string(), url: z.string(), publisher: z.string() })).describe("確実に存在する公的資料のみ。不確かなら空配列"),
  fiscalYear: z.number().int().nullable().describe("税率等が年度で変わる内容なら適用年（暦年）、年度に依存しなければ null"),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  uncertain: z.array(z.string()).describe("確信が持てない点・要確認事項"),
  question: z.object({
    type: z.enum(["choice", "truefalse", "flashcard"]),
    prompt: z.string(),
    explanation: z.string(),
    answerText: z.string().describe("flashcard の答え"),
    answerBool: z.boolean().describe("truefalse の正解"),
    choices: z.array(z.object({ text: z.string(), correct: z.boolean(), reason: z.string() })).describe("choice の場合は4つ、正解は1つ"),
  }),
});
export const GeneratedBatchSchema = z.object({ items: z.array(GeneratedItemSchema) });
export type GeneratedItem = z.infer<typeof GeneratedItemSchema>;

export const GenerateRequestSchema = z.object({
  category: z.enum(CATEGORY_IDS),
  topic: z.string().trim().min(1).max(200),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  count: z.number().int().min(1).max(10).default(10),
  existingTerms: z.array(z.string().max(100)).max(400).default([]),
});

/** 実務シミュレーションのAI評価 */
export const EvaluationSchema = z.object({
  scores: z.object({
    accuracy: z.number().int().describe("正確性 1〜5"),
    clarity: z.number().int().describe("わかりやすさ 1〜5"),
    coverage: z.number().int().describe("抜け漏れのなさ 1〜5"),
    terminology: z.number().int().describe("専門用語の適切さ 1〜5"),
    practicality: z.number().int().describe("実務上の注意点 1〜5"),
  }),
  good: z.array(z.string()),
  missing: z.array(z.string()).describe("触れられていない重要ポイント"),
  errors: z.array(z.string()).describe("誤り・不正確な説明"),
  improved: z.string().describe("改善した説明例"),
});
export type Evaluation = z.infer<typeof EvaluationSchema>;

/** ニュース解説 */
export const NewsExplainerSchema = z.object({
  what: z.string().describe("何が起きたか"),
  why: z.string().describe("なぜ起きたか"),
  winners: z.string().describe("誰が得をするか"),
  payers: z.string().describe("誰が負担するか"),
  dailyLife: z.string().describe("生活への影響"),
  practice: z.string().describe("税務・会計実務との関係"),
  numbers: z.string().describe("％を金額に換算した具体例"),
  terms: z.array(z.string()).describe("関連する用語"),
  facts: z.array(z.string()).describe("発表された事実のみ"),
  forecasts: z.array(z.string()).describe("予測・見通し（事実と区別）"),
});
