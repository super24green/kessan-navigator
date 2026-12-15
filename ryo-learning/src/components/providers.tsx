"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ContentBundle } from "@/lib/content/store";
import { loadContent } from "@/lib/content/store";
import { getDB, onChange, outboxCount, setSetting } from "@/lib/db/local";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/settings";
import { getSupabase } from "@/lib/supabase/client";
import { SupabaseRemote } from "@/lib/sync/remote";
import { syncNow, type SyncResult } from "@/lib/sync/engine";
import { isSupabaseConfigured } from "@/lib/config";
import type { SchedulerOptions } from "@/lib/learning/scheduler";

export interface SyncState {
  mode: "local" | "cloud";
  running: boolean;
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
  userEmail: string | null;
}

interface AppContextValue {
  content: ContentBundle | null;
  contentError: string | null;
  settings: AppSettings;
  settingsLoaded: boolean;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  scheduler: SchedulerOptions;
  sync: SyncState;
  runSync: () => Promise<SyncResult | null>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(AppContext);
  if (!v) throw new Error("useApp must be used inside <Providers>");
  return v;
}

async function readSettings(): Promise<AppSettings> {
  const db = await getDB();
  const rows = await db.getAll("settings");
  const s: AppSettings = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    if (r.key in s) (s as unknown as Record<string, unknown>)[r.key] = r.value;
  }
  s.notify = { ...DEFAULT_SETTINGS.notify, ...(s.notify ?? {}) };
  return s;
}

function applyTheme(theme: AppSettings["theme"]) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem("ryo-theme", theme);
  } catch {
    /* プライベートモード等 */
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#16151d" : "#f8f8fc");
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [content, setContent] = useState<ContentBundle | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [sync, setSync] = useState<SyncState>({
    mode: isSupabaseConfigured() ? "cloud" : "local",
    running: false,
    pending: 0,
    lastSyncAt: null,
    lastError: null,
    userEmail: null,
  });
  const syncing = useRef(false);

  // 教材
  useEffect(() => {
    const load = () =>
      loadContent()
        .then(setContent)
        .catch((e) => setContentError(e instanceof Error ? e.message : String(e)));
    load();
    return onChange((stores) => {
      if (stores.includes("terms") || stores.includes("questions")) load();
    });
  }, []);

  // 設定
  useEffect(() => {
    const load = () =>
      readSettings().then((s) => {
        setSettings(s);
        setSettingsLoaded(true);
        applyTheme(s.theme);
      });
    load();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMq = () => readSettings().then((s) => applyTheme(s.theme));
    mq.addEventListener("change", onMq);
    const off = onChange((stores) => stores.includes("settings") && load());
    return () => {
      off();
      mq.removeEventListener("change", onMq);
    };
  }, []);

  const updateSetting = useCallback(async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((s) => ({ ...s, [key]: value }));
    if (key === "theme") applyTheme(value as AppSettings["theme"]);
    await setSetting(key, value);
  }, []);

  const scheduler = useMemo<SchedulerOptions>(() => ({ retention: settings.retention }), [settings.retention]);

  const refreshSyncMeta = useCallback(async () => {
    const db = await getDB();
    const [pending, last, err] = await Promise.all([outboxCount(), db.get("settings", "sync.lastSyncAt"), db.get("settings", "sync.lastError")]);
    setSync((s) => ({ ...s, pending, lastSyncAt: (last?.value as string) ?? null, lastError: (err?.value as string) ?? null }));
  }, []);

  const runSync = useCallback(async () => {
    const sb = getSupabase();
    if (!sb || syncing.current) return null;
    syncing.current = true;
    setSync((s) => ({ ...s, running: true }));
    try {
      return await syncNow(new SupabaseRemote(sb), { schedulerOptions: scheduler, online: navigator.onLine });
    } finally {
      syncing.current = false;
      setSync((s) => ({ ...s, running: false }));
      refreshSyncMeta();
    }
  }, [scheduler, refreshSyncMeta]);

  // 同期：起動時・オンライン復帰時・画面復帰時・変更時（まとめて）・5分ごと
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 非同期で IndexedDB を読んでから反映する
    refreshSyncMeta();
    const sb = getSupabase();
    if (sb) {
      sb.auth.getSession().then(({ data }) => setSync((s) => ({ ...s, userEmail: data.session?.user.email ?? null })));
      const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setSync((s) => ({ ...s, userEmail: session?.user.email ?? null })));
      runSync();
      let timer: ReturnType<typeof setTimeout> | null = null;
      const off = onChange((stores) => {
        refreshSyncMeta();
        if (stores.includes("settings") && stores.length === 1) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(runSync, 3000);
      });
      const onOnline = () => runSync();
      const onVis = () => document.visibilityState === "visible" && runSync();
      window.addEventListener("online", onOnline);
      document.addEventListener("visibilitychange", onVis);
      const iv = setInterval(runSync, 5 * 60 * 1000);
      return () => {
        sub.subscription.unsubscribe();
        off();
        window.removeEventListener("online", onOnline);
        document.removeEventListener("visibilitychange", onVis);
        clearInterval(iv);
        if (timer) clearTimeout(timer);
      };
    }
    return onChange(() => refreshSyncMeta());
  }, [runSync, refreshSyncMeta]);

  // Service Worker（オフライン対応）
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production" && !location.search.includes("sw=1")) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((e) => console.warn("SW register failed", e));
  }, []);

  const value = useMemo(
    () => ({ content, contentError, settings, settingsLoaded, updateSetting, scheduler, sync, runSync }),
    [content, contentError, settings, settingsLoaded, updateSetting, scheduler, sync, runSync],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
