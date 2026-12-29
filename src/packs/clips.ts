// Read the pack with the audio of one unit. `lhb pack` writes a ZIP file with no compression.

import { PackError, type PackFile, parse, verify } from "./index.ts";

const TYPES: Record<string, string> = { m4a: "audio/mp4", mp3: "audio/mpeg", opus: "audio/ogg", wav: "audio/wav" };

export interface Clip {
  id: string;
  text: string;
  lang: string;
  voice: string;
  /** `synthetic` is a voice of a computer, and `person` is the voice of a person. */
  kind: "synthetic" | "person";
  licence: string;
  /** The media type and the bytes of the clip. */
  type: string;
  data: Uint8Array<ArrayBuffer>;
}

/** The files of a ZIP file. It must have no compression, and it can have no folder. */
function unzip(bytes: Uint8Array<ArrayBuffer>): Map<string, Uint8Array<ArrayBuffer>> {
  const bad = (what: string) => new PackError("format", `the pack with audio is not a ZIP file of lhb: ${what}`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  try {
    // The last 22 bytes say where the list of the files is, because `lhb pack` writes no comment at the end.
    const end = bytes.length - 22;
    if (view.getUint32(end, true) !== 0x06054b50) throw bad("no end");
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw bad("no entry");
      if (view.getUint16(at + 10, true) !== 0) throw bad("compression");
      const size = view.getUint32(at + 24, true);
      const [nameSize, extra, comment] = [28, 30, 32].map((n) => view.getUint16(at + n, true)) as [
        number,
        number,
        number,
      ];
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize));
      const head = view.getUint32(at + 42, true);
      if (view.getUint32(head, true) !== 0x04034b50) throw bad("no file");
      const start = head + 30 + view.getUint16(head + 26, true) + view.getUint16(head + 28, true);
      if (start + size > bytes.length) throw bad("a file is cut");
      files.set(name, bytes.subarray(start, start + size));
      at += 46 + nameSize + extra + comment;
    }
  } catch (error) {
    if (error instanceof RangeError) throw bad("it is cut");
    throw error;
  }
  return files;
}

/** Check a pack with audio, and then return its clips by their ids. */
export async function readClips(file: PackFile, bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, Clip>> {
  const files = unzip(await verify(file, bytes));
  const { unit, licence, clips } = parse(files.get("clips.json") ?? new Uint8Array(), `the list in ${file.name}`);
  if (unit !== file.unit || licence !== file.licence) {
    throw new PackError("different", `${file.name} and the index do not say the same`);
  }
  if (!Array.isArray(clips)) throw new PackError("format", `${file.name} has no list of clips`);
  const out = new Map<string, Clip>();
  for (const { id, text, lang, voice, kind, licence, file: name } of clips) {
    const data = files.get(name);
    const type = TYPES[String(name).split(".").at(-1) as string];
    if (!data || !type) throw new PackError("format", `${file.name} has no clip for \`${id}\``);
    out.set(id, { id, text, lang, voice, kind, licence, type, data });
  }
  return out;
}

/**
 * The first clip of a sentence, a word or a sound. The id of a clip is the id of its item and the name of the voice.
 * A sound has many examples, so between the two there can be the name of the example, and then `text` says which one.
 */
export function clipOf(clips: ReadonlyMap<string, Clip>, item: string, text?: string): Clip | undefined {
  for (const clip of clips.values()) {
    if (clip.id === `${item}-${clip.voice}` && (text ?? clip.text) === clip.text) return clip;
    if (clip.text === text && clip.id.startsWith(`${item}-`) && clip.id.endsWith(`-${clip.voice}`)) return clip;
  }
  return undefined;
}
