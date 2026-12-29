/// <reference lib="dom" />
import type { Event } from "./event.ts";
import type { Store } from "./journal.ts";

const done = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

/** The log in the IndexedDB of a browser. */
export class IndexedDbStore implements Store {
  readonly #db: Promise<IDBDatabase>;

  constructor(name = "progress", factory: IDBFactory = indexedDB) {
    this.#db = new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("events", { autoIncrement: true });
        request.result.createObjectStore("device");
      };
      request.onsuccess = () => {
        // Another tab with a newer version of the app can then change the database.
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async load(): Promise<{ device: string; events: Event[] }> {
    // One transaction reads and writes the id, so two tabs that start together get the same id.
    const transaction = (await this.#db).transaction(["events", "device"], "readwrite");
    const ids = transaction.objectStore("device");
    const known: IDBRequest<string | undefined> = ids.get("this");
    let device = "";
    known.onsuccess = () => {
      device = known.result ?? crypto.randomUUID();
      if (!known.result) ids.put(device, "this");
    };
    const events: IDBRequest<Event[]> = transaction.objectStore("events").getAll();
    await done(transaction);
    return { device, events: events.result };
  }

  async append(events: readonly Event[]): Promise<void> {
    const transaction = (await this.#db).transaction("events", "readwrite", { durability: "strict" });
    const store = transaction.objectStore("events");
    for (const event of events) store.add(event);
    await done(transaction);
  }

  async close(): Promise<void> {
    (await this.#db).close();
  }
}
