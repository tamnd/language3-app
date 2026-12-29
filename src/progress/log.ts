import { type Event, line } from "./event.ts";

const less = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * All events of some logs, each one time, in one fixed order.
 *
 * Two events are the same only when all their fields are equal. So a union never loses an event, and the order of the
 * logs, a repeated log and an earlier union do not change the result.
 */
export function union(...logs: Iterable<Event>[]): Event[] {
  if (logs[0] && logs.length === 1) {
    const only = Array.from(logs[0]);
    // When each event is later than the one before it, the order is correct and no event is there two times.
    if (only.every((event, i) => i === 0 || event.at > (only[i - 1] as Event).at)) return only;
    logs = [only];
  }
  const all = new Map<string, Event>();
  for (const log of logs) for (const event of log) all.set(line(event), event);
  return Array.from(all)
    .sort(([p, a], [q, b]) => a.at - b.at || less(a.device, b.device) || a.n - b.n || less(p, q))
    .map(([, event]) => event);
}
