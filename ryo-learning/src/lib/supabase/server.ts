import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, publicConfig } from "../config";
import { serverConfig } from "../server-config";

/** Route Handler / Server Component 用。ユーザーのセッション（Cookie）で RLS が効く。 */
export async function getServerSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) return null;
  const store = await cookies();
  return createServerClient(publicConfig.supabaseUrl, publicConfig.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options);
        } catch {
          // Server Component からは Cookie を書けない（proxy が更新する）
        }
      },
    },
  });
}

/** 認証済みユーザーID（JWT を検証して取得）。未ログインなら null。 */
export async function getUserId(sb: SupabaseClient | null): Promise<string | null> {
  if (!sb) return null;
  const { data } = await sb.auth.getClaims();
  const sub = data?.claims?.sub;
  return typeof sub === "string" ? sub : null;
}

/** cron・アカウント削除などの管理処理専用（RLSをバイパス）。絶対にブラウザへ渡さない。 */
export function getAdminSupabase(): SupabaseClient | null {
  const key = serverConfig().serviceRoleKey;
  if (!isSupabaseConfigured() || !key) return null;
  return createClient(publicConfig.supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
