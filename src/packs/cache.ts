// A shelf in the storage that the browser has for web pages. The service worker reads the packs from the same place.

import type { Shelf } from "./keep.ts";

/** The name of the storage. src/worker/worker.ts uses the same name. */
const NAME = "packs";

export class CacheShelf implements Shelf {
  /** The address of the folder with the packs. */
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  async names(): Promise<string[]> {
    const requests = await (await caches.open(NAME)).keys();
    return requests.filter((r) => r.url.startsWith(this.#folder)).map((r) => r.url.slice(this.#folder.length));
  }

  async get(name: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const response = await (await caches.open(NAME)).match(this.#folder + name);
    return response && new Uint8Array(await response.arrayBuffer());
  }

  async put(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const type = name.endsWith(".json") ? "application/json" : "application/zip";
    await (await caches.open(NAME)).put(
      this.#folder + name,
      new Response(bytes, { headers: { "Content-Type": type } }),
    );
  }

  async remove(name: string): Promise<void> {
    await (await caches.open(NAME)).delete(this.#folder + name);
  }
}
