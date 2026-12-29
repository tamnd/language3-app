// Read the index of a course and refuse each pack that is not the file that the index describes.
// The command `lhb pack` writes both. The app must not use the bytes of a pack before `verify` accepts them.

import type { Course } from "../types.ts";

const SCHEMA = 1;
const NAME = /^[a-z0-9-]+\.([0-9a-f]{16})\.(json|zip)$/;
const ENDS = { course: "json", audio: "zip", strokes: "json" } as const;

export interface PackFile {
  name: string;
  kind: keyof typeof ENDS;
  /** The unit of the audio. */
  unit?: string;
  /** The name of the licence. With null, nobody has chosen a licence, so all rights are reserved. */
  licence: string | null;
  size: number;
  sha256: string;
}

export interface PackIndex {
  pair: string;
  /** The course has texts that no reader has read. The app must say this to the learner. */
  preview: boolean;
  files: PackFile[];
}

export interface CoursePack {
  preview: boolean;
  licence: string | null;
  /** The whole text about the licence. */
  notice: string | null;
  course: Course & { pair: string };
}

/**
 * `format`: the file has another form. `newer`: the app is too old for this file. `size` and `hash`: the file is
 * damaged or not complete. `different`: the pack and the index do not say the same.
 */
export type PackFault = "format" | "newer" | "size" | "hash" | "different";

export class PackError extends Error {
  readonly fault: PackFault;

  constructor(fault: PackFault, message: string) {
    super(message);
    this.name = "PackError";
    this.fault = fault;
  }
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isTextOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";

/** Read a JSON file that has a schema that this app knows. `what` is its name in an error. */
export function parse(bytes: Uint8Array, what: string): Record<string, unknown> {
  let found: unknown;
  try {
    found = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new PackError("format", `${what} is not JSON`);
  }
  if (!isRecord(found) || !Number.isInteger(found.schema)) throw new PackError("format", `${what} has no schema`);
  if ((found.schema as number) > SCHEMA) throw new PackError("newer", `${what} needs a newer app`);
  if (found.schema !== SCHEMA) throw new PackError("format", `${what} has an unknown schema`);
  return found;
}

function packFile(x: unknown): PackFile {
  const bad = (field: string) => new PackError("format", `a file of the index has a wrong field \`${field}\``);
  if (!isRecord(x)) throw bad("files");
  const { name, kind, unit, licence, size, sha256 } = x;
  if (kind !== "course" && kind !== "audio" && kind !== "strokes") throw bad("kind");
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) throw bad("sha256");
  // The name becomes a part of an address and a key of the storage, so it can have no path.
  const parts = typeof name === "string" ? NAME.exec(name) : null;
  if (!parts || parts[1] !== sha256.slice(0, 16) || parts[2] !== ENDS[kind]) throw bad("name");
  if (!Number.isSafeInteger(size) || (size as number) <= 0) throw bad("size");
  if (!isTextOrNull(licence)) throw bad("licence");
  const file: PackFile = { name: name as string, kind, licence, size: size as number, sha256 };
  if (kind !== "audio") return file;
  if (typeof unit !== "string") throw bad("unit");
  return { ...file, unit };
}

/** Read the file `<pair>.index.json`. */
export function readIndex(bytes: Uint8Array): PackIndex {
  const { pair, preview, files } = parse(bytes, "the index");
  if (typeof pair !== "string" || typeof preview !== "boolean" || !Array.isArray(files)) {
    throw new PackError("format", "the index has a wrong field");
  }
  const found = files.map(packFile);
  if (found.filter((f) => f.kind === "course").length !== 1) {
    throw new PackError("format", "the index must have one course");
  }
  return { pair, preview, files: found };
}

/** Return the same bytes when the size and the SHA-256 are right, and throw a `PackError` when they are not. */
export async function verify(file: PackFile, bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (bytes.length !== file.size) {
    throw new PackError("size", `${file.name} has ${bytes.length} bytes, and the index says ${file.size}`);
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hash !== file.sha256) throw new PackError("hash", `${file.name} is not the file that the index describes`);
  return bytes;
}

/** Check the pack of the course, and then read it. */
export async function readCourse(index: PackIndex, bytes: Uint8Array<ArrayBuffer>): Promise<CoursePack> {
  const file = index.files.find((f) => f.kind === "course") as PackFile;
  const { preview, licence, notice, course } = parse(await verify(file, bytes), file.name);
  if (!isRecord(course) || !isRecord(course.rules) || !Array.isArray(course.units) || !isTextOrNull(notice)) {
    throw new PackError("format", `${file.name} has a wrong field`);
  }
  if (course.pair !== index.pair || preview !== index.preview || licence !== file.licence) {
    throw new PackError("different", `${file.name} and the index do not say the same`);
  }
  return { preview: index.preview, licence: file.licence, notice, course: course as unknown as CoursePack["course"] };
}
