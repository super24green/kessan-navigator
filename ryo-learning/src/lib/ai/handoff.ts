/**
 * 外部AIアプリ（Claude・ChatGPT）への受け渡し。
 * 月額プランで使える各社のアプリに、教材を含んだ質問文を渡す（このアプリからは有料APIを呼ばない）。
 */
import type { CategoryId, Question, SimulationQuestion, Term } from "../content/types";
import { CATEGORY_MAP } from "../content/categories";
import { MODE_INSTRUCTION, describeTerm, type TutorMode } from "./shared";

export type AiApp = "claude" | "chatgpt";

/** URL に載せる上限（長すぎるとアプリ側で切れるため、超えたらコピーのみ） */
export const MAX_URL_PROMPT = 3500;

export function handoffUrl(app: AiApp, prompt: string): string {
  const q = prompt.length <= MAX_URL_PROMPT ? encodeURIComponent(prompt) : "";
  if (app === "claude") return q ? `https://claude.ai/new?q=${q}` : "https://claude.ai/new";
  return q ? `https://chatgpt.com/?q=${q}` : "https://chatgpt.com/";
}

const COMMON = "回答は日本語で、Markdownの見出しは使わず、読みやすい段落と「・」の箇条書きで書いてください。年度や個別事情で変わる点は「要確認」と明記し、根拠は国税庁などの公的資料で確認するよう添えてください。";

export function tutorPrompt(input: { term: Term; mode: TutorMode; question?: string; compare?: Term; learner?: { answers: number; wrong: number; recentMistakes: string[] } }): string {
  const { term, mode, compare, learner } = input;
  const parts = [
    "あなたは税理士事務所の新人職員を指導する、会計・税務の講師です。次の教材をもとに説明してください。",
    "【教材】",
    describeTerm(term),
  ];
  if (compare) parts.push("【比較する用語】", describeTerm(compare));
  if (learner && learner.answers > 0) {
    parts.push(`【私の学習状況】この用語の問題に${learner.answers}回答え、${learner.wrong}回間違えています。${learner.recentMistakes.length ? `最近間違えた問題：${learner.recentMistakes.join(" / ")}` : ""}`);
  }
  parts.push("【お願い】", MODE_INSTRUCTION[mode] + (mode === "free" && input.question ? `\n質問：${input.question}` : ""), COMMON);
  return parts.join("\n");
}

export function evaluatePrompt(q: SimulationQuestion, answer: string): string {
  return [
    "あなたは税理士事務所の新人職員を指導する講師です。次の実務シミュレーションへの私の回答を評価してください。",
    `【状況】${q.scenario}`,
    `【課題】${q.prompt}`,
    `【押さえるべきポイント】\n${q.keyPoints.map((k) => "・" + k).join("\n")}`,
    `【模範解答】${q.modelAnswer}`,
    `【私の回答】${answer}`,
    "【お願い】正確性・わかりやすさ・抜け漏れ・専門用語の使い方・実務上の注意点を各1〜5点で採点し、良い点、足りない点、誤り、改善した説明例を示してください。",
    COMMON,
  ].join("\n");
}

export function newsPrompt(a: { title: string; source: string; url: string; publishedAt: string }): string {
  return [
    "税理士事務所の新人職員向けに、次の公的機関の発表を解説してください。",
    `【発表】${a.title}（${a.source}、${a.publishedAt.slice(0, 10)}）`,
    `【原文】${a.url}`,
    "【お願い】・何が発表されたか（事実）と、今後の見通し（予測）を分けて書く ・会計・税務の実務や顧問先への影響 ・関連する用語を3つ程度、それぞれ一言で説明 ・原文で確認できないことは推測と明記",
    COMMON,
  ].join("\n");
}

/** 教材生成：JSON で返してもらい、アプリに貼り付けて「確認待ち」に登録する */
export function generatePrompt(input: { category: CategoryId; topic: string; level?: 1 | 2 | 3; count: number; existing: string[] }): string {
  const cat = CATEGORY_MAP[input.category];
  return [
    "税理士事務所の新人職員が学ぶための教材を作ってください。",
    `分野：${cat.name}　テーマ：${input.topic}　難易度：${input.level ? ["", "初級", "中級", "実務応用"][input.level] : "初級〜実務応用を混ぜる"}　件数：${input.count}`,
    `既存の用語（重複しないこと）：${input.existing.slice(0, 120).join("、")}`,
    "",
    "次の形式の JSON だけを、コードブロック1つで出力してください（説明文は不要）。",
    '{"items":[{"term":"用語","reading":"ひらがな","summary":"1〜2文の定義","detail":"詳しい解説","purpose":"制度の目的","example":"架空の金額を使った例","usage":"実務での使用場面","pitfalls":"間違えやすい点","related":["既存の用語名"],"sources":[{"title":"資料名","url":"https://www.nta.go.jp/...","publisher":"国税庁"}],"fiscalYear":null,"level":1,"uncertain":["自信のない点"],"question":{"type":"choice","prompt":"問題文","explanation":"解説","answerText":"","answerBool":false,"choices":[{"text":"選択肢","correct":true,"reason":"理由"}]}}]}',
    "",
    "ルール：",
    "・question.type は choice（選択肢4つ・正解1つ・全選択肢に理由）、truefalse（answerBool を使用）、flashcard（answerText を使用）のいずれか。使わない項目は空文字・false・空配列",
    "・fiscalYear は税率など年で変わる内容なら適用年（例 2026）、変わらなければ null。level は 1〜3",
    "・sources には確実に存在する公的機関（国税庁・財務省・厚生労働省など）のページだけを入れ、不確かなら空配列",
    "・金額例は架空の数字。実在の企業名・個人名は使わない。数値に自信がなければ uncertain に書く",
  ].join("\n");
}

/** 貼り付けられた回答から JSON 部分を取り出す（コードブロック・前後の文章を許容） */
export function extractJson(text: string): unknown {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? text;
  const start = block.indexOf("{");
  const end = block.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("JSON が見つかりませんでした。AIの回答をそのまま貼り付けてください。");
  try {
    return JSON.parse(block.slice(start, end + 1));
  } catch {
    throw new Error("JSON の形式が正しくありません。AIに「JSONだけを出力して」と頼み直してください。");
  }
}

export type { Question };
