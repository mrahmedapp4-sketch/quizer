// Lightweight canvas confetti. No dependencies, no React state: one
// short-lived canvas, one requestAnimationFrame loop, delta-time physics so the
// animation looks the same on 60Hz and 120Hz screens and degrades gracefully
// (fewer frames, same duration) on slow phones.

const COLORS = ["#facc15", "#22c55e", "#3b82f6", "#ec4899", "#f97316", "#a855f7"];
const MAX_PARTICLES = 160;

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vr: number;
  color: number;
  life: number; // seconds remaining
};

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let raf = 0;
let last = 0;
let dpr = 1;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

// Weak phones (≤4 cores or ≤2 GB RAM): fewer particles at 1x resolution.
const LOW_END =
  typeof navigator !== "undefined" &&
  ((navigator.hardwareConcurrency || 8) <= 4 ||
    ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) <= 2);

function ensureCanvas(): boolean {
  if (canvas && ctx) return true;
  canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "9999",
  });
  // Cap resolution: confetti doesn't need retina sharpness, and fill-rate is
  // the main cause of dropped frames on phones.
  dpr = LOW_END ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    canvas = null;
    return false;
  }
  document.body.appendChild(canvas);
  return true;
}

function teardown() {
  cancelAnimationFrame(raf);
  raf = 0;
  canvas?.remove();
  canvas = null;
  ctx = null;
  particles = [];
}

function frame(now: number) {
  if (!canvas || !ctx) return;
  // Clamp dt so a long stall (tab switch, GC) doesn't teleport particles.
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const gravity = 900 * dpr;
  const drag = Math.pow(0.35, dt);
  let alive = 0;

  // Batch by colour: one fillStyle change per colour instead of per particle.
  for (let c = 0; c < COLORS.length; c++) {
    ctx.fillStyle = COLORS[c];
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.color !== c || p.life <= 0) continue;
      const cos = Math.cos(p.rot);
      const sin = Math.sin(p.rot);
      ctx.setTransform(cos, sin, -sin, cos, p.x, p.y);
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    }
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.life <= 0) continue;
    p.vx *= drag;
    p.vy = p.vy * drag + gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    p.life -= dt;
    if (p.y > H + 40) p.life = 0;
    if (p.life > 0) alive++;
  }

  if (alive === 0) {
    teardown();
    return;
  }
  // Compact occasionally so the arrays stay small.
  if (alive < particles.length / 2) particles = particles.filter((p) => p.life > 0);
  raf = requestAnimationFrame(frame);
}

function burst(originX: number, originY: number, count: number, spread: number, angle: number) {
  const speed = 700 * dpr;
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_PARTICLES) break;
    const a = angle + (Math.random() - 0.5) * spread;
    const s = speed * (0.45 + Math.random() * 0.75);
    const size = (6 + Math.random() * 6) * dpr;
    particles.push({
      x: originX,
      y: originY,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      w: size,
      h: size * (0.4 + Math.random() * 0.6),
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 18,
      color: Math.floor(Math.random() * COLORS.length),
      life: 1.6 + Math.random() * 0.8,
    });
  }
}

/** Confetti raining down from above the top edge, spread across the width. */
function rain(W: number, H: number, count: number) {
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_PARTICLES) break;
    const size = (6 + Math.random() * 6) * dpr;
    particles.push({
      x: Math.random() * W,
      // Staggered start heights so pieces arrive over time, not as one wall.
      y: -Math.random() * H * 0.35 - size,
      vx: (Math.random() - 0.5) * 260 * dpr,
      vy: Math.random() * 180 * dpr,
      w: size,
      h: size * (0.4 + Math.random() * 0.6),
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 18,
      color: Math.floor(Math.random() * COLORS.length),
      life: 3 + Math.random() * 1.2,
    });
  }
}

/** Fire a celebration. `big` = double points: more confetti plus a centre pop. */
export function fireConfetti(big = false) {
  if (typeof document === "undefined") return;
  if (document.hidden || !ensureCanvas() || !canvas) return;

  const W = canvas.width;
  const H = canvas.height;
  // Reduced motion (e.g. Windows "Animation effects" off) used to cancel the
  // celebration entirely, so many students never saw it. Keep it, but lighter.
  const n = Math.round((big ? 110 : 80) * (prefersReducedMotion() ? 0.5 : 1) * (LOW_END ? 0.55 : 1));
  // Falls from the top of the screen.
  rain(W, H, n);
  if (big) burst(W * 0.5, H * 0.3, LOW_END ? 22 : 40, Math.PI * 2, -Math.PI / 2);

  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

/** Short haptic tick on devices that support it (uses native Android bridge in APK). */
export function vibrate(pattern: number | number[]) {
  try {
    const androidHaptics = (
      window as unknown as { AndroidHaptics?: { vibrate?: (payload: string) => void } }
    ).AndroidHaptics;
    if (androidHaptics?.vibrate) {
      androidHaptics.vibrate(JSON.stringify(pattern));
      return;
    }
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}
