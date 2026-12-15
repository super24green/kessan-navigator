import { openDB, type IDBPDatabase } from "idb";
import { DB_NAME, DB_VERSION, type RyoDB, type StoredLog, type LearningSession, type Bookmark, type StoredTerm, type StoredQuestion, type ContentVersion, type ContentReview, type AiConversation, type NewsArticle, type OutboxItem } from "./schema";
import { applyReview, replayLogs, type CardState, type ReviewLog, type SchedulerOptions } from "../learning/scheduler";
import type { Question, Term } from "../content/types";
import { uuid } from "../id";

let dbPromise: Promise<IDBPDatabase<RyoDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<RyoDB>> {
  if (!dbPromise) {
    dbPromise = openDB<RyoDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const logs = db.createObjectStore("logs", { keyPath: "id" });
        logs.createIndex("questionId", "questionId");
        logs.createIndex("reviewedAt", "reviewedAt");
        logs.createIndex("synced", "synced");
        db.createObjectStore("cards", { keyPath: "questionId" });
        const sessions = db.createObjectStore("sessions", { keyPath: "id" });
        sessions.createIndex("startedAt", "startedAt");
        sessions.createIndex("status", "status");
        db.createObjectStore("bookmarks", { keyPath: "termId" });
        db.createObjectStore("history", { keyPath: "termId" }).createIndex("viewedAt", "viewedAt");
        db.createObjectStore("terms", { keyPath: "id" });
        db.createObjectStore("questions", { keyPath: "id" });
        db.createObjectStore("versions", { keyPath: "id" }).createIndex("entityId", "entityId");
        db.createObjectStore("reviews", { keyPath: "id" }).createIndex("status", "status");
        db.createObjectStore("conversations", { keyPath: "id" }).createIndex("termId", "termId");
        db.createObjectStore("news", { keyPath: "id" }).createIndex("publishedAt", "publishedAt");
        db.createObjectStore("settings", { keyPath: "key" });
        db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
      },
      blocked() {
        console.warn("IndexedDB upgrade blocked by another tab");
      },
    });
  }
  return dbPromise;
}

/** テスト用：接続をリセット */
export async function resetDBConnection() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

// ---------- 変更通知（同一タブ＋他タブ） ----------
type Store = keyof RyoDB;
const emitter = typeof EventTarget !== "undefined" ? new EventTarget() : null;
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ryo-db") : null;
channel?.addEventListener("message", (e) => emitter?.dispatchEvent(new CustomEvent("change", { detail: e.data })));

export function notifyChange(stores: Store[]) {
  emitter?.dispatchEvent(new CustomEvent("change", { detail: stores }));
  channel?.postMessage(stores);
}

export function onChange(fn: (stores: Store[]) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent).detail as Store[]);
  emitter?.addEventListener("change", h);
  return () => emitter?.removeEventListener("change", h);
}

async function enqueue(table: string, key: string) {
  const db = await getDB();
  await db.add("outbox", { table, key, createdAt: new Date().toISOString() } as OutboxItem);
}

// ---------- 設定 ----------
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getDB();
  const row = await db.get("settings", key);
  return row ? (row.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown, opts: { sync?: boolean } = {}) {
  const db = await getDB();
  await db.put("settings", { key, value, updatedAt: new Date().toISOString() });
  if (opts.sync !== false) await enqueue("settings", key);
  notifyChange(["settings"]);
}

export async function getDeviceId(): Promise<string> {
  let id = await getSetting<string | null>("deviceId", null);
  if (!id) {
    id = uuid();
    await setSetting("deviceId", id, { sync: false });
  }
  return id;
}

// ---------- 学習記録 ----------

/**
 * 回答を記録してカード状態を更新する。
 * 同じ id のログが既にあれば何もしない（二重登録防止・冪等）。
 */
export async function recordReview(log: ReviewLog, opts?: SchedulerOptions): Promise<CardState> {
  const db = await getDB();
  const tx = db.transaction(["logs", "cards", "outbox"], "readwrite");
  const existing = await tx.objectStore("logs").get(log.id);
  if (existing) {
    const card = (await tx.objectStore("cards").get(log.questionId))!;
    await tx.done;
    return card;
  }
  await tx.objectStore("logs").add({ ...log, synced: 0 });
  const prev = await tx.objectStore("cards").get(log.questionId);
  let next: CardState;
  if (!prev || !prev.lastReview || prev.lastReview <= log.reviewedAt) {
    next = applyReview(prev, log, opts);
  } else {
    // 過去時刻のログが後から届いた場合は全再生
    const all = await tx.objectStore("logs").index("questionId").getAll(log.questionId);
    next = replayLogs(log.questionId, all, opts)!;
  }
  await tx.objectStore("cards").put(next);
  await tx.objectStore("outbox").add({ table: "review_logs", key: log.id, createdAt: new Date().toISOString() });
  await tx.done;
  notifyChange(["logs", "cards"]);
  return next;
}

/**
 * 他端末（サーバー）のログを取り込む。既存IDは無視し、影響を受けた問題のカードをログ再生で再計算する。
 * ログの和集合から状態を決めるため、取り込み順序に依存しない（同期の競合が起きない）。
 */
export async function mergeRemoteLogs(logs: ReviewLog[], opts?: SchedulerOptions): Promise<number> {
  if (!logs.length) return 0;
  const db = await getDB();
  const tx = db.transaction(["logs", "cards"], "readwrite");
  const affected = new Set<string>();
  let inserted = 0;
  for (const l of logs) {
    const ex = await tx.objectStore("logs").get(l.id);
    if (ex) {
      if (!ex.synced) await tx.objectStore("logs").put({ ...ex, synced: 1 });
      continue;
    }
    await tx.objectStore("logs").add({ ...l, synced: 1 });
    affected.add(l.questionId);
    inserted++;
  }
  for (const qid of affected) {
    const all = await tx.objectStore("logs").index("questionId").getAll(qid);
    const state = replayLogs(qid, all, opts);
    if (state) await tx.objectStore("cards").put(state);
  }
  await tx.done;
  if (inserted) notifyChange(["logs", "cards"]);
  return inserted;
}

export async function markLogsSynced(ids: string[]) {
  const db = await getDB();
  const tx = db.transaction("logs", "readwrite");
  for (const id of ids) {
    const l = await tx.store.get(id);
    if (l && !l.synced) await tx.store.put({ ...l, synced: 1 });
  }
  await tx.done;
}

export async function getAllLogs(): Promise<StoredLog[]> {
  return (await getDB()).getAll("logs");
}

export async function getAllCards(): Promise<CardState[]> {
  return (await getDB()).getAll("cards");
}

/** 全ログからカード状態を再構築（設定で保持率を変えたとき・修復用） */
export async function rebuildCards(opts?: SchedulerOptions) {
  const db = await getDB();
  const logs = await db.getAll("logs");
  const byQ = new Map<string, ReviewLog[]>();
  for (const l of logs) byQ.set(l.questionId, [...(byQ.get(l.questionId) ?? []), l]);
  const tx = db.transaction("cards", "readwrite");
  await tx.store.clear();
  for (const [qid, ls] of byQ) {
    const s = replayLogs(qid, ls, opts);
    if (s) await tx.store.put(s);
  }
  await tx.done;
  notifyChange(["cards"]);
}

// ---------- 学習セッション ----------
export async function saveSession(s: Omit<LearningSession, "synced">, opts: { sync?: boolean } = {}) {
  const db = await getDB();
  await db.put("sessions", { ...s, synced: 0 });
  if (opts.sync !== false) await enqueue("learning_sessions", s.id);
  notifyChange(["sessions"]);
}

export async function getActiveSession(): Promise<LearningSession | undefined> {
  const db = await getDB();
  const active = await db.getAllFromIndex("sessions", "status", "active");
  return active.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
}

export async function getAllSessions(): Promise<LearningSession[]> {
  return (await getDB()).getAll("sessions");
}

// ---------- お気に入り・閲覧履歴 ----------
export async function toggleBookmark(termId: string): Promise<boolean> {
  const db = await getDB();
  const now = new Date().toISOString();
  const cur = await db.get("bookmarks", termId);
  const next: Bookmark = cur
    ? { ...cur, deleted: !cur.deleted, updatedAt: now, synced: 0 }
    : { termId, createdAt: now, updatedAt: now, deleted: false, synced: 0 };
  await db.put("bookmarks", next);
  await enqueue("bookmarks", termId);
  notifyChange(["bookmarks"]);
  return !next.deleted;
}

export async function getBookmarks(): Promise<Bookmark[]> {
  return (await (await getDB()).getAll("bookmarks")).filter((b) => !b.deleted);
}

export async function addHistory(termId: string) {
  const db = await getDB();
  const cur = await db.get("history", termId);
  await db.put("history", { termId, viewedAt: new Date().toISOString(), count: (cur?.count ?? 0) + 1 });
  notifyChange(["history"]);
}

export async function getHistory(limit = 30) {
  const db = await getDB();
  const all = await db.getAllFromIndex("history", "viewedAt");
  return all.reverse().slice(0, limit);
}

// ---------- 教材（追加・編集） ----------

/** 教材を保存し、変更前の版を content_versions に残す */
export async function saveTerm(term: Term, reason: string): Promise<StoredTerm> {
  const db = await getDB();
  const now = new Date().toISOString();
  const prev = await db.get("terms", term.id);
  const version = (prev?.version ?? term.version ?? 1) + (prev ? 1 : 0);
  const stored: StoredTerm = { ...term, version, updatedAt: now, synced: 0, deleted: false };
  const tx = db.transaction(["terms", "versions", "outbox"], "readwrite");
  if (prev) await tx.objectStore("versions").put(versionOf("term", prev, reason, now));
  await tx.objectStore("terms").put(stored);
  await tx.objectStore("outbox").add({ table: "terms", key: term.id, createdAt: now });
  await tx.done;
  notifyChange(["terms", "versions"]);
  return stored;
}

export async function saveQuestion(q: Question, reason: string): Promise<StoredQuestion> {
  const db = await getDB();
  const now = new Date().toISOString();
  const prev = await db.get("questions", q.id);
  const version = (prev?.version ?? q.version ?? 1) + (prev ? 1 : 0);
  const stored = { ...q, version, updatedAt: now, synced: 0, deleted: false } as StoredQuestion;
  const tx = db.transaction(["questions", "versions", "outbox"], "readwrite");
  if (prev) await tx.objectStore("versions").put(versionOf("question", prev, reason, now));
  await tx.objectStore("questions").put(stored);
  await tx.objectStore("outbox").add({ table: "questions", key: q.id, createdAt: now });
  await tx.done;
  notifyChange(["questions", "versions"]);
  return stored;
}

function versionOf(entityType: "term" | "question", prev: StoredTerm | StoredQuestion, reason: string, now: string): ContentVersion {
  const { synced: _s, deleted: _d, ...snapshot } = prev;
  return {
    id: `${entityType}:${prev.id}:v${prev.version ?? 1}`,
    entityType,
    entityId: prev.id,
    version: prev.version ?? 1,
    snapshot: snapshot as Term | Question,
    reason,
    changedAt: now,
    synced: 0,
  };
}

export async function getCustomTerms(): Promise<StoredTerm[]> {
  return (await getDB()).getAll("terms");
}
export async function getCustomQuestions(): Promise<StoredQuestion[]> {
  return (await getDB()).getAll("questions");
}
export async function getVersions(entityId: string): Promise<ContentVersion[]> {
  const v = await (await getDB()).getAllFromIndex("versions", "entityId", entityId);
  return v.sort((a, b) => b.version - a.version);
}

// ---------- 確認・承認キュー ----------
export async function addReview(r: Omit<ContentReview, "synced" | "updatedAt">) {
  const db = await getDB();
  const now = new Date().toISOString();
  await db.put("reviews", { ...r, updatedAt: now, synced: 0 });
  await enqueue("content_reviews", r.id);
  notifyChange(["reviews"]);
}

export async function getReviews(status?: ContentReview["status"]): Promise<ContentReview[]> {
  const db = await getDB();
  const all = status ? await db.getAllFromIndex("reviews", "status", status) : await db.getAll("reviews");
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * 承認：対象教材を「未確認（承認済み・根拠照合待ち）」または指定状態で教材に反映する。
 * 却下：反映せず履歴として残す。AIの判断だけで確定教材を書き換えない仕組みの中核。
 */
export async function decideReview(id: string, decision: "approved" | "rejected", opts: { markVerified?: boolean } = {}) {
  const db = await getDB();
  const r = await db.get("reviews", id);
  if (!r) throw new Error("確認対象が見つかりません");
  if (r.status !== "pending") throw new Error("この項目はすでに処理済みです");
  const now = new Date().toISOString();
  if (decision === "approved") {
    for (const t of r.terms) {
      const status = opts.markVerified && t.sources.length ? "verified" : "unverified";
      await saveTerm({ ...t, status, lastVerified: opts.markVerified ? now.slice(0, 10) : t.lastVerified }, `承認: ${r.title}`);
    }
    for (const q of r.questions) await saveQuestion({ ...q, status: undefined }, `承認: ${r.title}`);
  }
  await db.put("reviews", { ...r, status: decision, decidedAt: now, updatedAt: now, synced: 0 });
  await enqueue("content_reviews", id);
  notifyChange(["reviews"]);
}

// ---------- AI 会話・ニュース ----------
export async function saveConversation(c: Omit<AiConversation, "synced">) {
  const db = await getDB();
  await db.put("conversations", { ...c, synced: 0 });
  await enqueue("ai_conversations", c.id);
  notifyChange(["conversations"]);
}
export async function getConversationsForTerm(termId: string) {
  return (await getDB()).getAllFromIndex("conversations", "termId", termId);
}
export async function cacheNews(articles: NewsArticle[]) {
  const db = await getDB();
  const tx = db.transaction("news", "readwrite");
  for (const a of articles) await tx.store.put(a);
  await tx.done;
  notifyChange(["news"]);
}
export async function getCachedNews(): Promise<NewsArticle[]> {
  const all = await (await getDB()).getAll("news");
  return all.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

// ---------- 送信キュー ----------
export async function peekOutbox(limit = 500): Promise<OutboxItem[]> {
  const db = await getDB();
  return (await db.getAll("outbox")).slice(0, limit);
}
export async function removeOutbox(seqs: number[]) {
  const db = await getDB();
  const tx = db.transaction("outbox", "readwrite");
  for (const s of seqs) await tx.store.delete(s);
  await tx.done;
}
export async function outboxCount(): Promise<number> {
  return (await getDB()).count("outbox");
}

/** 追加した教材の削除（論理削除。履歴は残り、他端末にも同期される） */
export async function deleteCustomTerm(termId: string, reason = "削除") {
  const db = await getDB();
  const cur = await db.get("terms", termId);
  if (!cur) return;
  const now = new Date().toISOString();
  const tx = db.transaction(["terms", "versions", "outbox"], "readwrite");
  await tx.objectStore("versions").put(versionOf("term", cur, reason, now));
  await tx.objectStore("terms").put({ ...cur, deleted: true, version: (cur.version ?? 1) + 1, updatedAt: now, synced: 0 });
  await tx.objectStore("outbox").add({ table: "terms", key: termId, createdAt: now });
  await tx.done;
  notifyChange(["terms", "versions"]);
}
