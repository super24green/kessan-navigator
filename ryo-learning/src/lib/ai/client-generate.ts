"use client";
import type { CategoryId } from "../content/types";
import { addReview } from "../db/local";
import type { ContentReview } from "../db/schema";
import { uuid } from "../id";
import { aiErrorMessage } from "./shared";
import { aiHeaders } from "./access-client";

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
