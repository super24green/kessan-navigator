/**
 * 教材・AI入力に実際の機密情報（マイナンバー・法人番号ではない12桁番号・口座番号など）が
 * 含まれていないかを簡易検出する。学習アプリに顧問先の実データを登録させないための安全装置。
 * 完全な検出は不可能なため、UI でも「実在の顧問先名・個人情報を入力しない」旨を表示する。
 */

const PATTERNS: { label: string; re: RegExp }[] = [
  // 12桁の連続数字（ハイフン・スペース区切りも）＝マイナンバーの可能性
  { label: "マイナンバーと思われる12桁の番号", re: /(?<![\d,，.])\d{4}[-\s]?\d{4}[-\s]?\d{4}(?![\d,，.])/ },
  { label: "マイナンバー・個人番号の記載", re: /(マイナンバー|個人番号)\s*[:：]\s*\d/ },
  { label: "口座番号の記載", re: /口座番号\s*[:：]?\s*\d{6,8}/ },
  { label: "電話番号", re: /0\d{1,4}-\d{1,4}-\d{3,4}/ },
  { label: "メールアドレス", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
  { label: "クレジットカード番号と思われる番号", re: /(?<!\d)(?:\d{4}[-\s]){3}\d{4}(?!\d)/ },
];

/** 検出したら理由（ラベル）を返す。問題なければ null */
export function containsSensitiveData(text: string): string | null {
  if (!text) return null;
  const normalized = text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  for (const p of PATTERNS) if (p.re.test(normalized)) return p.label;
  return null;
}

export const SENSITIVE_NOTICE =
  "顧問先名・個人名・マイナンバー・給与明細・申告書などの実際の情報は入力しないでください。架空の例に置き換えて学習しましょう。";
