const CACHE = "secret-santa-shell-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon.svg"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => caches.match(request).then(cached => cached || caches.match("/"))));
});
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch { data = { body: event.data ? event.data.text() : "" }; }
  const title = typeof data.title === "string" ? data.title : "Secret Santa";
  const body = typeof data.body === "string" ? data.body : "لديك إشعار جديد.";
  const url = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/";
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/icons/icon.svg", badge: "/icons/icon.svg",
    tag: typeof data.tag === "string" ? data.tag : "secret-santa-notification",
    data: { url }, dir: "rtl", lang: "ar"
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const requested = event.notification.data && event.notification.data.url;
  const target = new URL(typeof requested === "string" && requested.startsWith("/") && !requested.startsWith("//") ? requested : "/", self.location.origin);
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async clients => {
    const existing = clients.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) {
      if (existing.url !== target.href && "navigate" in existing) await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
