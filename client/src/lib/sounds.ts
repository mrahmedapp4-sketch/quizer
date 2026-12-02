// Sound effects via Web Audio: files are fetched and decoded once, then each
// play is a cheap buffer source, so there is no per-play latency or decoding
// work that could cause dropped frames.

const FILES: Record<string, string[]> = {
  correct: [1, 2, 3, 4, 5].map((n) => `/sounds/correct-${n}.mp3`),
  wrong: [1, 2, 3, 4, 5].map((n) => `/sounds/wrong-${n}.mp3`),
  streak: ["/sounds/streak.mp3"],
};

export const TOTAL_SOUNDS = Object.values(FILES).reduce((n, l) => n + l.length, 0);

let ctx: AudioContext | null = null;
const buffers: Record<string, AudioBuffer[]> = { correct: [], wrong: [], streak: [] };
let loading: Promise<void> | null = null;
let loaded = 0;
const listeners = new Set<(loaded: number, total: number) => void>();

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    typeof window !== "undefined" &&
    (window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function onSoundProgress(cb: (loaded: number, total: number) => void) {
  listeners.add(cb);
  cb(loaded, TOTAL_SOUNDS);
  return () => {
    listeners.delete(cb);
  };
}

async function loadOne(kind: string, url: string, c: AudioContext) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.arrayBuffer();
    buffers[kind].push(await c.decodeAudioData(data));
  } catch {
    /* a missing sound must never break the app */
  } finally {
    loaded++;
    listeners.forEach((cb) => cb(loaded, TOTAL_SOUNDS));
  }
}

export function initSounds(): Promise<void> {
  if (loading) return loading;
  const c = getCtx();
  if (!c) return (loading = Promise.resolve());
  loading = Promise.all(
    Object.entries(FILES).flatMap(([kind, urls]) => urls.map((u) => loadOne(kind, u, c))),
  ).then(() => undefined);
  return loading;
}

/** Call from a user gesture (tap) so mobile browsers allow audio. */
export function unlockAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") void c.resume().catch(() => {});
  void initSounds();
}

let lastIndex: Record<string, number> = {};

function play(kind: keyof typeof FILES, volume = 0.8) {
  const c = getCtx();
  const list = buffers[kind];
  if (!c || !list.length) return;
  if (c.state === "suspended") void c.resume().catch(() => {});
  // Random variant, never the same one twice in a row.
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastIndex[kind]) i = (i + 1) % list.length;
  lastIndex[kind] = i;
  const src = c.createBufferSource();
  const gain = c.createGain();
  gain.gain.value = volume;
  src.buffer = list[i];
  src.connect(gain).connect(c.destination);
  src.start();
}

export function playCorrect() {
  play("correct");
}
export function playWrong() {
  play("wrong");
}
export function playStreak() {
  play("streak");
}
