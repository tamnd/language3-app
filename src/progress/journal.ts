import type { Draft, Event } from "./event.ts";
import { fault, line } from "./event.ts";
import { union } from "./log.ts";

/** The place where a device keeps its log. A store only adds, and it never changes or removes an event. */
export interface Store {
  /** The id of this device and all events. An event can be there two times. */
  load(): Promise<{ device: string; events: Event[] }>;
  /** The promise ends when the events are safe. */
  append(events: readonly Event[]): Promise<void>;
}

/** A store that lasts as long as the program. */
export class MemoryStore implements Store {
  readonly #device: string;
  readonly #events: Event[] = [];
  constructor(device: string = crypto.randomUUID()) {
    this.#device = device;
  }
  async load() {
    return { device: this.#device, events: [...this.#events] };
  }
  async append(events: readonly Event[]) {
    this.#events.push(...events);
  }
}

export interface Clock {
  /** Milliseconds since 1970, in UTC. */
  now(): number;
  /** The minutes that the local time is ahead of UTC. */
  zone(): number;
}
const system: Clock = { now: Date.now, zone: () => 0 - new Date().getTimezoneOffset() };

/** The log of one device. */
export class Journal {
  readonly device: string;
  readonly #store: Store;
  readonly #clock: Clock;
  #events: Event[];
  #n: number;

  private constructor(store: Store, clock: Clock, device: string, events: Event[]) {
    this.device = device;
    this.#store = store;
    this.#clock = clock;
    this.#events = union(events);
    this.#n = this.#events.reduce((n, e) => (e.device === device ? Math.max(n, e.n) : n), 0);
  }

  static async open(store: Store, clock: Clock = system): Promise<Journal> {
    const { device, events } = await store.load();
    return new Journal(store, clock, device, events);
  }

  /** All events in the fixed order. */
  get events(): readonly Event[] {
    return this.#events;
  }

  /** Write what the learner did. */
  async record(draft: Draft): Promise<Event> {
    const [event] = await this.recordAll([draft]);
    return event as Event;
  }

  /** Write some events that belong together. The log gets all of them or none, and no other event comes between them. */
  async recordAll(drafts: readonly Draft[]): Promise<Event[]> {
    if (!drafts.length) return [];
    const same = { device: this.device, at: this.#clock.now(), zone: this.#clock.zone() };
    const events = drafts.map((draft) => {
      this.#n += 1;
      return { ...draft, ...same, n: this.#n } as Event;
    });
    await this.#add(events);
    return events;
  }

  /** Take the events of another device. It returns the number of new events. A wrong value stops all of them. */
  async merge(values: readonly unknown[]): Promise<number> {
    for (const [i, value] of values.entries()) {
      const wrong = fault(value);
      if (wrong) throw new TypeError(`event ${i + 1} is not correct: ${wrong}`);
    }
    const have = new Set(this.#events.map(line));
    const fresh = union(values as Event[]).filter((event) => !have.has(line(event)));
    if (fresh.length) await this.#add(fresh);
    return fresh.length;
  }

  async #add(events: Event[]) {
    for (const event of events) {
      const wrong = fault(event);
      if (wrong) throw new TypeError(`the event is not correct: ${wrong}`);
    }
    await this.#store.append(events);
    const [first] = events;
    const last = this.#events.at(-1);
    // Nearly always the new events are the latest ones, and then nothing has to be sorted again.
    this.#events = first && (!last || first.at > last.at) ? [...this.#events, ...events] : union(this.#events, events);
  }
}
