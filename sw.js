// 영웅이노트 service worker: receives shares from other apps (Android share sheet).
// v2: app icon shortcuts (manifest "shortcuts").
// v3: 아침 알림 (web push from .github/workflows/morning-push.yml).
// v4: tapping the notification opens home at 오늘 할 일.
const SHARE_CACHE = "yw-share";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "POST" || !url.pathname.endsWith("/share-target")) return;
  e.respondWith((async () => {
    const scope = self.registration.scope;
    try {
      const fd = await e.request.formData();
      const c = await caches.open(SHARE_CACHE);
      for (const k of await c.keys()) await c.delete(k);
      const meta = { title: String(fd.get("title") || ""), text: String(fd.get("text") || ""), url: String(fd.get("url") || ""), files: [], at: Date.now() };
      let i = 0;
      for (const f of fd.getAll("media")) {
        if (!f || typeof f === "string" || !f.size) continue;
        const key = new URL(`shared/${i++}`, scope).href;
        await c.put(key, new Response(f, { headers: { "content-type": f.type || "application/octet-stream" } }));
        meta.files.push({ key, type: f.type || "", name: f.name || "" });
      }
      await c.put(new URL("shared/meta", scope).href, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
    } catch (err) {}
    return Response.redirect(new URL("./?share=1", scope).href, 303);
  })());
});

// 아침 알림: the payload is { title, body, tag, url } (scripts/morning-push.mjs).
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "영웅이노트", {
    body: d.body || "", tag: d.tag || "yw-today", renotify: true,
    icon: "icon-192.png", badge: "icon-192.png", data: { url: d.url || "./?go=todo" },
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  // Opens home at 오늘 할 일: an open app is told to go there, otherwise it starts with ?go=todo.
  const url = new URL((e.notification.data && e.notification.data.url) || "./?go=todo", self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const w = wins.find(c => c.url.startsWith(self.registration.scope));
    if (w) { w.postMessage({ go: "todo" }); return w.focus(); }
    return self.clients.openWindow(url);
  })());
});
