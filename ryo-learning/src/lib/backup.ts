import { z } from "zod";
import { getDB, notifyChange, rebuildCards } from "./db/local";
import type { SchedulerOptions } from "./learning/scheduler";
import { containsSensitiveData } from "./security/sensitive";

export const BACKUP_FORMAT = "ryo-learning-backup";
export const BACKUP_VERSION = 1;

/** 端末固有・同期管理用の設定はバックアップしない */
const LOCAL_ONLY_SETTINGS = (k: string) => k === "deviceId" || k.startsWith("sync.");

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: {
    logs: unknown[];
    sessions: unknown[];
    bookmarks: unknown[];
    history: unknown[];
    terms: unknown[];
    questions: unknown[];
    versions: unknown[];
    reviews: unknown[];
    conversations: unknown[];
    settings: unknown[];
  };
}

/** 全学習データを JSON として書き出す（データエクスポート・バックアップ） */
export async function exportAll(): Promise<BackupFile> {
  const db = await getDB();
  const strip = <T extends object>(rows: T[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "synced")));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      logs: strip(await db.getAll("logs")),
      sessions: strip(await db.getAll("sessions")),
      bookmarks: strip(await db.getAll("bookmarks")),
      history: await db.getAll("history"),
      terms: strip(await db.getAll("terms")),
      questions: strip(await db.getAll("questions")),
      versions: strip(await db.getAll("versions")),
      reviews: strip(await db.getAll("reviews")),
      conversations: strip(await db.getAll("conversations")),
      settings: (await db.getAll("settings")).filter((s) => !LOCAL_ONLY_SETTINGS(s.key)),
    },
  };
}

const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "日時の形式が不正です");
const LogSchema = z.object({
  id: z.string().min(1).max(100),
  questionId: z.string().min(1).max(100),
  grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  correct: z.boolean(),
  reviewedAt: isoDate,
  durationMs: z.number().min(0).max(86_400_000),
  sessionId: z.string().max(100).optional(),
  deviceId: z.string().max(100).optional(),
});
const WithUpdated = z.object({ updatedAt: isoDate }).passthrough();
const BackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exportedAt: isoDate,
  data: z.object({
    logs: z.array(LogSchema).max(500_000),
    sessions: z.array(WithUpdated.extend({ id: z.string() })).default([]),
    bookmarks: z.array(WithUpdated.extend({ termId: z.string(), deleted: z.boolean() })).default([]),
    history: z.array(z.object({ termId: z.string(), viewedAt: isoDate, count: z.number() })).default([]),
    terms: z.array(WithUpdated.extend({ id: z.string() })).default([]),
    questions: z.array(WithUpdated.extend({ id: z.string() })).default([]),
    versions: z.array(z.object({ id: z.string(), entityId: z.string() }).passthrough()).default([]),
    reviews: z.array(WithUpdated.extend({ id: z.string() })).default([]),
    conversations: z.array(WithUpdated.extend({ id: z.string() })).default([]),
    settings: z.array(z.object({ key: z.string(), value: z.unknown(), updatedAt: isoDate })).default([]),
  }),
});

export interface ImportSummary {
  logsAdded: number;
  rowsUpdated: number;
  skipped: number;
}

/**
 * バックアップから復元する。既存データとは「マージ」する（上書き消去しない）。
 * - 学習ログ：ID で重複排除して追加 → カード状態を再計算
 * - そのほか：更新日時が新しい方を採用
 * 復元したデータはサーバー同期のキューにも入れる。
 */
export async function importAll(input: unknown, schedulerOptions?: SchedulerOptions): Promise<ImportSummary> {
  const parsed = BackupSchema.safeParse(input);
  if (!parsed.success) throw new Error("バックアップファイルの形式が正しくありません: " + parsed.error.issues[0]?.message);
  const { data } = parsed.data;
  // 機密情報らしき文字列を含む教材は取り込まない
  const safe = <T>(rows: T[]) => rows.filter((r) => !containsSensitiveData(JSON.stringify(r)));
  const db = await getDB();
  const now = new Date().toISOString();
  const summary: ImportSummary = { logsAdded: 0, rowsUpdated: 0, skipped: 0 };

  const tx = db.transaction(["logs", "sessions", "bookmarks", "history", "terms", "questions", "versions", "reviews", "conversations", "settings", "outbox"], "readwrite");
  const out = tx.objectStore("outbox");
  for (const l of data.logs) {
    if (await tx.objectStore("logs").get(l.id)) continue;
    await tx.objectStore("logs").add({ ...l, synced: 0 });
    await out.add({ table: "review_logs", key: l.id, createdAt: now });
    summary.logsAdded++;
  }
  type Lww = { store: "sessions" | "bookmarks" | "terms" | "questions" | "reviews" | "conversations"; key: string; table: string; rows: { updatedAt: string; [k: string]: unknown }[] };
  const groups: Lww[] = [
    { store: "sessions", key: "id", table: "learning_sessions", rows: data.sessions },
    { store: "bookmarks", key: "termId", table: "bookmarks", rows: data.bookmarks },
    { store: "terms", key: "id", table: "terms", rows: safe(data.terms) },
    { store: "questions", key: "id", table: "questions", rows: safe(data.questions) },
    { store: "reviews", key: "id", table: "content_reviews", rows: safe(data.reviews) },
    { store: "conversations", key: "id", table: "ai_conversations", rows: data.conversations },
  ];
  for (const g of groups) {
    for (const row of g.rows) {
      const key = String(row[g.key]);
      const store = tx.objectStore(g.store);
      const local = (await store.get(key)) as { updatedAt?: string } | undefined;
      if (local?.updatedAt && local.updatedAt >= row.updatedAt) {
        summary.skipped++;
        continue;
      }
      await store.put({ ...row, synced: 0 } as never);
      await out.add({ table: g.table, key, createdAt: now });
      summary.rowsUpdated++;
    }
  }
  for (const v of safe(data.versions)) if (!(await tx.objectStore("versions").get(v.id))) await tx.objectStore("versions").put({ ...(v as object), synced: 0 } as never);
  for (const h of data.history) {
    const cur = await tx.objectStore("history").get(h.termId);
    if (!cur || cur.viewedAt < h.viewedAt) await tx.objectStore("history").put(h);
  }
  for (const s of data.settings) {
    if (LOCAL_ONLY_SETTINGS(s.key)) continue;
    const cur = await tx.objectStore("settings").get(s.key);
    if (!cur || cur.updatedAt < s.updatedAt) {
      await tx.objectStore("settings").put(s);
      await out.add({ table: "settings", key: s.key, createdAt: now });
      summary.rowsUpdated++;
    }
  }
  await tx.done;
  await rebuildCards(schedulerOptions);
  notifyChange(["logs", "cards", "sessions", "bookmarks", "history", "terms", "questions", "reviews", "conversations", "settings"]);
  return summary;
}

/** この端末のデータを全削除（アカウント削除・ログアウト時の消去用） */
export async function wipeLocal() {
  const db = await getDB();
  const stores = ["logs", "cards", "sessions", "bookmarks", "history", "terms", "questions", "versions", "reviews", "conversations", "news", "settings", "outbox"] as const;
  const tx = db.transaction(stores, "readwrite");
  for (const s of stores) await tx.objectStore(s).clear();
  await tx.done;
  notifyChange([...stores]);
}
