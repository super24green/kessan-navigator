import { z } from "zod";
import { SEED_TERM_MAP } from "@/lib/content";
import { CATEGORY_IDS, type Term } from "@/lib/content/types";
import { TUTOR_MODES } from "@/lib/ai/shared";
import { aiGuard } from "@/lib/ai/guard";
import { BASE_SYSTEM, quote, streamText } from "@/lib/ai/server";
import { containsSensitiveData } from "@/lib/security/sensitive";
import { jsonError, readJson } from "@/lib/security/request";
import { hashId, logEvent } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const str = (max: number) => z.string().max(max);
const TermInput = z.object({
  id: str(100), term: str(200), reading: str(200), summary: str(2000), detail: str(8000), purpose: str(2000), example: str(2000),
  usage: str(2000), pitfalls: str(2000), category: z.enum(CATEGORY_IDS), fiscalYear: z.number().nullable(),
  sources: z.array(z.object({ title: str(300), url: str(500), publisher: str(100) })).max(10),
}).passthrough();

const Body = z.object({
  termId: str(100),
  term: TermInput.optional(),
  mode: z.enum(Object.keys(TUTOR_MODES) as [keyof typeof TUTOR_MODES, ...(keyof typeof TUTOR_MODES)[]]),
  question: str(500).default(""),
  compareTermId: str(100).optional(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: str(6000) })).max(6).default([]),
  learner: z.object({ answers: z.number().int().min(0).max(1e6), wrong: z.number().int().min(0).max(1e6), recentMistakes: z.array(str(500)).max(3) }).default({ answers: 0, wrong: 0, recentMistakes: [] }),
});

const MODE_INSTRUCTION: Record<keyof typeof TUTOR_MODES, string> = {
  simpler: "専門用語をできるだけ使わず、中学生にもわかる言葉と身近なたとえで説明してください。",
  numbers: "具体的な金額を置いた計算例を2つ示し、計算の手順を1行ずつ説明してください。",
  journal: "この用語に関係する典型的な取引を1〜2つ挙げ、仕訳（借方・貸方・金額・消費税区分）と前提条件を示して説明してください。",
  difference: "比較対象の用語との違いを、目的・対象・計算・実務の場面の観点で表形式に近い箇条書きで整理してください。",
  client: "税理士事務所の職員が顧問先の社長に口頭で説明する想定で、専門用語を避けた丁寧な説明文（200〜400字）を作り、最後に伝え方の注意点を添えてください。",
  free: "利用者の質問に答えてください。",
};

function describe(t: Pick<Term, "term" | "reading" | "summary" | "detail" | "purpose" | "example" | "usage" | "pitfalls" | "fiscalYear" | "sources">) {
  return [
    `用語：${t.term}（${t.reading}）`, `定義：${t.summary}`, `解説：${t.detail}`, `目的：${t.purpose}`, `例：${t.example}`, `実務：${t.usage}`,
    `注意点：${t.pitfalls}`, `適用年度：${t.fiscalYear ?? "年度共通"}`, `根拠資料：${t.sources.map((s) => `${s.title} ${s.url}`).join(" / ") || "なし"}`,
  ].join("\n");
}

export async function POST(req: Request) {
  const guard = await aiGuard(req);
  if (!guard.ok) return guard.res;
  let body: z.infer<typeof Body>;
  try {
    const parsed = Body.safeParse(await readJson(req));
    if (!parsed.success) return jsonError(400, "invalid");
    body = parsed.data;
  } catch {
    return jsonError(400, "invalid");
  }
  const term = (SEED_TERM_MAP.get(body.termId) ?? body.term) as Term | undefined;
  if (!term) return jsonError(404, "invalid", "用語が見つかりません");
  const userText = [body.question, ...body.history.map((h) => h.content), ...body.learner.recentMistakes].join("\n");
  if (containsSensitiveData(userText)) return jsonError(400, "sensitive");
  const compare = body.compareTermId ? SEED_TERM_MAP.get(body.compareTermId) : undefined;

  const context = [
    quote("material", describe(term)),
    compare ? quote("material", "比較対象\n" + describe(compare)) : "",
    quote("learner", `この用語の問題への回答数：${body.learner.answers}、誤答数：${body.learner.wrong}\n最近間違えた問題：\n${body.learner.recentMistakes.join("\n") || "なし"}`),
  ].join("\n");
  const instruction = `${MODE_INSTRUCTION[body.mode]}${body.mode === "free" ? `\n質問：${body.question}` : ""}
教材に書かれていない内容を補う場合は、それが一般的な知識であることを示し、年度や個別事情で変わる点は「要確認」としてください。学習者の誤答傾向があれば、それを踏まえて説明してください。回答はMarkdown記法を使わず、読みやすい段落と「・」の箇条書きで書いてください。`;

  logEvent("ai.tutor", { user: hashId(guard.userId ?? guard.key), mode: body.mode });
  const messages = [
    ...body.history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user" as const, content: `${context}\n\n${instruction}` },
  ];
  // 会話は user から始め、user/assistant を交互にする
  while (messages.length && messages[0].role !== "user") messages.shift();
  return new Response(streamText({ system: BASE_SYSTEM, messages }), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
