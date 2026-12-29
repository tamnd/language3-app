// The log as a text file that belongs to the learner. docs/progress.md describes the format.

import { type Event, fault, line } from "./event.ts";
import { union } from "./log.ts";

const FORMAT = "language3-progress";
const SCHEMA = 1;

/**
 * `format`: the file is not a file of progress. `newer`: a newer version of the app wrote the file. `cut`: the file does
 * not have all of its lines. `event`: a line is not a correct event.
 */
export type FileFault = "format" | "newer" | "cut" | "event";

/** The reason why the app does not take a file. */
export class LogFileError extends Error {
  readonly code: FileFault;
  constructor(code: FileFault, message: string) {
    super(message);
    this.name = "LogFileError";
    this.code = code;
  }
}

/** The log as text: one line about the file, and then one line for each event. */
export function writeLog(events: Iterable<Event>): string {
  const lines = union(events).map(line);
  return [JSON.stringify({ format: FORMAT, schema: SCHEMA, events: lines.length }), ...lines, ""].join("\n");
}

function object(text: string | undefined): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text ?? "");
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The events of a file. An error in one line stops the whole file, so a log never gets only a part of it. */
export function readLog(text: string): Event[] {
  // Some programs put a mark at the start of a text file, end each line in another way, or add empty lines.
  const lines = text
    .replace(/^\ufeff/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const head = object(lines[0]);
  if (head?.format !== FORMAT || !Number.isSafeInteger(head.schema) || !Number.isSafeInteger(head.events)) {
    throw new LogFileError("format", "the file is not a file of progress");
  }
  if ((head.schema as number) > SCHEMA) throw new LogFileError("newer", "the file needs a newer app");
  const found = lines.length - 1;
  if (found < (head.events as number)) {
    throw new LogFileError("cut", `the file has ${found} of ${head.events} events`);
  }
  return lines.slice(1).map((l, i) => {
    const event = object(l);
    const wrong = event ? fault(event) : "not JSON";
    if (wrong) throw new LogFileError("event", `event ${i + 1} of the file is not correct: ${wrong}`);
    return event as unknown as Event;
  });
}
