import type { ClozeQuestion, JournalLine, JournalQuestion, NumericQuestion, TaxCategory } from "../content/types";
import { normalize, parseJapaneseNumber } from "../text";

/** 穴埋めの採点（表記ゆれ：全角/半角・カナ/かな・空白・記号を吸収） */
export function gradeCloze(q: Pick<ClozeQuestion, "accepted">, input: string): boolean {
  const n = normalize(input);
  if (!n) return false;
  return q.accepted.some((a) => {
    const na = normalize(a);
    if (na === n) return true;
    // 数値の場合は数値として比較（"2,500" と "2500"）
    const x = parseJapaneseNumber(input);
    const y = parseJapaneseNumber(a);
    return x !== null && y !== null && Math.abs(x - y) < 1e-9;
  });
}

export interface NumericResult {
  correct: boolean;
  parsed: number | null;
  /** 正解との差 */
  diff: number | null;
}

/** 数値回答の採点。"1.7万" "17,000円" などの表記も受け付ける */
export function gradeNumeric(q: Pick<NumericQuestion, "answer" | "tolerance">, input: string): NumericResult {
  const parsed = parseJapaneseNumber(input);
  if (parsed === null) return { correct: false, parsed: null, diff: null };
  const diff = parsed - q.answer;
  // 浮動小数点誤差を考慮
  const tol = Math.max(q.tolerance, Math.abs(q.answer) * 1e-9, 1e-9);
  return { correct: Math.abs(diff) <= tol, parsed, diff };
}

export interface JournalLineInput {
  side: "debit" | "credit";
  account: string;
  amount: number | null;
  tax: TaxCategory | "";
}

export type LineVerdict = "ok" | "amount" | "tax" | "missing";

export interface JournalResult {
  correct: boolean;
  /** 0〜1 の部分点 */
  score: number;
  balanced: boolean;
  debitTotal: number;
  creditTotal: number;
  /** 正解の各行の判定 */
  expected: { line: JournalLine; verdict: LineVerdict; given?: JournalLineInput }[];
  /** 正解にない余分な行 */
  extra: JournalLineInput[];
}

const key = (side: string, account: string) => `${side}|${account.trim()}`;

/** 同じ借方/貸方・同じ科目の行を合算する（「現金 500 / 現金 500」と「現金 1,000」を同一視） */
function aggregate<T extends { side: "debit" | "credit"; account: string; amount: number | null; tax: string }>(lines: T[]) {
  const m = new Map<string, { side: "debit" | "credit"; account: string; amount: number; taxes: Set<string>; src: T }>();
  for (const l of lines) {
    if (!l.account.trim()) continue;
    const k = key(l.side, l.account);
    const cur = m.get(k);
    if (cur) {
      cur.amount += l.amount ?? 0;
      cur.taxes.add(l.tax);
    } else m.set(k, { side: l.side, account: l.account.trim(), amount: l.amount ?? 0, taxes: new Set([l.tax]), src: l });
  }
  return m;
}

/**
 * 仕訳の採点：行の順序は問わない。科目・金額・税区分がすべて一致し、余分な行がなければ正解。
 * 部分点は「正しい行数／(正解行数＋余分な行数)」。
 */
export function gradeJournal(q: Pick<JournalQuestion, "lines" | "noTax">, input: JournalLineInput[]): JournalResult {
  const filled = input.filter((l) => l.account.trim());
  const debitTotal = filled.filter((l) => l.side === "debit").reduce((s, l) => s + (l.amount ?? 0), 0);
  const creditTotal = filled.filter((l) => l.side === "credit").reduce((s, l) => s + (l.amount ?? 0), 0);
  const exp = aggregate(q.lines);
  const giv = aggregate(filled);

  const expected: JournalResult["expected"] = [];
  let ok = 0;
  for (const [k, e] of exp) {
    const g = giv.get(k);
    const line: JournalLine = { side: e.side, account: e.account, amount: e.amount, tax: [...e.taxes][0] as TaxCategory };
    if (!g) {
      expected.push({ line, verdict: "missing" });
      continue;
    }
    const givenInput: JournalLineInput = { side: g.side, account: g.account, amount: g.amount, tax: [...g.taxes][0] as TaxCategory };
    if (g.amount !== e.amount) expected.push({ line, verdict: "amount", given: givenInput });
    else if (!q.noTax && [...e.taxes].sort().join() !== [...g.taxes].sort().join()) expected.push({ line, verdict: "tax", given: givenInput });
    else {
      expected.push({ line, verdict: "ok", given: givenInput });
      ok++;
    }
  }
  const extra: JournalLineInput[] = [];
  for (const [k, g] of giv) if (!exp.has(k)) extra.push({ side: g.side, account: g.account, amount: g.amount, tax: [...g.taxes][0] as TaxCategory });

  const denom = exp.size + extra.length;
  const score = denom ? ok / denom : 0;
  return {
    correct: ok === exp.size && extra.length === 0,
    score,
    balanced: debitTotal === creditTotal && debitTotal > 0,
    debitTotal,
    creditTotal,
    expected,
    extra,
  };
}

/** 自動採点の結果を理解度（FSRS grade）へ変換。誤答は「忘れた」、正答は利用者の自己評価（既定は「覚えている」） */
export function autoGrade(correct: boolean, selfRating?: 2 | 3 | 4): 1 | 2 | 3 | 4 {
  return correct ? (selfRating ?? 3) : 1;
}
