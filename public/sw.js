const CACHE_NAME = "myfinance-shell-v60";
const OFFLINE_URL = "/offline.html";

const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/assets/icons/favicon.svg",
  "/assets/icons/apple-touch-icon.png",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/logo.svg",
  "/assets/icons/logo.png",
  "/assets/vendor/fontawesome/css/all.min.css?v=7.3.1",
  "/assets/css/navbar.css",
  "/assets/css/design-system.css",
  "/assets/css/light-mode.css",
  "/assets/css/responsive.css",
  "/assets/css/pwa-install.css",
  "/js/api.js",
  "/js/utils.js",
  "/js/pwa.js",
  "/js/bankIcons.js",
  "/js/categoryIcons.js",
  "/js/datePicker.js",
];

// During a deploy the host may answer any URL with a temporary HTML page.
// Never keep that page in place of a CSS/JS/font/image file.
function isValidAssetResponse(url, response) {
  if (!response || !response.ok) return false;
  const type = String(response.headers.get("content-type") || "").toLowerCase();
  const path = new URL(url, self.location.origin).pathname;
  if (path.endsWith(".html")) return type.includes("text/html");
  return !type.includes("text/html");
}

async function precacheAssets() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    PRECACHE_ASSETS.map(async (asset) => {
      try {
        const response = await fetch(asset, { cache: "reload" });
        if (isValidAssetResponse(asset, response)) await cache.put(asset, response);
      } catch {
        // ignore: asset will be fetched on demand
      }
    })
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAssets().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && (key.startsWith("myfinance-") || key === "offline-precache"))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?|webmanifest)$/i.test(url.pathname) &&
    url.pathname !== "/config.js" &&
    url.pathname !== "/sw.js"
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never cache dynamic config, API endpoints, or cross-origin requests
  if (
    url.origin !== self.location.origin ||
    url.pathname === "/api" ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/config.js" ||
    url.pathname === "/config.json"
  ) {
    return;
  }

  // Navigation requests: Network-first with offline fallback
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cachedOffline = await caches.match(OFFLINE_URL);
        return cachedOffline || Response.error();
      })
    );
    return;
  }

  // Styles and scripts: Network-first so a new version shows at once; cache only when offline
  if (/\.(css|js)$/i.test(url.pathname) && isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const response = await fetch(req, { cache: "no-cache" });
          if (isValidAssetResponse(req.url, response)) {
            cache.put(req, response.clone()).catch(() => {});
            return response;
          }
          const retry = await fetch(req.url, { cache: "reload" });
          if (isValidAssetResponse(req.url, retry)) cache.put(req, retry.clone()).catch(() => {});
          return retry;
        } catch {
          const cached = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Other static local assets: Stale-While-Revalidate
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        let cached = await cache.match(req);
        if (cached && !isValidAssetResponse(req.url, cached)) {
          await cache.delete(req);
          cached = undefined;
        }

        const networkPromise = fetch(req)
          .then((response) => {
            if (isValidAssetResponse(req.url, response)) {
              cache.put(req, response.clone()).catch(() => {});
              return response;
            }
            // Wrong content (e.g. host placeholder page): retry bypassing caches
            return fetch(req.url, { cache: "reload" }).then((retry) => {
              if (isValidAssetResponse(req.url, retry)) cache.put(req, retry.clone()).catch(() => {});
              return retry;
            });
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});

/* ===============================
   WEB PUSH
================================ */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "MyFinance";
  const options = {
    body: data.body || "",
    icon: "/assets/icons/icon-192.png",
    badge: "/assets/icons/icon-64.png",
    tag: data.tag || undefined,
    renotify: false,
    data: { url: data.url || "dashboard.html" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "dashboard.html", self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        if ("navigate" in existing) await existing.navigate(target.href).catch(() => {});
        return;
      }
      await self.clients.openWindow(target.href);
    })()
  );
});

// O navegador pode trocar a assinatura (expirou ou foi renovada): avisa o servidor.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      clients.forEach((client) => client.postMessage({ type: "PUSH_SUBSCRIPTION_CHANGED" }));
    })()
  );
});
