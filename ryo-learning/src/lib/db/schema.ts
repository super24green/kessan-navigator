import type { DBSchema } from "idb";
import type { Question, Term } from "../content/types";
import type { CardState, ReviewLog } from "../learning/scheduler";

/** 同期対象のレコードに共通するメタ情報 */
export interface SyncMeta {
  /** 0=未送信 1=送信済み（IndexedDB の index は boolean 不可のため数値） */
  synced: 0 | 1;
}

export type StoredLog = ReviewLog & SyncMeta;

export interface LearningSession extends SyncMeta {
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** 出題予定の問題ID */
  items: string[];
  /** 次に解く位置（前回の続き） */
  position: number;
  answered: number;
  correct: number;
  durationMs: number;
  mode: string;
  status: "active" | "done" | "abandoned";
  updatedAt: string;
}

export interface Bookmark extends SyncMeta {
  termId: string;
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
}

export interface ViewHistory {
  termId: string;
  viewedAt: string;
  count: number;
}

export interface StoredTerm extends Term, SyncMeta {
  deleted?: boolean;
  updatedAt: string;
}
export type StoredQuestion = Question & SyncMeta & { deleted?: boolean; updatedAt: string };

export interface ContentVersion extends SyncMeta {
  id: string;
  entityType: "term" | "question";
  entityId: string;
  version: number;
  snapshot: Term | Question;
  reason: string;
  changedAt: string;
}

/** 確認・承認キュー（AI生成教材・法改正候補・ニュース由来の教材など） */
export interface ContentReview extends SyncMeta {
  id: string;
  kind: "ai_generated" | "law_change" | "news" | "user_edit";
  title: string;
  status: "pending" | "approved" | "rejected";
  /** 対象（承認すると反映される教材） */
  terms: Term[];
  questions: Question[];
  /** 根拠資料が確認できない等の注意 */
  notes: string[];
  /** 法改正候補などで影響を受ける既存教材ID */
  affectedTermIds?: string[];
  sourceUrl?: string;
  createdAt: string;
  decidedAt?: string | null;
  updatedAt: string;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
  at: string;
}
export interface AiConversation extends SyncMeta {
  id: string;
  termId: string | null;
  title: string;
  messages: AiMessage[];
  updatedAt: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  /** 解説（AI生成。事実と予測を区別） */
  explainer: NewsExplainer | null;
  relatedTermIds: string[];
  /** 教材用サンプル（実際のニュースではない）の場合 true */
  sample?: boolean;
  fetchedAt: string;
}

export interface NewsExplainer {
  what: string;
  why: string;
  winners: string;
  payers: string;
  dailyLife: string;
  practice: string;
  numbers: string;
  terms: string[];
  facts: string[];
  forecasts: string[];
}

export interface Setting {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface OutboxItem {
  seq?: number;
  table: string;
  /** upsert 対象の主キー */
  key: string;
  createdAt: string;
}

export interface RyoDB extends DBSchema {
  logs: { key: string; value: StoredLog; indexes: { questionId: string; reviewedAt: string; synced: number } };
  cards: { key: string; value: CardState };
  sessions: { key: string; value: LearningSession; indexes: { startedAt: string; status: string } };
  bookmarks: { key: string; value: Bookmark };
  history: { key: string; value: ViewHistory; indexes: { viewedAt: string } };
  terms: { key: string; value: StoredTerm };
  questions: { key: string; value: StoredQuestion };
  versions: { key: string; value: ContentVersion; indexes: { entityId: string } };
  reviews: { key: string; value: ContentReview; indexes: { status: string } };
  conversations: { key: string; value: AiConversation; indexes: { termId: string } };
  news: { key: string; value: NewsArticle; indexes: { publishedAt: string } };
  settings: { key: string; value: Setting };
  outbox: { key: number; value: OutboxItem };
}

export const DB_NAME = "ryo-learning";
export const DB_VERSION = 1;
