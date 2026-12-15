import { getDB, getSetting, markLogsSynced, mergeRemoteLogs, notifyChange, peekOutbox, removeOutbox, setSetting } from "../db/local";
import type { AiConversation, Bookmark, ContentReview, ContentVersion, LearningSession, StoredQuestion, StoredTerm } from "../db/schema";
import type { Question, Term } from "../content/types";
import type { SchedulerOptions } from "../learning/scheduler";
import type { RemoteStore, Row } from "./remote";

/** 端末間で同期する設定キー（端末固有の値は含めない） */
export const SYNCED_SETTING_KEYS = ["dailyGoal", "theme", "retention", "fiscalYearView", "studyCategories", "notify", "furigana", "customReadings"] as const;

export interface SyncResult {
  ok: boolean;
  pushed: number;
  pulledLogs: number;
  pulledRows: number;
  error?: string;
  skipped?: "offline" | "signed_out";
}

const LOG_CURSOR = "sync.logCursor";
const ROW_CURSOR = "sync.rowCursor";
/** サーバー時刻のずれ・同時書き込みを考慮し、少し前から取り直す（重複は ID で除外される） */
const OVERLAP_MS = 5 * 60 * 1000;

const minus = (iso: string, ms: number) => new Date(new Date(iso).getTime() - ms).toISOString();
const newer = (a?: string | null, b?: string | null) => !b || (!!a && a > b);

// ---------- ローカル → リモート行への変換 ----------
function sessionRow(uid: string, s: LearningSession): Row {
  return {
    id: s.id, user_id: uid, started_at: s.startedAt, ended_at: s.endedAt, items: s.items, position: s.position,
    answered: s.answered, correct: s.correct, duration_ms: Math.round(s.durationMs), mode: s.mode, status: s.status, updated_at: s.updatedAt,
  };
}
function termRow(uid: string, t: StoredTerm): Row {
  return {
    key: t.id, owner_id: uid, category_id: t.category, term: t.term, reading: t.reading, summary: t.summary, detail: t.detail,
    purpose: t.purpose, example: t.example, usage: t.usage, pitfalls: t.pitfalls, related: t.related, sources: t.sources,
    fiscal_year: t.fiscalYear, fiscal_year_kind: t.fiscalYearKind ?? null, valid_until: t.validUntil ?? null, previous: t.previous ?? null,
    last_verified: t.lastVerified, level: t.level, status: t.status, custom: true, version: t.version ?? 1, deleted: !!t.deleted, updated_at: t.updatedAt,
  };
}
const QUESTION_COMMON = new Set(["id", "termId", "category", "type", "level", "prompt", "explanation", "status", "fiscalYear", "custom", "version", "deleted", "updatedAt", "synced"]);
function questionRow(uid: string, q: StoredQuestion): Row {
  const payload = Object.fromEntries(Object.entries(q).filter(([k]) => !QUESTION_COMMON.has(k)));
  return {
    key: q.id, owner_id: uid, term_key: q.termId, category_id: q.category, type: q.type, level: q.level, prompt: q.prompt,
    explanation: q.explanation, payload, status: q.status ?? null, fiscal_year: q.fiscalYear ?? null, custom: true,
    version: q.version ?? 1, deleted: !!q.deleted, updated_at: q.updatedAt,
  };
}
function reviewRow(uid: string, r: ContentReview): Row {
  return {
    id: r.id, user_id: uid, kind: r.kind, title: r.title, status: r.status, terms: r.terms, questions: r.questions, notes: r.notes,
    affected_term_keys: r.affectedTermIds ?? [], source_url: r.sourceUrl ?? null, created_at: r.createdAt, decided_at: r.decidedAt ?? null, updated_at: r.updatedAt,
  };
}
function versionRow(uid: string, v: ContentVersion): Row {
  return { id: v.id, user_id: uid, entity_type: v.entityType, entity_key: v.entityId, version: v.version, snapshot: v.snapshot, reason: v.reason, changed_at: v.changedAt };
}
function conversationRow(uid: string, c: AiConversation): Row {
  return { id: c.id, user_id: uid, term_key: c.termId, title: c.title, messages: c.messages, updated_at: c.updatedAt };
}

// ---------- リモート行 → ローカル ----------
const s = (v: unknown) => (v == null ? null : String(v));
function rowSession(r: Row): LearningSession {
  return {
    id: String(r.id), startedAt: iso(r.started_at)!, endedAt: iso(r.ended_at), items: (r.items as string[]) ?? [], position: Number(r.position ?? 0),
    answered: Number(r.answered ?? 0), correct: Number(r.correct ?? 0), durationMs: Number(r.duration_ms ?? 0), mode: String(r.mode ?? "auto"),
    status: r.status as LearningSession["status"], updatedAt: iso(r.updated_at)!, synced: 1,
  };
}
function rowTerm(r: Row): StoredTerm {
  return {
    id: String(r.key), category: r.category_id as Term["category"], term: String(r.term), reading: String(r.reading), summary: String(r.summary),
    detail: String(r.detail), purpose: String(r.purpose), example: String(r.example), usage: String(r.usage), related: (r.related as string[]) ?? [],
    pitfalls: String(r.pitfalls), sources: (r.sources as Term["sources"]) ?? [], fiscalYear: r.fiscal_year == null ? null : Number(r.fiscal_year),
    fiscalYearKind: (r.fiscal_year_kind as Term["fiscalYearKind"]) ?? undefined, validUntil: s(r.valid_until) ?? undefined,
    previous: (r.previous as Term["previous"]) ?? undefined, lastVerified: String(r.last_verified).slice(0, 10), level: Number(r.level) as Term["level"],
    status: r.status as Term["status"], custom: true, version: Number(r.version ?? 1), deleted: Boolean(r.deleted), updatedAt: iso(r.updated_at)!, synced: 1,
  };
}
function rowQuestion(r: Row): StoredQuestion {
  return {
    ...((r.payload as object) ?? {}),
    id: String(r.key), termId: String(r.term_key), category: r.category_id, type: r.type, level: Number(r.level), prompt: String(r.prompt),
    explanation: String(r.explanation), status: (r.status as Term["status"]) ?? undefined, fiscalYear: r.fiscal_year == null ? undefined : Number(r.fiscal_year),
    custom: true, version: Number(r.version ?? 1), deleted: Boolean(r.deleted), updatedAt: iso(r.updated_at)!, synced: 1,
  } as unknown as StoredQuestion;
}
function rowReview(r: Row): ContentReview {
  return {
    id: String(r.id), kind: r.kind as ContentReview["kind"], title: String(r.title), status: r.status as ContentReview["status"],
    terms: (r.terms as Term[]) ?? [], questions: (r.questions as Question[]) ?? [], notes: (r.notes as string[]) ?? [],
    affectedTermIds: (r.affected_term_keys as string[]) ?? [], sourceUrl: s(r.source_url) ?? undefined, createdAt: iso(r.created_at)!,
    decidedAt: iso(r.decided_at), updatedAt: iso(r.updated_at)!, synced: 1,
  };
}
function rowConversation(r: Row): AiConversation {
  return { id: String(r.id), termId: s(r.term_key), title: String(r.title ?? ""), messages: (r.messages as AiConversation["messages"]) ?? [], updatedAt: iso(r.updated_at)!, synced: 1 };
}
function iso(v: unknown): string | null {
  return v == null ? null : new Date(String(v)).toISOString();
}

/**
 * 同期エンジン。
 * - 送信：outbox を順に送る。失敗したものはキューに残り、次回再送（冪等なので重複しない）
 * - 受信：学習ログは和集合（ID重複は無視）→ カード状態をログ再生で再計算するため競合しない
 *         設定・お気に入り・教材などは updatedAt が新しい方を採用（Last-Write-Wins）
 */
export async function syncNow(remote: RemoteStore, opts: { schedulerOptions?: SchedulerOptions; online?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { ok: false, pushed: 0, pulledLogs: 0, pulledRows: 0 };
  if (opts.online === false) return { ...result, skipped: "offline" };
  const uid = await remote.userId();
  if (!uid) return { ...result, skipped: "signed_out" };
  try {
    result.pushed = await push(remote, uid);
    const pulled = await pull(remote, uid, opts.schedulerOptions);
    result.pulledLogs = pulled.logs;
    result.pulledRows = pulled.rows;
    await setSetting("sync.lastSyncAt", new Date().toISOString(), { sync: false });
    await setSetting("sync.lastError", null, { sync: false });
    result.ok = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    await setSetting("sync.lastError", result.error, { sync: false });
  }
  notifyChange(["settings"]);
  return result;
}

async function push(remote: RemoteStore, uid: string): Promise<number> {
  const db = await getDB();
  let total = 0;
  for (;;) {
    const items = await peekOutbox(500);
    if (!items.length) break;
    const byTable = new Map<string, { seq: number; key: string }[]>();
    for (const it of items) byTable.set(it.table, [...(byTable.get(it.table) ?? []), { seq: it.seq!, key: it.key }]);

    for (const [table, list] of byTable) {
      const keys = [...new Set(list.map((l) => l.key))];
      switch (table) {
        case "review_logs": {
          const logs = (await Promise.all(keys.map((k) => db.get("logs", k)))).filter((l) => !!l);
          await remote.insertLogs(uid, logs);
          await markLogsSynced(logs.map((l) => l.id));
          // サーバー側の通知（復習数）用にスケジュールも送る
          const qids = [...new Set(logs.map((l) => l.questionId))];
          const cards = (await Promise.all(qids.map((q) => db.get("cards", q)))).filter((c) => !!c);
          await remote.upsert(
            "review_schedules",
            cards.map((c) => ({
              user_id: uid, question_key: c.questionId, due: c.due, stability: c.stability, difficulty: c.difficulty, scheduled_days: c.scheduledDays,
              learning_steps: c.learningSteps, reps: c.reps, lapses: c.lapses, state: c.state, last_review: c.lastReview, last_log_id: c.lastLogId, updated_at: c.updatedAt,
            })),
            "user_id,question_key",
          );
          break;
        }
        case "learning_sessions": {
          const rows = (await Promise.all(keys.map((k) => db.get("sessions", k)))).filter((x) => !!x);
          await remote.upsert("learning_sessions", rows.map((r) => sessionRow(uid, r)), "id");
          break;
        }
        case "bookmarks": {
          const rows = (await Promise.all(keys.map((k) => db.get("bookmarks", k)))).filter((x): x is Bookmark => !!x);
          await remote.upsert(
            "bookmarks",
            rows.map((b) => ({ user_id: uid, term_key: b.termId, deleted: b.deleted, created_at: b.createdAt, updated_at: b.updatedAt })),
            "user_id,term_key",
          );
          break;
        }
        case "terms": {
          const rows = (await Promise.all(keys.map((k) => db.get("terms", k)))).filter((x) => !!x);
          await remote.upsert("terms", rows.map((t) => termRow(uid, t)), "owner_id,key");
          await pushVersions(remote, uid, keys);
          break;
        }
        case "questions": {
          const rows = (await Promise.all(keys.map((k) => db.get("questions", k)))).filter((x) => !!x);
          await remote.upsert("questions", rows.map((q) => questionRow(uid, q)), "owner_id,key");
          await pushVersions(remote, uid, keys);
          break;
        }
        case "content_reviews": {
          const rows = (await Promise.all(keys.map((k) => db.get("reviews", k)))).filter((x) => !!x);
          await remote.upsert("content_reviews", rows.map((r) => reviewRow(uid, r)), "user_id,id");
          break;
        }
        case "ai_conversations": {
          const rows = (await Promise.all(keys.map((k) => db.get("conversations", k)))).filter((x) => !!x);
          await remote.upsert("ai_conversations", rows.map((c) => conversationRow(uid, c)), "id");
          break;
        }
        case "settings":
          await pushSettings(remote, uid);
          break;
        default:
          break; // 未知のテーブルは捨てる（古い版のキュー）
      }
      await removeOutbox(list.map((l) => l.seq));
      total += list.length;
    }
  }
  return total;
}

async function pushVersions(remote: RemoteStore, uid: string, entityIds: string[]) {
  const db = await getDB();
  const versions = (await Promise.all(entityIds.map((id) => db.getAllFromIndex("versions", "entityId", id)))).flat();
  if (versions.length) await remote.upsert("content_versions", versions.map((v) => versionRow(uid, v)), "user_id,id");
}

async function localSyncedSettings() {
  const db = await getDB();
  const out: Record<string, { value: unknown; updatedAt: string }> = {};
  for (const k of SYNCED_SETTING_KEYS) {
    const row = await db.get("settings", k);
    if (row) out[k] = { value: row.value, updatedAt: row.updatedAt };
  }
  return out;
}

async function pushSettings(remote: RemoteStore, uid: string) {
  const [remoteRow] = await remote.fetchUpdated("user_settings", uid, null);
  const merged: Record<string, { value: unknown; updatedAt: string }> = { ...((remoteRow?.settings as object) ?? {}) };
  for (const [k, v] of Object.entries(await localSyncedSettings())) if (newer(v.updatedAt, merged[k]?.updatedAt)) merged[k] = v;
  const goal = Number(merged.dailyGoal?.value ?? 10);
  const theme = String(merged.theme?.value ?? "system");
  const retention = Number(merged.retention?.value ?? 0.9);
  await remote.upsert(
    "user_settings",
    [{
      user_id: uid, settings: merged, updated_at: new Date().toISOString(),
      daily_goal: Number.isFinite(goal) ? Math.min(200, Math.max(1, goal)) : 10,
      theme: ["system", "light", "dark"].includes(theme) ? theme : "system",
      retention: Number.isFinite(retention) ? Math.min(0.97, Math.max(0.8, retention)) : 0.9,
    }],
    "user_id",
  );
}

async function pull(remote: RemoteStore, uid: string, schedulerOptions?: SchedulerOptions) {
  const db = await getDB();
  let logs = 0;
  let cursor = await getSetting<string | null>(LOG_CURSOR, null);
  for (let page = 0; page < 50; page++) {
    const res = await remote.fetchLogs(uid, cursor ? minus(cursor, OVERLAP_MS) : null, 1000);
    logs += await mergeRemoteLogs(res.logs, schedulerOptions);
    if (!res.lastCreatedAt || res.lastCreatedAt === cursor || res.logs.length < 1000) {
      if (res.lastCreatedAt) cursor = res.lastCreatedAt;
      break;
    }
    cursor = res.lastCreatedAt;
  }
  if (cursor) await setSetting(LOG_CURSOR, cursor, { sync: false });

  const since0 = await getSetting<string | null>(ROW_CURSOR, null);
  const since = since0 ? minus(since0, OVERLAP_MS) : null;
  const startedAt = new Date().toISOString();
  let rows = 0;

  for (const r of await remote.fetchUpdated("learning_sessions", uid, since)) {
    const remoteS = rowSession(r);
    const local = await db.get("sessions", remoteS.id);
    if (!local || newer(remoteS.updatedAt, local.updatedAt)) {
      await db.put("sessions", remoteS);
      rows++;
    }
  }
  for (const r of await remote.fetchUpdated("bookmarks", uid, since)) {
    const b: Bookmark = { termId: String(r.term_key), deleted: Boolean(r.deleted), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!, synced: 1 };
    const local = await db.get("bookmarks", b.termId);
    if (!local || newer(b.updatedAt, local.updatedAt)) {
      await db.put("bookmarks", b);
      rows++;
    }
  }
  for (const r of await remote.fetchUpdated("terms", uid, since)) {
    const t = rowTerm(r);
    const local = await db.get("terms", t.id);
    if (!local || newer(t.updatedAt, local.updatedAt)) {
      await db.put("terms", t);
      rows++;
    }
  }
  for (const r of await remote.fetchUpdated("questions", uid, since)) {
    const q = rowQuestion(r);
    const local = await db.get("questions", q.id);
    if (!local || newer(q.updatedAt, local.updatedAt)) {
      await db.put("questions", q);
      rows++;
    }
  }
  for (const r of await remote.fetchUpdated("content_reviews", uid, since)) {
    const v = rowReview(r);
    const local = await db.get("reviews", v.id);
    if (!local || newer(v.updatedAt, local.updatedAt)) {
      await db.put("reviews", v);
      rows++;
    }
  }
  for (const r of await remote.fetchUpdated("ai_conversations", uid, since)) {
    const c = rowConversation(r);
    const local = await db.get("conversations", c.id);
    if (!local || newer(c.updatedAt, local.updatedAt)) {
      await db.put("conversations", c);
      rows++;
    }
  }
  const [settingsRow] = await remote.fetchUpdated("user_settings", uid, null);
  const remoteSettings = (settingsRow?.settings as Record<string, { value: unknown; updatedAt: string }>) ?? {};
  for (const k of SYNCED_SETTING_KEYS) {
    const rv = remoteSettings[k];
    if (!rv) continue;
    const local = await db.get("settings", k);
    if (!local || newer(rv.updatedAt, local.updatedAt)) {
      await db.put("settings", { key: k, value: rv.value, updatedAt: rv.updatedAt });
      rows++;
    }
  }
  await setSetting(ROW_CURSOR, startedAt, { sync: false });
  if (rows) notifyChange(["sessions", "bookmarks", "terms", "questions", "reviews", "conversations", "settings"]);
  return { logs, rows };
}
