import "server-only";
import { getAdminSupabase } from "../supabase/server";

const memory = new Map<string, { windowStart: number; count: number }>();

/**
 * 固定ウィンドウのレート制限。Supabase（サービスロール）があればDBで全インスタンス共通に数え、
 * なければプロセス内メモリで数える（ローカル開発・単一インスタンス向け）。
 */
export async function checkRateLimit(bucket: string, limit: number, windowSec: number): Promise<boolean> {
  const admin = getAdminSupabase();
  if (admin) {
    const { data, error } = await admin.rpc("check_rate_limit", { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSec });
    if (!error) return Boolean(data);
    // DB障害時はメモリにフォールバック（制限を外さない）
  }
  const now = Date.now();
  const ws = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  const cur = memory.get(bucket);
  if (!cur || cur.windowStart !== ws) {
    memory.set(bucket, { windowStart: ws, count: 1 });
    if (memory.size > 10_000) for (const [k, v] of memory) if (v.windowStart < ws) memory.delete(k);
    return true;
  }
  cur.count++;
  return cur.count <= limit;
}

/** テスト用 */
export function resetMemoryRateLimit() {
  memory.clear();
}
