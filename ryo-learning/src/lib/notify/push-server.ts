import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { publicConfig } from "../config";
import { serverConfig } from "../server-config";

export function isPushConfigured() {
  const c = serverConfig();
  return Boolean(publicConfig.vapidPublicKey && c.vapidPrivateKey && c.vapidSubject);
}

let ready = false;
function setup() {
  if (ready) return;
  const c = serverConfig();
  setVapidDetails(c.vapidSubject, publicConfig.vapidPublicKey, c.vapidPrivateKey);
  ready = true;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** 送信。410/404（購読切れ）は "gone" を返し、呼び出し側で購読を削除する */
export async function sendPush(sub: PushTarget, payload: { title: string; body: string; url: string; tag?: string }): Promise<"ok" | "gone" | "error"> {
  setup();
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 3, urgency: "normal" });
    return "ok";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    return code === 404 || code === 410 ? "gone" : "error";
  }
}
