import type {
  CategoryId,
  ChoiceQuestion,
  ClozeQuestion,
  FlashcardQuestion,
  JournalLine,
  JournalQuestion,
  Level,
  LegalSource,
  NumericQuestion,
  SimulationQuestion,
  TaxCategory,
  Term,
  TrueFalseQuestion,
} from "./types";

/** 初期教材の作成日（＝最終確認日の初期値）。人による照合後に更新する。 */
export const SEED_DATE = "2026-12-14";

export const src = {
  nta: (title: string, url: string): LegalSource => ({ title, url, publisher: "国税庁" }),
  mof: (title: string, url: string): LegalSource => ({ title, url, publisher: "財務省" }),
  mhlw: (title: string, url: string): LegalSource => ({ title, url, publisher: "厚生労働省" }),
  nenkin: (title: string, url: string): LegalSource => ({ title, url, publisher: "日本年金機構" }),
  kenpo: (title: string, url: string): LegalSource => ({ title, url, publisher: "全国健康保険協会" }),
  boj: (title: string, url: string): LegalSource => ({ title, url, publisher: "日本銀行" }),
  cao: (title: string, url: string): LegalSource => ({ title, url, publisher: "内閣府" }),
  stat: (title: string, url: string): LegalSource => ({ title, url, publisher: "総務省統計局" }),
  fsa: (title: string, url: string): LegalSource => ({ title, url, publisher: "金融庁" }),
  asbj: (title: string, url: string): LegalSource => ({ title, url, publisher: "企業会計基準委員会" }),
  meti: (title: string, url: string): LegalSource => ({ title, url, publisher: "中小企業庁" }),
  cfa: (title: string, url: string): LegalSource => ({ title, url, publisher: "こども家庭庁" }),
};

/** よく使う公的資料 */
export const S = {
  nenchoTop: src.nta("年末調整がよくわかるページ", "https://www.nta.go.jp/users/gensen/nencho/index.htm"),
  taxAnswer: src.nta("タックスアンサー（よくある税の質問）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/index2.htm"),
  kiso: src.nta("No.1199 基礎控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm"),
  kyuyoKojo: src.nta("No.1410 給与所得控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm"),
  fuyo: src.nta("No.1180 扶養控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm"),
  haigusha: src.nta("No.1191 配偶者控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm"),
  haigushaToku: src.nta("No.1195 配偶者特別控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm"),
  seiho: src.nta("No.1140 生命保険料控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1140.htm"),
  jishin: src.nta("No.1145 地震保険料控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1145.htm"),
  shaho: src.nta("No.1130 社会保険料控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm"),
  shokibo: src.nta("No.1135 小規模企業共済等掛金控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1135.htm"),
  shogai: src.nta("No.1160 障害者控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm"),
  kafu: src.nta("No.1170 寡婦控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1170.htm"),
  hitorioya: src.nta("No.1171 ひとり親控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1171.htm"),
  kinro: src.nta("No.1175 勤労学生控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1175.htm"),
  iryo: src.nta("No.1120 医療費を支払ったとき（医療費控除）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1120.htm"),
  kifu: src.nta("No.1150 一定の寄附金を支払ったとき（寄附金控除）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1150.htm"),
  jutaku: src.nta("No.1213 住宅を新築又は新築住宅を取得した場合（住宅借入金等特別控除）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1213.htm"),
  nenchoTaisho: src.nta("No.2665 年末調整の対象となる人", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/gensen/2665.htm"),
  nokiTokurei: src.nta("No.2505 源泉所得税及び復興特別所得税の納付期限と納期の特例", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/gensen/2505.htm"),
  gensenHyo: src.nta("No.7411 給与所得の源泉徴収票", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hotei/7411.htm"),
  hojinRate: src.nta("No.5759 法人税の税率", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5759.htm"),
  kosai: src.nta("No.5265 交際費等の範囲と損金不算入額の計算", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5265.htm"),
  shogakuChusho: src.nta("No.5408 中小企業者等の少額減価償却資産の取得価額の損金算入の特例", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5408.htm"),
  shogaku: src.nta("No.5403 少額の減価償却資産になるかどうかの判定", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5403.htm"),
  kesson: src.nta("No.5762 青色申告書を提出した事業年度の欠損金の繰越控除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5762.htm"),
  yakuin: src.nta("No.5211 役員に対する給与（平成29年4月1日以後支給決議分）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5211.htm"),
  kifuHojin: src.nta("No.5281 寄附金の範囲", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5281.htm"),
  hojinTop: src.nta("法人税（国税庁）", "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/hojin.htm"),
  shohiKihon: src.nta("No.6101 消費税のしくみ", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6101.htm"),
  shohiTaisho: src.nta("No.6105 課税の対象", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6105.htm"),
  hikazei: src.nta("No.6201 非課税となる取引", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6201.htm"),
  zeiritsu: src.nta("No.6303 消費税及び地方消費税の税率", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6303.htm"),
  menzei: src.nta("No.6501 納税義務の免除", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6501.htm"),
  kani: src.nta("No.6505 簡易課税制度", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6505.htm"),
  invoice: src.nta("インボイス制度について", "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice.htm"),
  shohiTop: src.nta("消費税（国税庁）", "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi.htm"),
  inshi: src.nta("No.7140 印紙税額の一覧表", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/inshi/7140.htm"),
  denchoho: src.nta("電子帳簿保存法関係", "https://www.nta.go.jp/law/joho-zeikaishaku/sonota/jirei/index.htm"),
  taikou2026: src.mof("令和8年度税制改正の大綱", "https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/index.html"),
  mofTax: src.mof("税制について（財務省）", "https://www.mof.go.jp/tax_policy/index.html"),
  nenkinKounen: src.nenkin("厚生年金保険（日本年金機構）", "https://www.nenkin.go.jp/service/kounen/index.html"),
  santei: src.nenkin("定時決定（算定基礎届）", "https://www.nenkin.go.jp/service/kounen/hokenryo/hoshu/20121017.html"),
  kenpo: src.kenpo("全国健康保険協会（協会けんぽ）保険料率", "https://www.kyoukaikenpo.or.jp/"),
  koyoRate: src.mhlw("雇用保険料率について", "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html"),
  mhlwRodo: src.mhlw("労働基準に関する法制度", "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/index.html"),
  kodomo: src.cfa("子ども・子育て支援金制度について", "https://www.cfa.go.jp/policies/kodomokosodateshienkin/"),
  boj: src.boj("日本銀行 金融政策", "https://www.boj.or.jp/mopo/index.htm"),
  gdp: src.cao("国民経済計算（GDP統計）", "https://www.esri.cao.go.jp/jp/sna/menu.html"),
  cpi: src.stat("消費者物価指数（CPI）", "https://www.stat.go.jp/data/cpi/"),
  payoff: src.fsa("預金保険制度（金融庁）", "https://www.fsa.go.jp/policy/payoff/index.html"),
  nisa: src.fsa("NISA特設ウェブサイト", "https://www.fsa.go.jp/policy/nisa2/"),
  asbj: src.asbj("企業会計基準委員会", "https://www.asb-j.jp/"),
  chushoKaikei: src.meti("中小企業の会計に関する基本要領・指針", "https://www.chusho.meti.go.jp/zaimu/kaikei/"),
  chushoShogaku: src.meti("少額減価償却資産の特例", "https://www.chusho.meti.go.jp/zaimu/zeisei/tokurei/syougaku_shisan.html"),
};

type TermInput = Omit<Term, "category" | "lastVerified" | "status"> &
  Partial<Pick<Term, "lastVerified" | "status">>;

export function makeCategory(category: CategoryId) {
  const term = (t: TermInput): Term => ({
    lastVerified: SEED_DATE,
    status: "unverified",
    version: 1,
    ...t,
    category,
  });

  const base = (id: string, termId: string, level: Level, prompt: string, explanation: string) => ({
    id,
    category,
    termId,
    level,
    prompt,
    explanation,
    version: 1,
  });

  /** 暗記カード */
  const fc = (id: string, termId: string, level: Level, prompt: string, answer: string, explanation: string): FlashcardQuestion => ({
    ...base(id, termId, level, prompt, explanation),
    type: "flashcard",
    answer,
  });

  /**
   * 四択。correct は [正解文, 正解の理由]、wrongs は [誤答文, 誤りの理由] の配列。
   * 表示時に問題IDに基づいて決定的にシャッフルする。
   */
  const mc = (
    id: string,
    termId: string,
    level: Level,
    prompt: string,
    correct: [string, string],
    wrongs: [string, string][],
    explanation: string,
  ): ChoiceQuestion => ({
    ...base(id, termId, level, prompt, explanation),
    type: "choice",
    choices: [
      { text: correct[0], correct: true, reason: correct[1] },
      ...wrongs.map(([text, reason]) => ({ text, correct: false, reason })),
    ],
  });

  /** ○×問題 */
  const tf = (id: string, termId: string, level: Level, prompt: string, answer: boolean, explanation: string): TrueFalseQuestion => ({
    ...base(id, termId, level, prompt, explanation),
    type: "truefalse",
    answer,
  });

  /** 穴埋め（prompt 中の「＿＿」に入る語） */
  const cz = (id: string, termId: string, level: Level, prompt: string, accepted: string[], explanation: string): ClozeQuestion => ({
    ...base(id, termId, level, prompt, explanation),
    type: "cloze",
    accepted,
  });

  /** 仕訳。lines は [借/貸, 科目, 金額, 税区分] */
  const jn = (
    id: string,
    termId: string,
    level: Level,
    o: {
      prompt: string;
      background: string;
      assumptions: string[];
      lines: [("借" | "貸"), string, number, TaxCategory][];
      options: string[];
      explanation: string;
      alternatives?: string;
      noTax?: boolean;
    },
  ): JournalQuestion => {
    const lines: JournalLine[] = o.lines.map(([s, account, amount, tax]) => ({
      side: s === "借" ? "debit" : "credit",
      account,
      amount,
      tax,
    }));
    const accounts = new Set([...o.options, ...lines.map((l) => l.account)]);
    return {
      ...base(id, termId, level, o.prompt, o.explanation),
      type: "journal",
      background: o.background,
      assumptions: o.assumptions,
      lines,
      accountOptions: [...accounts],
      alternatives: o.alternatives,
      ...(o.noTax ? { noTax: true } : {}),
    };
  };

  /** 数値回答 */
  const nm = (
    id: string,
    termId: string,
    level: Level,
    prompt: string,
    answer: number,
    unit: NumericQuestion["unit"],
    method: string,
    explanation: string,
    tolerance = 0,
  ): NumericQuestion => ({
    ...base(id, termId, level, prompt, explanation),
    type: "numeric",
    answer,
    unit,
    tolerance,
    method,
  });

  /** 実務シミュレーション */
  const sim = (
    id: string,
    termId: string,
    level: Level,
    o: { prompt: string; scenario: string; keyPoints: string[]; modelAnswer: string; explanation: string },
  ): SimulationQuestion => ({
    ...base(id, termId, level, o.prompt, o.explanation),
    type: "simulation",
    scenario: o.scenario,
    keyPoints: o.keyPoints,
    modelAnswer: o.modelAnswer,
  });

  return { term, fc, mc, tf, cz, jn, nm, sim };
}
