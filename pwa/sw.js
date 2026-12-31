// Offline support. The build puts `FILES`, every file of the game with a hash of
// its content, above this code. A file is downloaded again only when it changes.
/* global FILES */

const CACHE = "fighter-operation";
// What the menu needs to open. Models and sounds are kept as the game asks for them.
const SHELL = Object.keys(FILES).filter((path) => path === "/index.html" || /^\/(assets|icons)\/|manifest/.test(path));

const keyFor = (path) => `${path}?h=${FILES[path]}`;

const keep = async (path) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(keyFor(path));
  if (hit) return hit;
  // The host redirects /index.html to /, and a redirected page can't be served later.
  const response = await fetch(path === "/index.html" ? "/" : path, { cache: "no-cache" });
  if (response.status === 200) await cache.put(keyFor(path), response.clone());
  return response;
};

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all(SHELL.map(keep)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const current = new Set(Object.keys(FILES).map((path) => new URL(keyFor(path), self.location.origin).href));
      const cache = await caches.open(CACHE);
      for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
      await self.clients.claim();
    })()
  );
});

// The installed app asks for everything, so that a whole mission works offline.
self.addEventListener("message", (event) => {
  if (event.data !== "download-all") return;
  event.waitUntil(
    (async () => {
      for (const path of Object.keys(FILES)) await keep(path).catch(() => {});
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // The network first, so a new version shows up at once.
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(keyFor("/index.html"))) ?? Response.error();
      })
    );
  } else if (FILES[url.pathname] && !request.headers.has("range")) {
    event.respondWith(keep(url.pathname));
  }
});
