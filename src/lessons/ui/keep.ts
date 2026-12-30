// Put the files of a unit on the device, so that the lesson opens with no network. src/worker/lessons.ts reads them.

/** The name of the storage. The worker has the same one. */
const CACHE = "lessons";

/** The result is `true` when all files are on the device and the worker can answer from them. */
export async function keep(files: readonly string[]): Promise<boolean> {
  try {
    if (!("serviceWorker" in navigator) || !("caches" in globalThis)) return false;
    await navigator.serviceWorker.register("/learn/sw.js", { scope: "/learn/" });
    const cache = await caches.open(CACHE);
    const paths = async () => (await cache.keys()).map((r) => new URL(r.url).pathname);
    const have = new Set(await paths());
    // The page has no hash in its name, so the device takes it again each time.
    await cache.add(new Request(location.pathname, { cache: "no-cache" }));
    for (const file of files) if (!have.has(file)) await cache.add(file);
    // Each page names all its files. A file that no page names belongs to an old version.
    const all = await paths();
    const pages = await Promise.all(
      all.filter((f) => f.endsWith("/")).map(async (f) => (await (await cache.match(f))?.text()) ?? ""),
    );
    const isOld = (f: string) => !f.endsWith("/") && !pages.some((text) => text.includes(f.slice("/lessons/".length)));
    await Promise.all(all.filter(isOld).map((f) => cache.delete(f)));
    return true;
  } catch {
    // No network, no place on the device, or a private window. The lesson works, but only with a network.
    return false;
  }
}
