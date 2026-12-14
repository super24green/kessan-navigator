import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReviewLog } from "../learning/scheduler";

/** 同期するテーブル（review_logs は追記専用なので別扱い） */
export type RemoteTable =
  | "learning_sessions"
  | "bookmarks"
  | "terms"
  | "questions"
  | "content_reviews"
  | "content_versions"
  | "ai_conversations"
  | "user_settings"
  | "review_schedules"
  | "daily_goals";

export type Row = Record<string, unknown>;

/** 同期先の抽象。本番は Supabase、テストはメモリ実装。 */
export interface RemoteStore {
  userId(): Promise<string | null>;
  /** 既存IDは無視して追加（ON CONFLICT DO NOTHING） */
  insertLogs(userId: string, logs: ReviewLog[]): Promise<void>;
  /** サーバー受信時刻 created_at が cursor 以降のログ */
  fetchLogs(userId: string, cursor: string | null, limit: number): Promise<{ logs: ReviewLog[]; lastCreatedAt: string | null }>;
  upsert(table: RemoteTable, rows: Row[], onConflict: string): Promise<void>;
  /** updated_at が since 以降の自分の行 */
  fetchUpdated(table: RemoteTable, userId: string, since: string | null): Promise<Row[]>;
}

const OWNER_COLUMN: Partial<Record<RemoteTable, string>> = { terms: "owner_id", questions: "owner_id" };

export function logToRow(userId: string, l: ReviewLog): Row {
  return {
    id: l.id,
    user_id: userId,
    question_key: l.questionId,
    grade: l.grade,
    correct: l.correct,
    reviewed_at: l.reviewedAt,
    duration_ms: Math.max(0, Math.min(86_400_000, Math.round(l.durationMs || 0))),
    session_id: l.sessionId ?? null,
    device_id: l.deviceId ?? null,
  };
}

export function rowToLog(r: Row): ReviewLog {
  return {
    id: String(r.id),
    questionId: String(r.question_key),
    grade: Number(r.grade) as ReviewLog["grade"],
    correct: Boolean(r.correct),
    reviewedAt: new Date(String(r.reviewed_at)).toISOString(),
    durationMs: Number(r.duration_ms ?? 0),
    sessionId: (r.session_id as string | null) ?? undefined,
    deviceId: (r.device_id as string | null) ?? undefined,
  };
}

export class SupabaseRemote implements RemoteStore {
  constructor(private sb: SupabaseClient) {}

  async userId() {
    const { data } = await this.sb.auth.getSession();
    return data.session?.user.id ?? null;
  }

  async insertLogs(userId: string, logs: ReviewLog[]) {
    for (let i = 0; i < logs.length; i += 500) {
      const chunk = logs.slice(i, i + 500).map((l) => logToRow(userId, l));
      const { error } = await this.sb.from("review_logs").upsert(chunk, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(`review_logs: ${error.message}`);
    }
  }

  async fetchLogs(userId: string, cursor: string | null, limit: number) {
    let q = this.sb.from("review_logs").select("*").eq("user_id", userId).order("created_at", { ascending: true }).limit(limit);
    if (cursor) q = q.gte("created_at", cursor);
    const { data, error } = await q;
    if (error) throw new Error(`review_logs: ${error.message}`);
    const rows = (data ?? []) as Row[];
    return { logs: rows.map(rowToLog), lastCreatedAt: rows.length ? String(rows[rows.length - 1].created_at) : null };
  }

  async upsert(table: RemoteTable, rows: Row[], onConflict: string) {
    if (!rows.length) return;
    const { error } = await this.sb.from(table).upsert(rows, { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }

  async fetchUpdated(table: RemoteTable, userId: string, since: string | null) {
    const owner = OWNER_COLUMN[table] ?? "user_id";
    let q = this.sb.from(table).select("*").eq(owner, userId);
    if (since) q = q.gte("updated_at", since);
    const { data, error } = await q.limit(5000);
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []) as Row[];
  }
}

/** テスト・オフライン検証用のメモリ実装（複数端末で共有して使う） */
export class MemoryRemote implements RemoteStore {
  logs = new Map<string, Row>();
  tables = new Map<RemoteTable, Map<string, Row>>();
  private clock = 0;
  failNext = false;
  constructor(public uid: string | null = "user-1") {}

  private now() {
    this.clock += 1;
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000).toISOString();
  }
  private check() {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("network error");
    }
  }
  async userId() {
    return this.uid;
  }
  async insertLogs(userId: string, logs: ReviewLog[]) {
    this.check();
    for (const l of logs) if (!this.logs.has(l.id)) this.logs.set(l.id, { ...logToRow(userId, l), created_at: this.now() });
  }
  async fetchLogs(userId: string, cursor: string | null, limit: number) {
    const rows = [...this.logs.values()]
      .filter((r) => r.user_id === userId && (!cursor || String(r.created_at) >= cursor))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, limit);
    return { logs: rows.map(rowToLog), lastCreatedAt: rows.length ? String(rows[rows.length - 1].created_at) : null };
  }
  async upsert(table: RemoteTable, rows: Row[], onConflict: string) {
    this.check();
    const t = this.tables.get(table) ?? new Map<string, Row>();
    for (const r of rows) {
      const key = onConflict.split(",").map((c) => String(r[c.trim()])).join("|");
      t.set(key, { ...t.get(key), ...r });
    }
    this.tables.set(table, t);
  }
  async fetchUpdated(table: RemoteTable, userId: string, since: string | null) {
    const owner = OWNER_COLUMN[table] ?? "user_id";
    return [...(this.tables.get(table)?.values() ?? [])].filter(
      (r) => r[owner] === userId && (!since || String(r.updated_at ?? "") >= since),
    );
  }
}
