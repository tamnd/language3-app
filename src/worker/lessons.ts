// The service worker of the online lessons. It answers from the device when there is no network. docs/lessons.md
// describes the rules. The page itself puts the files of a unit on the device: src/lessons/ui/keep.ts.

declare const self: ServiceWorkerGlobalScope;

const CACHE = "lessons";

self.addEventListener("install", () => void self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  const kept = () => caches.match(pathname, { cacheName: CACHE, ignoreVary: true });
  if (request.mode === "navigate") {
    // A page has no hash in its name, so the network comes first.
    if (!/^\/learn\/[\w-]+\/[\w-]+\/\d+\/$/.test(pathname)) return;
    event.respondWith(fetch(request).catch(async () => (await kept()) ?? Response.error()));
  } else if (/^\/lessons\/.*\.\w{8,10}\.\w+$/.test(pathname)) {
    // A file with a hash in its name never changes.
    event.respondWith(kept().then((found) => found ?? fetch(request)));
  }
});

export {};
