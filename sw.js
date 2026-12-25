// Първо търси нова версия в интернет. Без връзка, или ако тя е бавна, отваря запазената.
const CACHE = "trenirovki-v1";
const FILES = ["./", "index.html", "style.css", "app.js", "program.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png",
  "font-sofia-cyrillic.woff2", "font-sofia-latin.woff2",
  "font-sofia-condensed-cyrillic.woff2", "font-sofia-condensed-latin.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // Трие само старите версии на това приложение, не и кеша на други страници в същия домейн.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("trenirovki-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request.url, { cache: "no-cache" }).then(async (r) => {
      if (r.ok) await cache.put(e.request, r.clone());
      return r;
    });
    if (!saved) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    const slow = new Promise((ok) => setTimeout(() => ok(saved), 2500));
    return Promise.race([fresh.then((r) => (r.ok ? r : saved)).catch(() => saved), slow]);
  })());
});
