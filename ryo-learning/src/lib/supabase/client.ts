"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, publicConfig } from "../config";

let client: SupabaseClient | null = null;

/** ブラウザ用 Supabase クライアント。未設定なら null（ローカルモード）。 */
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) client = createBrowserClient(publicConfig.supabaseUrl, publicConfig.supabaseAnonKey);
  return client;
}
