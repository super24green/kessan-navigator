import type { NumericQuestion } from "../content/types";
import { formatNumber, seededRandom } from "../text";

/**
 * 数字感覚トレーニングの問題生成器。
 * 割合を金額へ、増減率、ポイント差、税込/税抜、利益率、前年比を無限に出題できる。
 * 各問題に「暗算方法」を付ける。
 */

export type DrillKind =
  | "percentOf"
  | "pointDiff"
  | "changeRate"
  | "margin"
  | "yoy"
  | "taxIncluded"
  | "taxExcluded"
  | "reverse";

export const DRILL_LABEL: Record<DrillKind, string> = {
  percentOf: "割合→金額",
  pointDiff: "ポイント差",
  changeRate: "増減率",
  margin: "利益率",
  yoy: "前年比",
  taxIncluded: "税込計算",
  taxExcluded: "税抜計算",
  reverse: "逆算",
};

const pick = <T,>(r: () => number, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
const man = (n: number) => (n % 10000 === 0 ? `${formatNumber(n / 10000)}万円` : `${formatNumber(n)}円`);
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

type Gen = Omit<NumericQuestion, "id" | "category" | "termId" | "level" | "type" | "version">;

const GENERATORS: Record<DrillKind, (r: () => number) => Gen> = {
  percentOf: (r) => {
    const base = pick(r, [100_000, 500_000, 1_000_000, 3_000_000, 5_000_000, 10_000_000, 25_000_000, 100_000_000]);
    const pct = pick(r, [0.5, 1, 1.5, 1.7, 2, 2.5, 3, 4.5, 7.5, 8, 10, 12.5, 15, 23.2]);
    const ans = (base * pct) / 100;
    return {
      prompt: `${man(base)}の${pct}%はいくら？（円）`,
      answer: ans,
      unit: "円",
      tolerance: 0,
      method: `1%＝${man(base / 100)}。それを${pct}倍 → ${man(base / 100)}×${pct}＝${man(ans)}。「1%を先に出す」のがコツ。`,
      explanation: `${pct}%は「100分の${pct}」。金額×${pct}÷100で求めます。`,
    };
  },
  pointDiff: (r) => {
    const a = pick(r, [0.1, 0.25, 0.5, 1.3, 2.0, 2.5, 3.2, 8.0]);
    const delta = pick(r, [0.15, 0.25, 0.3, 0.4, 0.5, 0.75, 1.2]);
    const b = round(a + delta);
    return {
      prompt: `${a}%から${b}%への上昇幅は何ポイント？`,
      answer: round(delta),
      unit: "ポイント",
      tolerance: 0.001,
      method: `ポイント差は単純な引き算：${b}−${a}＝${round(delta)}ポイント。上昇率（${formatNumber(round((delta / a) * 100, 1))}%）とは別物。`,
      explanation: "パーセント同士の差は「％」ではなく「ポイント（％ポイント）」で表します。",
    };
  },
  changeRate: (r) => {
    const before = pick(r, [80, 100, 120, 150, 200, 250, 400, 500, 800, 1000]);
    const ratio = pick(r, [0.8, 0.9, 1.05, 1.1, 1.2, 1.25, 1.5, 0.75]);
    const after = Math.round(before * ratio);
    const rate = round(((after - before) / before) * 100, 1);
    return {
      prompt: `${before}円の商品が${after}円になった。変化率は何%？（値下がりはマイナス）`,
      answer: rate,
      unit: "%",
      tolerance: 0.05,
      method: `（新−旧）÷旧：(${after}−${before})÷${before}＝${after - before}÷${before}＝${rate}%。分母は「変化前」。`,
      explanation: "変化率の分母は変化前の値です。分母を間違えると、上昇と下落で同じ幅でも率が変わる点に注意。",
    };
  },
  margin: (r) => {
    const sales = pick(r, [5_000_000, 10_000_000, 30_000_000, 50_000_000, 120_000_000]);
    const pct = pick(r, [2, 3, 5, 8, 10, 12, 15, 20, 25]);
    const profit = (sales * pct) / 100;
    return {
      prompt: `売上${man(sales)}、利益${man(profit)}の場合の利益率は何%？`,
      answer: pct,
      unit: "%",
      tolerance: 0.05,
      method: `利益÷売上×100：${man(profit)}÷${man(sales)}。桁をそろえて ${formatNumber(profit / 10000)}÷${formatNumber(sales / 10000)}＝${pct / 100} → ${pct}%。`,
      explanation: "利益率＝利益÷売上高。どの利益（売上総利益・営業利益・経常利益）かで名称が変わります。",
    };
  },
  yoy: (r) => {
    const last = pick(r, [8_000_000, 10_000_000, 20_000_000, 40_000_000, 50_000_000]);
    const pct = pick(r, [90, 95, 102, 105, 108, 110, 115, 120, 80]);
    const cur = (last * pct) / 100;
    return {
      prompt: `前期売上${man(last)}、当期売上${man(cur)}。前年比は何%？`,
      answer: pct,
      unit: "%",
      tolerance: 0.05,
      method: `当期÷前期×100＝${formatNumber(cur / 10000)}÷${formatNumber(last / 10000)}×100＝${pct}%。増減率に直すと${pct - 100 >= 0 ? "+" : ""}${pct - 100}%。`,
      explanation: "前年比（前年同期比）は「前期を100としたときの当期」。前年比105%＝5%増。",
    };
  },
  taxIncluded: (r) => {
    const price = pick(r, [1_000, 2_980, 5_000, 12_000, 33_000, 100_000, 250_000]);
    const rate = pick(r, [8, 10]);
    const ans = Math.floor((price * (100 + rate)) / 100);
    return {
      prompt: `税抜${formatNumber(price)}円の商品（消費税${rate}%${rate === 8 ? "・軽減税率" : ""}）の税込価格は？（1円未満切捨て）`,
      answer: ans,
      unit: "円",
      tolerance: 0,
      method: `税抜×1.${rate === 10 ? "1" : "08"}：${formatNumber(price)}×${(100 + rate) / 100}＝${formatNumber(ans)}円。10%なら「税抜＋その1割」。`,
      explanation: "消費税の端数処理（切捨て・四捨五入・切上げ）は事業者が選べますが、ここでは切捨てで計算します。",
    };
  },
  taxExcluded: (r) => {
    const rate = pick(r, [8, 10]);
    const base = pick(r, [1_000, 5_000, 20_000, 50_000, 300_000]);
    const incl = (base * (100 + rate)) / 100;
    return {
      prompt: `税込${formatNumber(incl)}円（消費税${rate}%）の税抜金額と消費税額のうち、消費税額は？`,
      answer: incl - base,
      unit: "円",
      tolerance: 0,
      method: `税込×${rate}/${100 + rate}：${formatNumber(incl)}×${rate}÷${100 + rate}＝${formatNumber(incl - base)}円。${rate === 10 ? "税込÷11" : "税込×8÷108"}がショートカット。`,
      explanation: "税込金額から消費税を求めるとき、税込×10%としないこと（税抜の10%が消費税）。",
    };
  },
  reverse: (r) => {
    const pct = pick(r, [2, 4, 5, 8, 10, 20, 25]);
    const part = pick(r, [10_000, 40_000, 50_000, 100_000, 200_000, 600_000]);
    const whole = (part * 100) / pct;
    return {
      prompt: `ある金額の${pct}%が${man(part)}だった。元の金額は？（円）`,
      answer: whole,
      unit: "円",
      tolerance: 0,
      method: `部分÷割合：${man(part)}÷${pct / 100}＝${man(whole)}。${pct}%＝1/${100 / pct}なら×${100 / pct}でも同じ。`,
      explanation: "「割合＝部分÷全体」を変形すると「全体＝部分÷割合」。",
    };
  },
};

let counter = 0;

export function generateDrill(kind: DrillKind | "mix", seed?: string): NumericQuestion {
  const r = seededRandom(seed ?? `${Date.now()}-${counter++}`);
  const k: DrillKind = kind === "mix" ? pick(r, Object.keys(GENERATORS) as DrillKind[]) : kind;
  const g = GENERATORS[k](r);
  return {
    ...g,
    id: `drill-${k}-${seed ?? counter}`,
    category: "analysis",
    termId: "an-percent",
    level: 1,
    type: "numeric",
    version: 1,
  };
}
