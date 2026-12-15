import { describe, expect, it } from "vitest";
import { SEED_TERMS, SEED_QUESTIONS } from "@/lib/content";
import { extractJson, generatePrompt, handoffUrl, MAX_URL_PROMPT, newsPrompt, tutorPrompt, evaluatePrompt } from "@/lib/ai/handoff";
import { GeneratedBatchSchema } from "@/lib/ai/schemas";
import { convertGenerated } from "@/lib/ai/convert";
import type { SimulationQuestion } from "@/lib/content/types";

describe("AIアプリ連携（追加料金なし）", () => {
  it("短い質問文は URL に入れ、長い質問文は URL に入れない", () => {
    expect(handoffUrl("claude", "こんにちは")).toBe("https://claude.ai/new?q=" + encodeURIComponent("こんにちは"));
    expect(handoffUrl("chatgpt", "a b")).toBe("https://chatgpt.com/?q=a%20b");
    expect(handoffUrl("claude", "x".repeat(MAX_URL_PROMPT + 1))).toBe("https://claude.ai/new");
  });

  it("各画面の質問文に必要な情報が入る", () => {
    const t = SEED_TERMS[0];
    const p = tutorPrompt({ term: t, mode: "simpler" });
    expect(p).toContain(t.term);
    expect(tutorPrompt({ term: t, mode: "free", question: "具体例は？" })).toContain("具体例は？");
    const sim = SEED_QUESTIONS.find((q): q is SimulationQuestion => q.type === "simulation")!;
    const ev = evaluatePrompt(sim, "私の説明です");
    expect(ev).toContain("私の説明です");
    expect(ev).toContain(sim.prompt);
    expect(newsPrompt({ title: "見出し", source: "財務省", url: "https://www.mof.go.jp/x", publishedAt: "2026-12-01" })).toContain("https://www.mof.go.jp/x");
    const g = generatePrompt({ category: "corporate", topic: "役員給与", count: 5, existing: ["減価償却"] });
    expect(g).toContain("役員給与");
    expect(g).toContain('"items"');
  });

  it("貼り付けた回答から JSON を取り出し、教材形式に変換できる", () => {
    const item = {
      term: "テスト用語X",
      reading: "てすとようごえっくす",
      summary: "テスト用の定義です。",
      detail: "詳しい解説です。".repeat(5),
      purpose: "目的です。",
      example: "例：売上100万円の場合。",
      usage: "決算時に使います。",
      pitfalls: "間違えやすい点です。",
      related: [SEED_TERMS[0].term],
      sources: [{ title: "国税庁", url: "https://www.nta.go.jp/", publisher: "国税庁" }],
      fiscalYear: null,
      level: 1,
      uncertain: [],
      question: { type: "truefalse", prompt: "テスト用語Xは定義どおりである。", explanation: "そのとおりです。", answerText: "", answerBool: true, choices: [] },
    };
    const pasted = "はい、作成しました。\n```json\n" + JSON.stringify({ items: [item] }) + "\n```\nご確認ください。";
    const parsed = GeneratedBatchSchema.safeParse(extractJson(pasted));
    expect(parsed.success).toBe(true);
    const r = convertGenerated(parsed.data!.items, { category: "corporate", idPrefix: "ai-test", termNameToId: new Map(SEED_TERMS.map((t) => [t.term, t.id])), today: "2026-12-15", existing: new Set(SEED_TERMS.map((t) => t.term)) });
    expect(r.terms).toHaveLength(1);
    expect(r.terms[0].status).toBe("pending_review");
  });

  it("JSON がない回答はわかりやすいエラーにする", () => {
    expect(() => extractJson("すみません、作成できません")).toThrow(/JSON が見つかりません/);
    expect(() => extractJson("{ items: [ }")).toThrow(/形式が正しくありません/);
  });
});
