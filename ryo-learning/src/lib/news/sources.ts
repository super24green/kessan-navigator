/**
 * ニュースの取得元（公的機関・中央銀行の新着情報 RSS）。
 * 本文は転載せず、見出し・リンク・日付・公式の概要文のみを使い、解説は独自に作成する。
 * フィードURLは変更されることがあるため、環境変数 NEWS_FEEDS（"名前|URL" をカンマ区切り）で上書きできる。
 */
export interface NewsSource {
  name: string;
  url: string;
}

export const DEFAULT_SOURCES: NewsSource[] = [
  { name: "日本銀行", url: "https://www.boj.or.jp/rss/whatsnew.xml" },
  { name: "財務省", url: "https://www.mof.go.jp/news.rss" },
  { name: "国税庁", url: "https://www.nta.go.jp/data/rss/news.xml" },
  { name: "金融庁", url: "https://www.fsa.go.jp/fsaNewsListAll_rss2.xml" },
  { name: "内閣府", url: "https://www.cao.go.jp/rss/news.rdf" },
];

export function newsSources(env = process.env.NEWS_FEEDS): NewsSource[] {
  if (!env) return DEFAULT_SOURCES;
  return env
    .split(",")
    .map((s) => s.trim().split("|"))
    .filter((p) => p.length === 2 && /^https:\/\//.test(p[1]))
    .map(([name, url]) => ({ name: name.trim(), url: url.trim() }));
}

/** 経済・税務の学習に関係が深い見出しを優先するためのキーワード */
export const NEWS_KEYWORDS = ["金利", "物価", "為替", "円", "GDP", "景気", "賃金", "税", "国債", "予算", "金融政策", "消費", "決定会合", "短観", "インボイス", "年金", "保険料", "NISA", "改正", "統計", "雇用", "企業", "法人"];

/** 法改正の可能性を示す見出しのキーワード（法改正候補の検出に使用） */
export const LAW_KEYWORDS = ["改正", "税制", "施行", "通達", "告示", "政令", "省令", "法律", "料率", "税率", "控除", "経過措置", "制度の見直し"];

export function relevance(title: string, keywords = NEWS_KEYWORDS): number {
  return keywords.reduce((s, k) => s + (title.includes(k) ? 1 : 0), 0);
}
