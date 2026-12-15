import type { Category, CategoryId } from "./types";

export const CATEGORIES: Category[] = [
  { id: "nencho", name: "年末調整", short: "年調", glyph: "年", target: 60, order: 1, description: "給与所得者の1年間の所得税を精算する手続と各種控除" },
  { id: "payroll", name: "給与・社会保険", short: "給与", glyph: "給", target: 40, order: 2, description: "給与計算、源泉徴収、健康保険・厚生年金・雇用保険" },
  { id: "bookkeeping", name: "簿記・仕訳", short: "簿記", glyph: "簿", target: 50, order: 3, description: "複式簿記の基本、勘定科目、日常取引の仕訳" },
  { id: "monthly", name: "月次会計", short: "月次", glyph: "月", target: 30, order: 4, description: "月次決算、試算表、証憑整理、資料回収の実務" },
  { id: "closing", name: "決算・決算整理", short: "決算", glyph: "決", target: 50, order: 5, description: "決算整理仕訳、減価償却、引当金、経過勘定" },
  { id: "corporate", name: "法人税", short: "法人", glyph: "法", target: 50, order: 6, description: "法人税の計算構造、損金・益金、別表、申告" },
  { id: "consumption", name: "消費税", short: "消費", glyph: "消", target: 50, order: 7, description: "課税区分、納税義務、インボイス制度、簡易課税" },
  { id: "analysis", name: "財務分析・経営", short: "分析", glyph: "析", target: 40, order: 8, description: "収益性・安全性・効率性の指標、損益分岐点、資金繰り" },
  { id: "economy", name: "経済・金融", short: "経済", glyph: "経", target: 50, order: 9, description: "金利、物価、為替、GDP、金融政策、家計と投資" },
  {
    id: "lifeins",
    name: "生命保険（一般課程試験）",
    short: "生保",
    glyph: "保",
    target: 50,
    order: 10,
    description: "生命保険募集人 一般課程試験の対策：仕組み、商品、契約、募集ルール、税金、社会保障",
    exam: {
      name: "生命保険募集人 一般課程試験",
      passRate: 0.8,
      note: "合格基準・出題形式・試験日は、所属会社と生命保険協会の案内で必ず確認してください。ここでの合格ラインは練習用の目安です。",
    },
  },
];

/** 資格試験対策の分野 */
export const EXAM_CATEGORIES = CATEGORIES.filter((c) => c.exam);

export const CATEGORY_MAP: Record<CategoryId, Category> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>;

export const TOTAL_TARGET = CATEGORIES.reduce((s, c) => s + c.target, 0);
