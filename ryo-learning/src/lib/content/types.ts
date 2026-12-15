/**
 * 教材データの型定義。
 * 初期教材（同梱）・利用者が追加/編集した教材・AI生成教材のすべてがこの形をとる。
 */

export const CATEGORY_IDS = [
  "nencho",
  "payroll",
  "bookkeeping",
  "monthly",
  "closing",
  "corporate",
  "consumption",
  "analysis",
  "economy",
  "lifeins",
  "taxplan",
  "boki3",
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export interface Category {
  id: CategoryId;
  name: string;
  short: string;
  description: string;
  /** 初期収録目標数 */
  target: number;
  order: number;
  /** UI のアイコン用（絵文字ではなく1文字のラベル） */
  glyph: string;
  /** 資格試験対策の分野（「今日の学習」とは別枠で、模擬テストを用意する） */
  exam?: {
    name: string;
    passRate: number;
    note: string;
    /** 模擬テストに出す形式（省略時は ○× と択一） */
    types?: QuestionType[];
  };
}

/** 1=初級 2=中級 3=実務応用 */
export type Level = 1 | 2 | 3;
export const LEVEL_LABEL: Record<Level, string> = { 1: "初級", 2: "中級", 3: "実務応用" };

/**
 * 教材の確認状態
 * - verified: 人が根拠資料と照合して確認済み
 * - unverified: 根拠資料の候補はあるが、人による照合が未了（初期教材は AI 作成のためこの状態から始まる）
 * - pending_review: AI 生成・ニュース由来などで承認待ち。学習には出題しない
 * - needs_update: 法改正などで内容が古い可能性がある
 * - rejected: 却下（履歴として保持）
 */
export type ReviewStatus = "verified" | "unverified" | "pending_review" | "needs_update" | "rejected";

export const STATUS_LABEL: Record<ReviewStatus, string> = {
  verified: "確認済み",
  unverified: "未確認",
  pending_review: "承認待ち",
  needs_update: "要更新",
  rejected: "却下",
};

export interface LegalSource {
  title: string;
  url: string;
  /** 発行元（国税庁・財務省など） */
  publisher: string;
}

export interface Term {
  id: string;
  category: CategoryId;
  term: string;
  /** ひらがな読み */
  reading: string;
  /** 簡潔な定義（1〜2文） */
  summary: string;
  /** 詳細解説 */
  detail: string;
  /** 制度の目的 */
  purpose: string;
  /** 具体的な金額例 */
  example: string;
  /** 実務での使用場面 */
  usage: string;
  /** 関連用語の id */
  related: string[];
  /** 間違えやすいポイント */
  pitfalls: string;
  /** 根拠資料（参照URLを含む） */
  sources: LegalSource[];
  /**
   * 適用年度。制度が年度で変わるものは "2026" のように西暦の年分/年度、
   * 年度に依存しない一般知識は null。
   */
  fiscalYear: number | null;
  /** 適用年度の種類: 年分（暦年・所得税）/ 事業年度・年度 */
  fiscalYearKind?: "calendar" | "fiscal";
  /** この内容が有効な期間の終わり（例: 経過措置の期限）。過ぎたら期限切れとして検出する */
  validUntil?: string | null;
  /** 旧制度の説明（年度比較用） */
  previous?: { fiscalYear: number; summary: string } | null;
  /** 最終確認日 (YYYY-MM-DD) */
  lastVerified: string;
  level: Level;
  status: ReviewStatus;
  /** 利用者が追加した教材なら true */
  custom?: boolean;
  /** 版番号（編集のたびに +1） */
  version?: number;
  updatedAt?: string;
}

export type QuestionType =
  | "flashcard"
  | "choice"
  | "truefalse"
  | "cloze"
  | "journal"
  | "numeric"
  | "simulation";

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  flashcard: "暗記カード",
  choice: "四択",
  truefalse: "○×",
  cloze: "穴埋め",
  journal: "仕訳",
  numeric: "数字感覚",
  simulation: "実務シミュレーション",
};

export interface Choice {
  text: string;
  correct: boolean;
  /** なぜ正解/不正解なのか */
  reason: string;
}

export type TaxCategory =
  | "課税10%"
  | "課税8%(軽減)"
  | "非課税"
  | "不課税"
  | "免税"
  | "対象外";

export const TAX_CATEGORIES: TaxCategory[] = ["課税10%", "課税8%(軽減)", "非課税", "不課税", "免税", "対象外"];

export interface JournalLine {
  side: "debit" | "credit";
  account: string;
  amount: number;
  tax: TaxCategory;
}

export interface BaseQuestion {
  id: string;
  category: CategoryId;
  /** 主に関連する用語 id */
  termId: string;
  level: Level;
  type: QuestionType;
  prompt: string;
  /** 解説（正解の理由・考え方） */
  explanation: string;
  /** 用語と同じ確認状態を継承しない独自の状態を持たせる場合 */
  status?: ReviewStatus;
  fiscalYear?: number | null;
  custom?: boolean;
  version?: number;
  updatedAt?: string;
}

export interface FlashcardQuestion extends BaseQuestion {
  type: "flashcard";
  answer: string;
}
export interface ChoiceQuestion extends BaseQuestion {
  type: "choice";
  choices: Choice[];
}
export interface TrueFalseQuestion extends BaseQuestion {
  type: "truefalse";
  answer: boolean;
}
export interface ClozeQuestion extends BaseQuestion {
  type: "cloze";
  /** prompt 中の「＿＿」に入る語。複数の表記ゆれを許容 */
  accepted: string[];
}
export interface JournalQuestion extends BaseQuestion {
  type: "journal";
  /** 取引の背景 */
  background: string;
  /** 前提条件（税込/税抜経理など、複数の処理がありうる場合に明示） */
  assumptions: string[];
  lines: JournalLine[];
  /** 選択肢として表示する勘定科目 */
  accountOptions: string[];
  /** 他に妥当な処理がある場合の説明 */
  alternatives?: string;
  /** 消費税区分を問わない（簿記検定形式など）。入力欄を出さず、採点でも比べない */
  noTax?: boolean;
}
export interface NumericQuestion extends BaseQuestion {
  type: "numeric";
  answer: number;
  unit: "円" | "%" | "ポイント" | "倍" | "万円" | "日" | "年" | "か月" | "回";
  /** 許容誤差（絶対値） */
  tolerance: number;
  /** 暗算方法・考え方 */
  method: string;
}
export interface SimulationQuestion extends BaseQuestion {
  type: "simulation";
  /** 顧問先の状況設定 */
  scenario: string;
  /** 模範解答で触れるべきポイント（AI評価なしでも自己採点できる） */
  keyPoints: string[];
  modelAnswer: string;
}

export type Question =
  | FlashcardQuestion
  | ChoiceQuestion
  | TrueFalseQuestion
  | ClozeQuestion
  | JournalQuestion
  | NumericQuestion
  | SimulationQuestion;

/** 理解度（暗記カードの4段階）= FSRS の Again/Hard/Good/Easy に対応 */
export type Grade = 1 | 2 | 3 | 4;
export const GRADE_LABEL: Record<Grade, string> = {
  1: "忘れた",
  2: "難しい",
  3: "覚えている",
  4: "完全に理解した",
};
