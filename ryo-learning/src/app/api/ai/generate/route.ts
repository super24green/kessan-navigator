import { NextResponse } from "next/server";
import { SEED_TERMS } from "@/lib/content";
import { CATEGORY_MAP } from "@/lib/content/categories";
import { LEVEL_LABEL } from "@/lib/content/types";
import { aiGuard } from "@/lib/ai/guard";
import { AiError, BASE_SYSTEM, generateStructured, quote } from "@/lib/ai/server";
import { GenerateRequestSchema, GeneratedBatchSchema } from "@/lib/ai/schemas";
import { convertGenerated } from "@/lib/ai/convert";
import { containsSensitiveData } from "@/lib/security/sensitive";
import { jsonError, readJson } from "@/lib/security/request";
import { hashId, logError, logEvent } from "@/lib/log";
import { uuid } from "@/lib/id";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** AI教材生成：10件まで。結果は保存せず返すだけ（クライアントが「確認待ち」として登録する） */
export async function POST(req: Request) {
  const guard = await aiGuard(req, 3);
  if (!guard.ok) return guard.res;
  const parsed = GenerateRequestSchema.safeParse(await readJson(req).catch(() => null));
  if (!parsed.success) return jsonError(400, "invalid");
  const { category, topic, level, count, existingTerms } = parsed.data;
  if (containsSensitiveData(topic)) return jsonError(400, "sensitive");

  const existing = new Set([...SEED_TERMS.map((t) => t.term), ...existingTerms]);
  const catTerms = SEED_TERMS.filter((t) => t.category === category).map((t) => t.term);
  const prompt = `${quote("request", `分野：${CATEGORY_MAP[category].name}\nテーマ：${topic}\n難易度：${level ? LEVEL_LABEL[level] : "初級〜実務応用を混ぜる"}\n件数：${count}`)}
${quote("existing", catTerms.join("、"))}
上記テーマについて、税理士事務所の新人が学ぶべき用語を${count}件、existing にない用語から選び、教材を作成してください。
- 各用語に問題を1問付けます（choice は選択肢4つ・正解1つ・各選択肢に理由。truefalse は answerBool、flashcard は answerText を使用。使わない項目は空文字・false・空配列）。
- 金額例は架空の数字を使い、実在の企業名・個人名は使いません。
- 法令や制度の数値は、確信がある場合のみ記載し、不確かなら uncertain に書きます。
- sources には、確実に存在する公的機関のページ（国税庁・財務省・厚生労働省等）のみを入れ、不確かなら空配列にします。
- related は existing に含まれる用語名から選びます。`;

  try {
    const out = await generateStructured({ system: BASE_SYSTEM, prompt, schema: GeneratedBatchSchema, maxTokens: 32000, effort: "medium" });
    const result = convertGenerated(out.items.slice(0, count), {
      category,
      idPrefix: `ai-${uuid().slice(0, 8)}`,
      termNameToId: new Map(SEED_TERMS.map((t) => [t.term, t.id])),
      today: new Date().toISOString().slice(0, 10),
      existing,
    });
    logEvent("ai.generate", { user: hashId(guard.userId ?? guard.key), category, terms: result.terms.length });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("upstream");
    logError("ai.generate.failed", e, { code: err.code });
    return jsonError(err.code === "not_configured" ? 503 : err.code === "rate_limited" ? 429 : 502, err.code, err.message);
  }
}
