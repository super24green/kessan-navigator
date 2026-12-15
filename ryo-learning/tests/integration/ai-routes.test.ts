import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/server", async (orig) => {
  const mod = await orig<typeof import("@/lib/ai/server")>();
  return { ...mod, generateStructured: vi.fn() };
});

import { generateStructured, AiError } from "@/lib/ai/server";
import { POST as evaluate } from "@/app/api/ai/evaluate/route";
import { GET as status } from "@/app/api/ai/status/route";
import { resetMemoryRateLimit } from "@/lib/security/rate-limit";
import { SEED_QUESTIONS } from "@/lib/content";

const sim = SEED_QUESTIONS.find((q) => q.type === "simulation")!;
const call = (body: unknown, headers: Record<string, string> = {}) =>
  evaluate(
    new Request("https://app.example.com/api/ai/evaluate", {
      method: "POST",
      headers: { host: "app.example.com", origin: "https://app.example.com", "sec-fetch-site": "same-origin", "content-type": "application/json", "x-ryo-access-code": "open-sesame-123", ...headers },
      body: JSON.stringify(body),
    }),
  );
const good = { questionId: sim.id, answer: "源泉徴収票の金額と年末調整の結果を照合し、差額の理由をお客様に説明します。" };
const evaluation = {
  scores: { accuracy: 4, clarity: 7, coverage: 3, terminology: 0, practicality: 4 },
  good: ["要点を押さえている"], missing: [], errors: [], improved: "改善例",
};

describe("AI API のエラー処理", () => {
  beforeEach(() => {
    resetMemoryRateLimit();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("AI_ACCESS_CODE", "open-sesame-123");
    vi.mocked(generateStructured).mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("APIキー未設定なら 503 not_configured（外部APIを呼ばない）", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const r = await call(good);
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("not_configured");
    expect(generateStructured).not.toHaveBeenCalled();
    expect((await status().json()).configured).toBe(false);
  });

  it("ログインなしの公開環境では、アクセスコードがないと有料APIを呼ばない", async () => {
    vi.stubEnv("AI_ACCESS_CODE", "");
    const r1 = await call(good);
    expect(r1.status).toBe(503);
    expect((await r1.json()).error).toBe("access_code_not_set");
    expect((await status().json())).toMatchObject({ configured: false, keySet: true, needsCode: true, codeSet: false });
    vi.stubEnv("AI_ACCESS_CODE", "open-sesame-123");
    const r2 = await call(good, { "x-ryo-access-code": "wrong-code-000" });
    expect(r2.status).toBe(401);
    expect((await r2.json()).error).toBe("access_code");
    const r3 = await call(good, { "x-ryo-access-code": "" });
    expect(r3.status).toBe(401);
    expect(generateStructured).not.toHaveBeenCalled();
    expect((await status().json()).configured).toBe(true);
  });

  it("別オリジンからは 403", async () => {
    const r = await call(good, { origin: "https://evil.example.net", "sec-fetch-site": "cross-site" });
    expect(r.status).toBe(403);
  });

  it("入力不正・機密情報は 400", async () => {
    expect((await call({ questionId: sim.id, answer: "短い" })).status).toBe(400);
    const r = await call({ questionId: sim.id, answer: "顧客の個人番号 1234 5678 9012 を確認しました。" });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("sensitive");
  });

  it("正常時は点数を1〜5に丸めて返す", async () => {
    vi.mocked(generateStructured).mockResolvedValue(evaluation);
    const r = await call(good);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.scores).toEqual({ accuracy: 4, clarity: 5, coverage: 3, terminology: 1, practicality: 4 });
  });

  it("上流のレート制限・障害・拒否をそれぞれのコードで返す", async () => {
    vi.mocked(generateStructured).mockRejectedValueOnce(new AiError("rate_limited"));
    expect((await call(good)).status).toBe(429);
    vi.mocked(generateStructured).mockRejectedValueOnce(new AiError("upstream"));
    expect((await call(good)).status).toBe(502);
    vi.mocked(generateStructured).mockRejectedValueOnce(new AiError("refused"));
    const r = await call(good);
    expect(r.status).toBe(502);
    expect((await r.json()).error).toBe("refused");
    vi.mocked(generateStructured).mockRejectedValueOnce(new Error("boom"));
    expect((await call(good)).status).toBe(502);
  });

  it("利用回数の上限を超えると 429", async () => {
    vi.stubEnv("AI_RATE_LIMIT_PER_HOUR", "2");
    vi.mocked(generateStructured).mockResolvedValue(evaluation);
    expect((await call(good)).status).toBe(200);
    expect((await call(good)).status).toBe(200);
    expect((await call(good)).status).toBe(429);
  });
});
