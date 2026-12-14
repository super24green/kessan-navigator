/**
 * この端末で Web Push 通知が使えるかを判定する（ブラウザ専用）。
 * iOS/iPadOS は 16.4 以降で、かつ「ホーム画面に追加」したアプリから開いた場合のみ使える。
 */
export type PushSupport =
  | { ok: true }
  | { ok: false; reason: "ios_old" | "ios_not_installed" | "no_api" | "denied" | "insecure" | "not_configured" | "local_mode"; message: string };

export interface EnvInfo {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasNotification: boolean;
  hasPushManager: boolean;
  hasServiceWorker: boolean;
  permission: NotificationPermission | "unsupported";
  secure: boolean;
  vapidConfigured: boolean;
  cloud: boolean;
}

export function iosVersion(ua: string, maxTouchPoints = 0): number | null {
  const m = ua.match(/OS (\d+)[_.](\d+)/);
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (!isIOS) return null;
  if (m) return Number(m[1]) + Number(m[2]) / 100;
  const v = ua.match(/Version\/(\d+)\.(\d+)/); // iPadOS のデスクトップ表示
  return v ? Number(v[1]) + Number(v[2]) / 100 : 0;
}

export function checkPushSupport(env: EnvInfo): PushSupport {
  if (!env.secure) return { ok: false, reason: "insecure", message: "通知には HTTPS 接続が必要です。" };
  const ios = iosVersion(env.userAgent, env.maxTouchPoints);
  if (ios !== null) {
    if (ios < 16.04) return { ok: false, reason: "ios_old", message: "iOS 16.4 以降で通知が使えます。iOS を更新するか、カレンダー登録をお使いください。" };
    if (!env.standalone) return { ok: false, reason: "ios_not_installed", message: "iPhone では Safari の共有ボタン →「ホーム画面に追加」で追加したアプリから開くと通知を有効にできます。" };
  }
  if (!env.hasNotification || !env.hasServiceWorker || !env.hasPushManager) return { ok: false, reason: "no_api", message: "このブラウザはプッシュ通知に対応していません。カレンダー登録をお使いください。" };
  if (env.permission === "denied") return { ok: false, reason: "denied", message: "通知がブロックされています。端末の設定でこのアプリの通知を許可してください。" };
  if (!env.cloud) return { ok: false, reason: "local_mode", message: "ローカルモードではサーバーから通知を送れません。アプリを開いている間のみ通知します。" };
  if (!env.vapidConfigured) return { ok: false, reason: "not_configured", message: "サーバーの通知設定（VAPID鍵）が未設定です。アプリを開いている間のみ通知します。" };
  return { ok: true };
}

export function readEnv(cloud: boolean, vapidConfigured: boolean): EnvInfo {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true,
    hasNotification: "Notification" in window,
    hasPushManager: "PushManager" in window,
    hasServiceWorker: "serviceWorker" in navigator,
    permission: "Notification" in window ? Notification.permission : "unsupported",
    secure: window.isSecureContext,
    vapidConfigured,
    cloud,
  };
}

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
