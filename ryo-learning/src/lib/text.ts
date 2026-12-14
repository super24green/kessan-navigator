/** 文字列正規化（検索・穴埋め採点用） */

/** カタカナ→ひらがな */
export function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * 比較用の正規化:
 * - NFKC（全角英数→半角、半角カナ→全角）
 * - カタカナ→ひらがな、英字小文字化
 * - 空白・句読点・括弧・中黒などの除去
 */
export function normalize(s: string): string {
  return toHiragana(s.normalize("NFKC").toLowerCase())
    .replace(/[\s　]/g, "")
    .replace(/[、。，．,.・･「」『』()（）［］\[\]【】〈〉《》"'“”‘’!！?？:：;；~〜ー－‐-]/g, (c) => (c === "ー" ? "ー" : ""));
}

/** 日本語の数値表記を解釈する。"1.7万" "17,000円" "１万７千" "12.5%" → number。解釈できなければ null */
export function parseJapaneseNumber(input: string): number | null {
  let s = input.normalize("NFKC").trim();
  if (!s) return null;
  s = s.replace(/[,，\s]/g, "").replace(/(円|%|％|ポイント|pt|ﾎﾟｲﾝﾄ|倍|日|年|か月|ヶ月|カ月|回|人|件)$/i, "");
  let sign = 1;
  if (/^[-−▲△]/.test(s)) {
    sign = -1;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  if (/^\d+(\.\d+)?$/.test(s)) return sign * Number(s);
  // 億・万・千の組み合わせ
  const m = s.match(/^(?:(\d+(?:\.\d+)?)億)?(?:(\d+(?:\.\d+)?)万)?(?:(\d+(?:\.\d+)?)千)?(\d+(?:\.\d+)?)?$/);
  if (!m || m[0] === "") return null;
  const [, oku, man, sen, rest] = m;
  if (!oku && !man && !sen && !rest) return null;
  const v = (oku ? Number(oku) * 1e8 : 0) + (man ? Number(man) * 1e4 : 0) + (sen ? Number(sen) * 1e3 : 0) + (rest ? Number(rest) : 0);
  return Number.isFinite(v) ? sign * v : null;
}

/** 3桁区切り */
export function yen(n: number): string {
  return `${Math.round(n).toLocaleString("ja-JP")}円`;
}

export function formatNumber(n: number, maxFrac = 2): string {
  return n.toLocaleString("ja-JP", { maximumFractionDigits: maxFrac });
}

/** 文字の2-gram集合（類似度計算用） */
export function bigrams(s: string): Set<string> {
  const n = normalize(s);
  const out = new Set<string>();
  if (n.length === 1) out.add(n);
  for (let i = 0; i < n.length - 1; i++) out.add(n.slice(i, i + 2));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** 決定的な疑似乱数（問題ごとに選択肢の並びを固定するため） */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
