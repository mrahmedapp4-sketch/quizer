import type { Student } from "@shared/schema";

// Draws the session results straight onto a <canvas> and returns a PNG.
//
// Why not html2canvas: it re-implements text layout itself and, with this
// Arabic font, drew names several px too low (clipped at the bottom) and broke
// letter joining whenever letter-spacing was set. The browser's own canvas
// text rendering shapes Arabic correctly and is much faster on weak phones
// (no DOM cloning). The look mirrors <ResultsCard />.

const C = {
  bg: "#141417",
  row: "#1c1c1f",
  line: "#2a2a2e",
  text: "#f5f5f7",
  muted: "#8e8e93",
  faint: "#5a5a60",
  avatar: "#2c2c2e",
  gold: "#e3c46a",
  silver: "#c7c7cc",
  bronze: "#d4a27c",
};
const FONT = "'IBM Plex Sans Arabic', sans-serif";

const RANK_STYLE: Record<number, { fg: string; bg: string; border: string }> = {
  1: { fg: C.gold, bg: "rgba(227,196,106,0.12)", border: "rgba(227,196,106,0.35)" },
  2: { fg: C.silver, bg: "rgba(199,199,204,0.10)", border: "rgba(199,199,204,0.28)" },
  3: { fg: C.bronze, bg: "rgba(212,162,124,0.10)", border: "rgba(212,162,124,0.30)" },
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Cross-origin photos (e.g. Google) must allow CORS or they would taint the
    // canvas and make toBlob() fail; if they don't, onerror skips them.
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    const done = (ok: boolean) => resolve(ok ? img : null);
    img.onload = () => done(true);
    img.onerror = () => done(false);
    setTimeout(() => done(img.complete && img.naturalWidth > 0), 6000);
    img.src = src;
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

export async function drawResultsImage(opts: {
  students: Student[];
  photos: Record<number, string>;
  showAccuracy: boolean;
}): Promise<Blob> {
  const sorted = [...opts.students].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const columns = sorted.length > 12 ? 2 : 1;
  const W = columns === 2 ? 760 : 520;
  const PAD = 28;
  const ROW_H = 52;
  const ROW_GAP = 6;
  const COL_GAP = 12;
  const HEADER_H = 60;
  const rowsTop = PAD + HEADER_H + 20 + 1 + 14;
  const rowCount = Math.max(1, Math.ceil(sorted.length / columns));
  const rowsH = sorted.length ? rowCount * ROW_H + (rowCount - 1) * ROW_GAP : 100;
  const H = rowsTop + rowsH + 18 + 1 + 12 + 16 + PAD;

  // Make sure the Arabic font is actually loaded before drawing with it.
  const fonts = (document as any).fonts;
  if (fonts?.load) {
    await Promise.all(
      ["400 13px", "600 16px", "700 26px"].map((f) => fonts.load(`${f} ${FONT}`, "نتائج abc 123").catch(() => {})),
    );
  }

  // Photos in parallel (bounded by the timeout in loadImage).
  const photoEntries = await Promise.all(
    sorted.map(async (s) => [s.id, opts.photos[s.id] ? await loadImage(opts.photos[s.id]) : null] as const),
  );
  const photoById = new Map(photoEntries);

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Header (RTL: title block on the right, date block on the left)
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = C.muted;
  ctx.font = `400 13px ${FONT}`;
  ctx.fillText("مستر أحمد · الكيمياء", W - PAD, PAD + 10);
  ctx.fillStyle = C.text;
  ctx.font = `700 26px ${FONT}`;
  const titleY = PAD + 24 + 18;
  ctx.fillText("نتائج الحصة", W - PAD, titleY);

  ctx.textAlign = "left";
  ctx.fillStyle = C.muted;
  ctx.font = `400 13px ${FONT}`;
  const date = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  ctx.fillText(date, PAD, titleY - 11);
  ctx.fillText(`${sorted.length} طالب`, PAD, titleY + 10);

  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, PAD + HEADER_H + 20, W - PAD * 2, 1);

  const contentW = W - PAD * 2;
  const colW = columns === 2 ? (contentW - COL_GAP) / 2 : contentW;

  if (!sorted.length) {
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = C.muted;
    ctx.font = `400 15px ${FONT}`;
    ctx.fillText("لا يوجد طلاب حالياً", W / 2, rowsTop + 50);
  }

  sorted.forEach((s, i) => {
    const rank = i + 1;
    const col = columns === 2 ? i % 2 : 0; // RTL grid: first column is on the right
    const row = columns === 2 ? Math.floor(i / 2) : i;
    const x0 = columns === 2 && col === 0 ? PAD + colW + COL_GAP : PAD;
    const y0 = rowsTop + row * (ROW_H + ROW_GAP);
    const cy = y0 + ROW_H / 2;
    const right = x0 + colW - 12;

    if (rank <= 3) {
      ctx.fillStyle = C.row;
      roundRect(ctx, x0, y0, colW, ROW_H, 14);
      ctx.fill();
    }

    // Rank badge
    const rs = RANK_STYLE[rank];
    const rcx = right - 14;
    if (rs) {
      ctx.beginPath();
      ctx.arc(rcx, cy, 13.5, 0, Math.PI * 2);
      ctx.fillStyle = rs.bg;
      ctx.fill();
      ctx.strokeStyle = rs.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = rs ? rs.fg : C.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(String(rank), rcx, cy + 0.5);

    // Avatar: initial, with the photo on top when available
    const acx = right - 28 - 12 - 17;
    ctx.beginPath();
    ctx.arc(acx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = C.avatar;
    ctx.fill();
    const img = photoById.get(s.id);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(acx, cy, 17, 0, Math.PI * 2);
      ctx.clip();
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        acx - 17,
        cy - 17,
        34,
        34,
      );
      ctx.restore();
    } else {
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.fillStyle = C.silver;
      ctx.font = `700 14px ${FONT}`;
      ctx.fillText(s.name.charAt(0).toUpperCase(), acx, cy + 0.5);
    }

    // Score (left edge) and accuracy next to it
    const scoreX = x0 + 12;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.fillStyle = rank === 1 ? C.gold : C.text;
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText(String(s.score), scoreX, cy + 0.5);

    let nameLeft = scoreX + 44 + 12;
    const acc = s.totalAnswers > 0 ? Math.round((s.correctAnswersCount / s.totalAnswers) * 100) : null;
    if (opts.showAccuracy && acc !== null) {
      ctx.fillStyle = C.muted;
      ctx.font = `400 13px ${FONT}`;
      const accText = `${acc}%`;
      ctx.fillText(accText, nameLeft, cy + 0.5);
      nameLeft += ctx.measureText(accText).width + 12;
    }

    // Name (right-aligned, truncated to the space left)
    const nameRight = right - 28 - 12 - 34 - 12;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = C.text;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(fitText(ctx, s.name, nameRight - nameLeft), nameRight, cy + 0.5);
  });

  // Footer
  const footY = rowsTop + rowsH + 18;
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, footY, W - PAD * 2, 1);
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.fillStyle = C.faint;
  ctx.font = `400 11px ${FONT}`;
  ctx.fillText("Mr. Ahmed Quiz", W / 2, footY + 1 + 12 + 8);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
  );
}
