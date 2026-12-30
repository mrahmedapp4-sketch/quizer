// Sound effects via Web Audio: files are fetched and decoded once, then each
// play is a cheap buffer source, so there is no per-play latency or decoding
// work that could cause dropped frames.

const FILES: Record<string, string[]> = {
  correct: [6, 7, 8, 9, 10, 11, 12].map((n) => `/sounds/correct-${n}.mp3`),
  wrong: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => `/sounds/wrong-${n}.mp3`),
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

// All sounds go through one output chain: a boost gain, then a limiter, so
// they can be played loud without clipping/crackling on phone speakers.
const MASTER_BOOST = 2.2;
let output: AudioNode | null = null;
function getOutput(c: AudioContext): AudioNode {
  if (output) return output;
  const boost = c.createGain();
  boost.gain.value = MASTER_BOOST;
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  boost.connect(limiter).connect(c.destination);
  output = boost;
  return output;
}

export function onSoundProgress(cb: (loaded: number, total: number) => void) {
  listeners.add(cb);
  cb(loaded, TOTAL_SOUNDS);
  return () => {
    listeners.delete(cb);
  };
}

async function loadOne(kind: string, index: number, url: string, c: AudioContext) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.arrayBuffer();
    buffers[kind][index] = await c.decodeAudioData(data);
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
    Object.entries(FILES).flatMap(([kind, urls]) => urls.map((u, idx) => loadOne(kind, idx, u, c))),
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

function pickIndex(kind: keyof typeof FILES, available: number[]): number {
  const candidates =
    available.length > 1 ? available.filter((idx) => idx !== lastIndex[kind]) : available;

  return candidates[Math.floor(Math.random() * candidates.length)];
}

function play(kind: keyof typeof FILES, volume = 1) {
  const c = getCtx();
  const list = buffers[kind];
  if (!c || !list.length) return;
  const available = list.map((b, idx) => (b ? idx : -1)).filter((idx) => idx >= 0);
  if (!available.length) return;
  if (c.state === "suspended") void c.resume().catch(() => {});
  const i = pickIndex(kind, available);
  lastIndex[kind] = i;
  const src = c.createBufferSource();
  const gain = c.createGain();
  gain.gain.value = volume;
  src.buffer = list[i];
  src.connect(gain).connect(getOutput(c));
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

/**
 * Short rising fanfare for taking 1st place. Synthesised (no file to fetch),
 * so it is always available and clearly different from correct/streak.
 */
export function playFirstPlace(volume = 0.8) {
  const c = getCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume().catch(() => {});
  const t0 = c.currentTime + 0.05;
  const master = c.createGain();
  master.gain.value = volume;
  master.connect(getOutput(c));
  // C5 E5 G5 then a held C6.
  const notes: [number, number, number][] = [
    [523.25, 0, 0.12],
    [659.25, 0.12, 0.12],
    [783.99, 0.24, 0.12],
    [1046.5, 0.36, 0.55],
  ];
  for (const [freq, at, dur] of notes) {
    for (const [type, detune, level] of [
      ["triangle", 0, 0.6],
      ["square", 4, 0.12],
    ] as const) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const start = t0 + at;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(level, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g).connect(master);
      osc.start(start);
      osc.stop(start + dur + 0.05);
    }
  }
}

/** Restart audio the system paused while the page was in the background. */
export function resumeAudio() {
  if (ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
}

const SIREN_SECONDS = 6;
let sirenEnd = 0;

/**
 * Loud police-style siren for leaving the quiz page. Synthesised, and
 * scheduled in one go on the audio clock, so it keeps wailing while the page
 * is in the background, where the browser slows timers down.
 */
export function playSiren() {
  const c = getCtx();
  if (!c) return;
  resumeAudio();
  if (c.currentTime < sirenEnd) return;
  const start = c.currentTime + 0.02;
  sirenEnd = start + SIREN_SECONDS;
  const master = c.createGain();
  master.gain.setValueAtTime(0.0001, start);
  master.gain.exponentialRampToValueAtTime(0.9, start + 0.04);
  master.gain.setValueAtTime(0.9, sirenEnd - 0.15);
  master.gain.exponentialRampToValueAtTime(0.0001, sirenEnd);
  master.connect(getOutput(c));
  // Two slightly detuned voices: harsher, and easier to notice in a noisy room.
  for (const [type, detune, level] of [
    ["sawtooth", 0, 0.5],
    ["square", 12, 0.35],
  ] as const) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.detune.value = detune;
    g.gain.value = level;
    osc.frequency.setValueAtTime(650, start);
    for (let t = 0; t < SIREN_SECONDS; t += 0.7) {
      osc.frequency.linearRampToValueAtTime(1500, start + t + 0.35);
      osc.frequency.linearRampToValueAtTime(650, start + t + 0.7);
    }
    osc.connect(g).connect(master);
    osc.start(start);
    osc.stop(sirenEnd);
  }
}
