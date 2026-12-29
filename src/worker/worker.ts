// The service worker. It answers the browser from the device, so that the app opens with no network.
// docs/offline.md describes the rules.

declare const self: ServiceWorkerGlobalScope;

// scripts/build.mjs writes these three values.
/** The page. */
declare const PAGE: string;
/** The other files of the app, and the hash of each. */
declare const FILES: readonly (readonly [name: string, integrity: string])[];
/** A hash of the page and of the files. */
declare const VERSION: string;

const APP = `app-${VERSION}`;
/** The name of the storage in src/packs/cache.ts. */
const PACKS = "packs";
const { scope } = self.registration;

// The browser stops the installation when a file has another hash. So two versions of the app never mix.
self.addEventListener("install", (event) => {
  const files = FILES.map(([name, integrity]) => new Request(scope + name, { integrity, cache: "no-cache" }));
  event.waitUntil(caches.open(APP).then((cache) => cache.addAll(files)));
});

// The browser starts a new version only when no page of the old version is open. This worker does not call
// `skipWaiting`, because that call would change the files of a lesson that is open.
self.addEventListener("activate", (event) => {
  const old = (name: string) => name.startsWith("app-") && name !== APP;
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter(old).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const [address = ""] = request.url.split(/[?#]/);
  if (request.method !== "GET" || !address.startsWith(scope)) return;
  const name = address.slice(scope.length);
  if (request.mode === "navigate") {
    if (name !== "" && name !== "index.html") return;
    event.respondWith(new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    return;
  }
  const isPack = name.startsWith("packs/");
  // The app asks for a new pack with another value of `cache`. The answer must come from the network.
  if (isPack && request.cache !== "default") return;
  const kept = caches.match(address, { cacheName: isPack ? PACKS : APP, ignoreVary: true });
  event.respondWith(kept.then((response) => response ?? fetch(request)));
});
