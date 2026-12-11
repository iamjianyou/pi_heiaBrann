/**
 * The standing water on a wet pane of glass, drawn once.
 *
 * A window in the rain has a layer of fine settled droplets alongside the
 * active drops that splash in and run down while you watch. Drawing hundreds
 * of tiny settled beads as separate DOM elements would be too heavy for the
 * Pi, so they are painted once onto a transparent canvas per pane and laid
 * down as a still image — zero per-frame cost once it is up, and no grey
 * rectangle over full-screen photos when the glass panes go clear.
 *
 * Each drop is a small lens showing what is behind it upside down: dark at
 * its top, the sky's light gathered at its foot, one glint where the light
 * strikes it and a thin shadow under it on the glass. It matches the live
 * beads in styles/glass/drops.css so settled and live water blend naturally.
 */

export type WetKind = "drizzle" | "rain";

interface Drop {
  /** Its centre and size, in the pane's own px. */
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

/** One drop per this much glass (px²). Kept fine and light so the standing
 *  condensation gives the pane a wet base without crowding out the live
 *  splashes and meandering trickles drawn over it (components/GlassDrops). */
const AREA_PER_DROP: Record<WetKind, number> = { drizzle: 420, rain: 860 };
/** However big the pane: the drawing is done on the main thread. */
const MAX_DROPS = 380;
/** Drop widths (px), as [share of the drops, from, to], the biggest first:
 *  they are placed in this order, so the small ones fill the gaps the big
 *  ones leave. Kept finer than the live drops: big heavy beads do not stay
 *  motionless on vertical glass for long. */
const WIDTHS: Record<WetKind, [number, number, number][]> = {
  drizzle: [
    [0.04, 5.5, 7.5],
    [0.24, 3.2, 5.0],
    [0.72, 1.6, 3.0],
  ],
  rain: [
    [0.08, 7.0, 10.5],
    [0.34, 4.0, 6.5],
    [0.58, 2.0, 3.8],
  ],
};
/** Below this width a drop is too small for the full drawing (it would be a
 *  grey smudge) and gets a simpler one: dark, with the light at its foot. */
const SMALL_BELOW = 4;
/** Drops drawn between two pauses, so the page is never held for long. */
const BATCH = 60;

const TAU = Math.PI * 2;
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Where the drops are: scattered, none on top of another. */
function scatter(width: number, height: number, kind: WetKind): Drop[] {
  const count = Math.min(
    MAX_DROPS,
    Math.round((width * height) / AREA_PER_DROP[kind]),
  );
  const drops: Drop[] = [];
  for (const [share, lo, hi] of WIDTHS[kind]) {
    const wanted = Math.round(count * share);
    for (let i = 0; i < wanted; i += 1) {
      const w = rand(lo, hi);
      // A touch taller than wide: water sags on a pane.
      const h = w * rand(1.02, 1.26);
      for (let tries = 0; tries < 8; tries += 1) {
        const x = rand(w, width - w);
        const y = rand(h, height - h);
        const clear = drops.every((d) => {
          const dx = d.x - x;
          const dy = d.y - y;
          const gap = (d.w + w) * 0.65;
          return dx * dx + dy * dy > gap * gap;
        });
        if (clear) {
          drops.push({ x, y, w, h, rot: rand(-0.28, 0.28) });
          break;
        }
      }
    }
  }
  return drops;
}

function drawDrop(ctx: CanvasRenderingContext2D, d: Drop): void {
  const rx = d.w / 2;
  const ry = d.h / 2;
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.rotate(d.rot);

  if (d.w >= SMALL_BELOW) {
    // Its shadow on the glass, showing as a dark sliver under its foot.
    ctx.beginPath();
    ctx.ellipse(0, ry * 0.24, rx * 1.05, ry * 1.05, 0, 0, TAU);
    ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
    ctx.fill();
  }

  // The drop is clear water: carve the shadow out from under the drop body.
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";

  if (d.w < SMALL_BELOW) {
    ctx.fillStyle = "rgba(6, 10, 18, 0.34)";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, ry * 0.34, rx * 0.62, ry * 0.58, 0, 0, TAU);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fill();
    ctx.restore();
    return;
  }

  // Dark at the top: the ground, upside down.
  let g = ctx.createRadialGradient(0, -ry * 0.4, 0, 0, -ry * 0.4, ry * 1.5);
  g.addColorStop(0, "rgba(6, 10, 18, 0.32)");
  g.addColorStop(0.62, "rgba(6, 10, 18, 0.12)");
  g.addColorStop(1, "rgba(255, 255, 255, 0.1)");
  ctx.fillStyle = g;
  ctx.fill();
  // Light at the foot: the sky.
  g = ctx.createRadialGradient(0, ry * 0.7, 0, 0, ry * 0.7, rx * 0.9);
  g.addColorStop(0, "rgba(255, 255, 255, 0.55)");
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = g;
  ctx.fill();
  // The edge: dark over the top, bright round the foot.
  g = ctx.createLinearGradient(0, -ry, 0, ry);
  g.addColorStop(0, "rgba(0, 0, 0, 0.55)");
  g.addColorStop(0.5, "rgba(0, 0, 0, 0.12)");
  g.addColorStop(0.56, "rgba(255, 255, 255, 0.2)");
  g.addColorStop(1, "rgba(255, 255, 255, 0.75)");
  ctx.strokeStyle = g;
  ctx.lineWidth = Math.min(1, rx * 0.3);
  ctx.stroke();
  // The glint.
  ctx.beginPath();
  ctx.ellipse(-rx * 0.32, -ry * 0.42, rx * 0.26, ry * 0.2, -0.5, 0, TAU);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill();
  ctx.restore();
}

const pause = () => new Promise<void>((done) => setTimeout(done, 0));

/**
 * A pane of `width` × `height` px, wet: the URL of its picture, or null if
 * it could not be drawn. `scale` is how many screen pixels one of the pane's
 * px covers (the side columns are scaled on screen: 0.8 here, regions.css),
 * so the drops are drawn sharp at the size they are seen.
 * The caller owns the URL and revokes it when the picture comes down.
 */
export async function drawWetGlass(
  width: number,
  height: number,
  kind: WetKind,
  scale = 1,
): Promise<string | null> {
  const k = Math.max(1, Math.min(2, scale));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * k);
  canvas.height = Math.ceil(height * k);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(k, k);

  const drops = scatter(width, height, kind);
  for (let i = 0; i < drops.length; i += 1) {
    drawDrop(ctx, drops[i]);
    if (i % BATCH === BATCH - 1) await pause();
  }

  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/png"),
  );
  return blob ? URL.createObjectURL(blob) : null;
}
