import type { Term } from "../content/types";
/** AIチューターの説明モード（クライアント・サーバー共通） */
export const TUTOR_MODES = {
  simpler: "もっとやさしく",
  numbers: "数字で説明",
  journal: "仕訳で説明",
  difference: "違いを説明",
  client: "顧問先に説明するなら",
  free: "質問する",
} as const;
export type TutorMode = keyof typeof TUTOR_MODES;

export const AI_DISCLAIMER = "AIの説明は参考情報です。実務では必ず根拠資料（法令・通達・国税庁等の公表資料）で確認してください。";

/** API が返すエラー種別 → 画面表示 */
export function aiErrorMessage(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "not_configured":
      return "AI機能は未設定です（サーバーに ANTHROPIC_API_KEY が設定されていません）。教材と根拠資料で学習を続けられます。";
    case "access_code":
      return "AIアクセスコードが違うか、未入力です。「設定」→「AI」で入力してください。";
    case "access_code_not_set":
      return "AI機能を使うには、サーバー（Vercel）に AI_ACCESS_CODE の設定が必要です。";
    case "rate_limited":
      return "AIの利用回数の上限に達しました。しばらく時間をおいてから再度お試しください。";
    case "unauthorized":
      return "ログインが必要です。";
    case "sensitive":
      return "マイナンバー・口座番号・連絡先などの個人情報らしき内容が含まれているため送信しませんでした。架空の例に置き換えてください。";
    case "invalid":
      return "入力内容が正しくありません。";
    case "offline":
      return "オフラインのためAI機能は使えません。接続後にお試しください。";
    case "refused":
      return "この内容にはAIが回答できませんでした。質問の表現を変えてお試しください。";
    case "upstream":
      return "AIサービスが一時的に利用できません。時間をおいて再度お試しください。";
    default:
      return fallback ?? "AIの呼び出しに失敗しました。";
  }
}

/** 説明モードごとの指示（API・外部AIアプリ共通） */
export const MODE_INSTRUCTION: Record<keyof typeof TUTOR_MODES, string> = {
  simpler: "専門用語をできるだけ使わず、中学生にもわかる言葉と身近なたとえで説明してください。",
  numbers: "具体的な金額を置いた計算例を2つ示し、計算の手順を1行ずつ説明してください。",
  journal: "この用語に関係する典型的な取引を1〜2つ挙げ、仕訳（借方・貸方・金額・消費税区分）と前提条件を示して説明してください。",
  difference: "比較対象の用語との違いを、目的・対象・計算・実務の場面の観点で表形式に近い箇条書きで整理してください。",
  client: "税理士事務所の職員が顧問先の社長に口頭で説明する想定で、専門用語を避けた丁寧な説明文（200〜400字）を作り、最後に伝え方の注意点を添えてください。",
  free: "利用者の質問に答えてください。",
};

export function describeTerm(t: Pick<Term, "term" | "reading" | "summary" | "detail" | "purpose" | "example" | "usage" | "pitfalls" | "fiscalYear" | "sources">) {
  return [
    `用語：${t.term}（${t.reading}）`, `定義：${t.summary}`, `解説：${t.detail}`, `目的：${t.purpose}`, `例：${t.example}`, `実務：${t.usage}`,
    `注意点：${t.pitfalls}`, `適用年度：${t.fiscalYear ?? "年度共通"}`, `根拠資料：${t.sources.map((s) => `${s.title} ${s.url}`).join(" / ") || "なし"}`,
  ].join("\n");
}

