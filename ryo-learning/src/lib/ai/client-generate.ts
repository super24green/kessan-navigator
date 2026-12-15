"use client";
import type { CategoryId } from "../content/types";
import { addReview } from "../db/local";
import type { ContentReview } from "../db/schema";
import { uuid } from "../id";
import { aiErrorMessage } from "./shared";
import { aiHeaders } from "./access-client";
import { GeneratedBatchSchema } from "./schemas";
import { convertGenerated } from "./convert";
import { extractJson } from "./handoff";

/** AI教材生成を呼び出し、結果を「確認待ち」として承認キューに登録する（教材には直接反映しない） */
export async function generateToReview(input: { category: CategoryId; topic: string; level?: 1 | 2 | 3; count?: number; existingTerms: string[]; kind?: ContentReview["kind"]; sourceUrl?: string }) {
  const res = await fetch("/api/ai/generate", {
    method: "POST",
    headers: aiHeaders(),
    body: JSON.stringify({ category: input.category, topic: input.topic, level: input.level, count: input.count ?? 10, existingTerms: input.existingTerms.slice(0, 400) }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(aiErrorMessage(j.error, j.message));
  if (!j.terms?.length) throw new Error("生成できた教材がありませんでした。" + (j.notes?.slice(1, 3).join(" ") ?? ""));
  const id = uuid();
  await addReview({
    id,
    kind: input.kind ?? "ai_generated",
    title: `AI生成：${input.topic}（${j.terms.length}件）`,
    status: "pending",
    terms: j.terms,
    questions: j.questions,
    notes: j.notes ?? [],
    sourceUrl: input.sourceUrl,
    createdAt: new Date().toISOString(),
  });
  return { id, count: j.terms.length as number };
}

/**
 * Claude・ChatGPT アプリで作った教材 JSON（貼り付け）を検証し、「確認待ち」に登録する。
 * 有料 API を使わない連携モード用。内容は API 生成時と同じ変換・検証（公的機関以外の URL 除外、機密情報の除外）を通す。
 */
export async function importGeneratedToReview(text: string, input: { category: CategoryId; topic: string; terms: { id: string; term: string }[]; count?: number }) {
  const parsed = GeneratedBatchSchema.safeParse(extractJson(text));
  if (!parsed.success) throw new Error("JSON の項目が足りないか、形式が違います。質問文をもう一度送り、「JSONだけを出力して」と頼み直してください。");
  const result = convertGenerated(parsed.data.items.slice(0, input.count ?? 20), {
    category: input.category,
    idPrefix: `ai-${uuid().slice(0, 8)}`,
    termNameToId: new Map(input.terms.map((t) => [t.term, t.id])),
    today: new Date().toISOString().slice(0, 10),
    existing: new Set(input.terms.map((t) => t.term)),
  });
  if (!result.terms.length) throw new Error("登録できる教材がありませんでした。" + result.notes.slice(0, 2).join(" "));
  const id = uuid();
  await addReview({
    id,
    kind: "ai_generated",
    title: `AIアプリで作成：${input.topic}（${result.terms.length}件）`,
    status: "pending",
    terms: result.terms,
    questions: result.questions,
    notes: result.notes,
    createdAt: new Date().toISOString(),
  });
  return { id, count: result.terms.length, notes: result.notes };
}
