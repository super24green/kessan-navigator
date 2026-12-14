/**
 * 個人情報を含まないログ。メール・学習内容・質問文などは記録せず、イベント名・エラー種別・所要時間のみ。
 * ユーザーIDは短いハッシュに置き換える。Vercel のログ（エラー監視）で集計できるよう JSON 1行で出力。
 */
export function hashId(id: string | null | undefined): string | null {
  if (!id) return null;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

type Meta = Record<string, string | number | boolean | null | undefined>;

export function logEvent(event: string, meta: Meta = {}) {
  console.info(JSON.stringify({ level: "info", event, ...meta, at: new Date().toISOString() }));
}

export function logError(event: string, err: unknown, meta: Meta = {}) {
  const e = err as { name?: string; status?: number; message?: string };
  console.error(
    JSON.stringify({
      level: "error",
      event,
      errorName: e?.name ?? typeof err,
      status: e?.status ?? null,
      // メッセージは外部サービスのエラー文のみ（利用者の入力は含めない）。長さも制限
      message: typeof e?.message === "string" ? e.message.slice(0, 200) : null,
      ...meta,
      at: new Date().toISOString(),
    }),
  );
}
