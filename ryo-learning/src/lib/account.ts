"use client";
import { getSupabase } from "./supabase/client";
import { wipeLocal } from "./backup";
import { PUSH_FLAG } from "@/components/local-notifier";

/** ログアウト。共有端末を想定し、既定でこの端末の学習データも消す */
export async function signOut(opts: { wipe: boolean }) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
      await sub.unsubscribe().catch(() => undefined);
    }
    reg?.active?.postMessage("clearPages");
  } catch {
    /* 通知未使用 */
  }
  localStorage.removeItem(PUSH_FLAG);
  await getSupabase()?.auth.signOut();
  if (opts.wipe) await wipeLocal();
}
