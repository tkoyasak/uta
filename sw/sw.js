// Built by sw/plugin.ts, which replaces the two placeholders below with the client build's files and
// a hash of their names.
const ASSETS = self.__ASSETS__;
const CACHE = `uta-${self.__VERSION__}`;
const SHELL = "/_shell";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([SHELL, ...ASSETS]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

// The network first, so a lapsed Access session meets the login page; the cached shell only when the
// network fails.
async function navigate(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const shell = await caches.match(SHELL, { cacheName: CACHE });
    if (shell === undefined) {
      throw error;
    }
    return shell;
  }
}

async function asset(request) {
  return (await caches.match(request, { cacheName: CACHE })) ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) {
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
  } else if (ASSETS.includes(new URL(request.url).pathname)) {
    event.respondWith(asset(request));
  }
});
