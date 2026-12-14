/* RYO LEARNING Service Worker：オフライン対応・プッシュ通知 */
const VERSION = "ryo-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon.svg"];
const APP_PAGES = ["/", "/study", "/study/run", "/dictionary", "/stats", "/map", "/news", "/drill", "/practice", "/more", "/settings", "/manage"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const s = await caches.open(STATIC);
      await s.addAll(PRECACHE);
      // 主要画面も先に保存（未ログイン時のリダイレクト等は保存しない）
      const p = await caches.open(PAGES);
      await Promise.all(
        APP_PAGES.map(async (url) => {
          try {
            const res = await fetch(url, { credentials: "same-origin" });
            if (res.ok && !res.redirected) await p.put(url, res);
          } catch {
            /* オフライン時は無視 */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
  if (event.data === "clearPages") event.waitUntil(caches.delete(PAGES)); // ログアウト時
});

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  const url = new URL(request.url);
  const key = url.pathname; // クエリは無視して画面単位で保存
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected && res.type === "basic") cache.put(key, res.clone());
    return res;
  } catch {
    return (await cache.match(key)) || (await cache.match("/")) || (await caches.match("/offline")) || Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) (await caches.open(STATIC)).put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  const net = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit || Response.error());
  return hit || net;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase 等の外部通信は触らない
  if (url.pathname.startsWith("/api/")) return; // API は常にネットワーク（アプリ側でキャッシュ）
  if (url.pathname === "/sw.js") return;
  if (request.mode === "navigate") return event.respondWith(networkFirstPage(request));
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(cacheFirst(request));
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) {
    // 画面遷移用データ：オンラインなら最新、オフラインなら保存分
    return event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) caches.open(PAGES).then((c) => c.put(request, res.clone()));
          return res;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
  }
  event.respondWith(staleWhileRevalidate(request));
});

// ---- プッシュ通知 ----
self.addEventListener("push", (event) => {
  let data = { title: "RYO LEARNING", body: "学習の時間です。", url: "/" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    /* テキストのみの通知 */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "ryo",
      data: { url: data.url },
      lang: "ja",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || "/";
  const target = new URL(raw, self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin + "/"; // 外部URLは開かない
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          await c.focus();
          if ("navigate" in c) return c.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
