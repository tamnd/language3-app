// Play sounds. A new sound stops the one before it.

let playing: { audio: HTMLAudioElement; address: string } | undefined;

export function silence(): void {
  if (!playing) return;
  const { audio, address } = playing;
  playing = undefined;
  audio.pause();
  // Stop the load too. If not, the browser can look for the sound after its address is gone.
  audio.removeAttribute("src");
  audio.load();
  URL.revokeObjectURL(address);
}

/** Play a sound one time. The promise ends when the sound starts, and it fails when the device cannot play it. */
export async function play(sound: Blob): Promise<void> {
  silence();
  const address = URL.createObjectURL(sound);
  const audio = new Audio(address);
  const now = { audio, address };
  playing = now;
  const over = () => {
    if (playing === now) silence();
  };
  audio.onended = over;
  try {
    await audio.play();
  } catch (error) {
    // Another sound can stop this one before it starts. That is no fault.
    if (playing !== now) return;
    over();
    throw error;
  }
}
