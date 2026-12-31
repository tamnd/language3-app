// Play one line of a track. The file is decoded one time, and then each line is a part of it.

import type { Cue } from "../sounds.ts";

let context: AudioContext | undefined;
let playing: AudioBufferSourceNode | undefined;
let turn = 0;
const files = new Map<string, Promise<AudioBuffer>>();

/** The browser gives the address of each sound. */
export function buffer(address: string): Promise<AudioBuffer> {
  context ??= new AudioContext();
  const now = context;
  let found = files.get(address);
  if (!found) {
    found = fetch(address)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${address}: ${r.status}`))))
      .then((data) => now.decodeAudioData(data));
    files.set(address, found);
    // A load that failed must not stay, because the network can come back.
    found.catch(() => files.delete(address));
  }
  return found;
}

export function silence(): void {
  turn++;
  try {
    playing?.stop();
  } catch {
    // It never started.
  }
  playing = undefined;
}

/** Play a line. The promise ends when the line is over, or when another sound takes its place. */
export async function play(cue: Cue, address: (file: string) => string, slow = false): Promise<void> {
  silence();
  const mine = turn;
  const { file, time } = (slow && cue.slow) || cue;
  const sound = await buffer(address(file));
  if (!context || mine !== turn) return;
  if (context.state === "suspended") await context.resume();
  if (mine !== turn) return;
  const node = context.createBufferSource();
  node.buffer = sound;
  node.connect(context.destination);
  const start = Math.max(0, time[0] - 0.05);
  const long = Math.min(sound.duration, time[1] + 0.12) - start;
  playing = node;
  const over = new Promise<void>((resolve) => {
    node.onended = () => resolve();
  });
  node.start(0, start, long);
  await over;
}
