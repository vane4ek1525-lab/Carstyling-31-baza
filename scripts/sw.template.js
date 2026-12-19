/* Сервис-воркер CARSTYLING 31: офлайн-работа и обновление при наличии сети. */
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const SHELL = "cs31-shell-" + VERSION;
const RUNTIME = "cs31-runtime";

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("cs31-shell-") && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function indexUrl() {
  return new URL("./index.html", self.registration.scope).href;
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // API GitHub не кэшируем: за данные отвечает само приложение
  if (url.hostname === "api.github.com") return;

  // Страница: сначала сеть (чтобы получать обновления), без сети берём копию
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(SHELL).then(c => c.put(indexUrl(), copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match(indexUrl()).then(r => r || caches.match(req, { ignoreSearch: true })))
    );
    return;
  }

  // Файлы приложения (с хэшами в именах): сначала кэш
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then(c => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        });
      })
    );
    return;
  }

  // Шрифты и логотипы марок: из кэша, в фоне обновляем
  event.respondWith(
    caches.open(RUNTIME).then(cache =>
      cache.match(req).then(hit => {
        const network = fetch(req)
          .then(res => {
            if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone()).catch(() => undefined);
            return res;
          })
          .catch(() => hit);
        return hit || network;
      })
    )
  );
});
