import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useGlassRain, type GlassSide } from "../lib/glassRain";
import { drawWetGlass, type WetKind } from "../lib/wetGlass";

/**
 * Rain on the glass: while rain or drizzle falls on this side of the mirror,
 * the pane becomes a living wet window — even when a full-screen photo hides
 * the pane's border (styles/glass/drops.css keeps drops visible at clear).
 *
 * A transparent still layer (lib/wetGlass.ts) holds the fine settled
 * condensation so the pane reads wet from the start without costing a frame
 * loop. Over it, live drops continuously splash onto the glass — flattening
 * with a ripple ring and throwing micro-droplets outward — and heavy drops
 * (often existing beads that break loose under gravity) meander down the
 * pane in organic stick-slip surges, leaving a curved glistening wet trail
 * and tiny beads behind them. Some run off the bottom edge; others lose
 * momentum and come to rest on the glass.
 *
 * Drizzle (毛毛细雨) is finer and gentler than rain, never static: delicate
 * droplets keep peppering the glass with soft ripples and occasional fine
 * micro-specks, and slender trickles periodically wind partway or all the
 * way down the pane.
 *
 * Cheap enough for the Pi: the settled layer costs nothing once drawn, and
 * every live splash, flying speck and meandering rivulet runs purely on CSS
 * keyframes (transform, scale, opacity, clip-path) — JavaScript only spawns
 * and retires them on timers, with no requestAnimationFrame loop.
 */

/** The transparent picture of fine settled droplets (lib/wetGlass.ts). */
interface Field {
  id: number;
  url: string;
  /** The pane's size when it was drawn, in the pane's own px. */
  w: number;
  h: number;
  /** How long it takes to come up (ms). */
  fadeIn: number;
  /** On its way out: making room for a fresh one, or drying with the rain
   *  over. */
  leaving: "swap" | "dry" | null;
  /** When it can be taken away (epoch ms); never, while it is up. */
  gone: number;
}

type BeadKind = "hit" | "soft" | "speck" | "quiet";

interface Bead {
  id: number;
  /** Top-left corner and size, in the pane's own px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its outline: no two beads quite the same oval. */
  radius: string;
  rot: number;
  /** Visual entry style: full splash, soft drizzle splash, radial speck, or quiet. */
  kind: BeadKind;
  /** For radial splash specks: offset (px) back to the impact centre. */
  fx?: number;
  fy?: number;
  /** ms before it appears (specks after the hit, beads left along a trail). */
  delay: number;
  /** How long it sits before it starts to dry (ms, from when it appears). */
  life: number;
  /** Epoch ms when created (used to know when a bead is settled enough to run). */
  born: number;
  /** When it can be taken away (epoch ms): dried out. */
  gone: number;
}

interface Waypoint {
  dx: number;
  dy: number;
  r: number;
  sx: number;
  sy: number;
  /** Bottom inset (%) for clip-path reveal of the SVG trail. */
  clip: number;
}

interface Runner {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Whether it started from an existing bead on the pane (no fade-in pop). */
  promoted: boolean;
  /** Whether it runs off the foot of the pane (true) or stops on it (false). */
  exits: boolean;
  /** Gather pause before moving (ms), run duration (ms), rest after stopping (ms). */
  startMs: number;
  dur: number;
  restMs: number;
  trailDryMs: number;
  /** Trail SVG box relative to runner (x, y) and its smooth cubic curve. */
  svgLeft: number;
  svgTop: number;
  svgW: number;
  svgH: number;
  trailW: number;
  path: string;
  /** Seven waypoints (0..6) matching the 7 keyframe stops in drops.css. */
  pts: Waypoint[];
  gone: number;
}

/** The settled condensation comes up over this long as rain sets in (ms). */
const FIELD_IN_MS = 16000;
/** A fresh condensation picture cross-fades over this long (ms). */
const FIELD_SWAP_MS = 10000;
/** Wait between refreshed condensation layers (ms). Not in quiet hours. */
const FIELD_EVERY: [number, number] = [2.5 * 60000, 4.5 * 60000];
/** Rain over: condensation fades off over this long (ms, gd-field-dry). */
const FIELD_DRY_MS = 28000;
/** Pane size change (px) that triggers a fresh condensation picture. */
const FIELD_SLACK = 20;
/** Pane size settle delay (ms) before checking FIELD_SLACK. */
const FIELD_SETTLE_MS = 1500;

/** Live beads per glass area (px²) and per-pane cap. */
const AREA_PER_BEAD = { rain: 3400, drizzle: 4000 } as const;
const MAX_BEADS = { rain: 34, drizzle: 26 } as const;
/** Shorter, livelier lifespan (ms) so fresh splashes continually arrive. */
const LIFE_MS: Record<WetKind, [number, number]> = {
  rain: [12000, 26000],
  drizzle: [14000, 30000],
};
const DRY_MS = 4500;
/** Live bead widths (px): varied sizes so the glass feels natural from afar. */
const SIZE = { rain: [4.2, 8.8], drizzle: [3.2, 5.8] } as const;
const BIG_SIZE = { rain: [9.5, 16], drizzle: [6.0, 9.4] } as const;
const BIG_SHARE = { rain: 0.34, drizzle: 0.24 } as const;

/** Wait between meandering flowing rivulets per pane (ms) and concurrent cap. */
const RUNNER_EVERY: Record<WetKind, [number, number]> = {
  rain: [2800, 6800],
  drizzle: [4500, 9500],
};
const MAX_RUNNERS: Record<WetKind, number> = { rain: 3, drizzle: 2 };
/** Loaded while it is already raining: glass starts wet immediately. */
const SEED_WINDOW_MS = 20000;

/** The 7 keyframe percentages (0..1) shared with gd-run-head & gd-run-trail
 *  in styles/glass/drops.css. */
const STOP_T = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 1] as const;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));

const beadWidth = (kind: WetKind) =>
  Math.random() < BIG_SHARE[kind]
    ? rand(BIG_SIZE[kind][0], BIG_SIZE[kind][1])
    : rand(SIZE[kind][0], SIZE[kind][1]);

let nextId = 1;

/** A slightly uneven oval, so beads do not look stamped. */
function unevenOval(): string {
  const p = () => `${Math.round(rand(42, 58))}%`;
  return `${p()} ${p()} ${p()} ${p()} / ${p()} ${p()} ${p()} ${p()}`;
}

function makeBead(
  x: number,
  y: number,
  w: number,
  now: number,
  opts: {
    kind?: BeadKind;
    delay?: number;
    life?: number;
    fx?: number;
    fy?: number;
    rot?: number;
  } = {},
): Bead {
  const delay = opts.delay ?? 0;
  const kind = opts.kind ?? "hit";
  const life = opts.life ?? rand(LIFE_MS.rain[0], LIFE_MS.rain[1]);
  return {
    id: nextId++,
    x,
    y,
    w,
    // A touch taller than wide: water sags on a vertical pane.
    h: w * rand(1.03, 1.28),
    radius: unevenOval(),
    rot: opts.rot ?? rand(-14, 14),
    kind,
    fx: opts.fx,
    fy: opts.fy,
    delay,
    life,
    born: now,
    gone: now + delay + life + DRY_MS + 500,
  };
}

/** Smooth Catmull-Rom cubic Bézier path through monotonic downward points. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = clamp(p1.y + (p2.y - p0.y) / 6, p1.y, p2.y);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clamp(p2.y - (p3.y - p1.y) / 6, p1.y, p2.y);
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Build a meandering stick-slip runner with a matching curved SVG trail. */
function buildRunner(
  kind: WetKind,
  paneW: number,
  paneH: number,
  now: number,
  from?: { x: number; y: number; w: number },
): Runner {
  const drizzle = kind === "drizzle";
  const promoted = !!from;
  const rw = from
    ? Math.max(from.w, drizzle ? rand(5.8, 8.2) : rand(8.6, 12.2))
    : drizzle
      ? rand(5.6, 8.6)
      : rand(8.4, 13.5);
  const rh = rw * rand(1.32, 1.56);
  const x = from ? from.x : rand(12, paneW - rw - 12);
  const y = from ? from.y : rand(8, paneH * 0.42);

  // Some trickles lose mass and come to rest on the pane (more common in drizzle);
  // others stream all the way off the bottom edge.
  const roomBelow = paneH - y - rh;
  const canStop = roomBelow > 95;
  const exits = !canStop || Math.random() < (drizzle ? 0.48 : 0.74);
  const dist = exits
    ? paneH - y + rh + 18
    : Math.min(roomBelow - 12, rand(60, Math.max(92, roomBelow * 0.76)));

  // Organic stick-slip weights across the 6 segments: 1-2 random segments
  // hesitate (surface tension) while others surge downward.
  const segs = STOP_T.length - 1;
  const stickCount = Math.random() < 0.55 ? 2 : 1;
  const stickIdx = new Set<number>();
  while (stickIdx.size < stickCount) {
    stickIdx.add(Math.floor(Math.random() * (segs - 1)));
  }
  const weights: number[] = [];
  for (let i = 0; i < segs; i += 1) {
    if (!exits && i === segs - 1) {
      // Gently decelerate into a resting bead.
      weights.push(rand(0.08, 0.2));
    } else if (stickIdx.has(i)) {
      weights.push(rand(0.03, 0.085));
    } else {
      weights.push(rand(0.32, 0.88));
    }
  }
  const sumW = weights.reduce((a, b) => a + b, 0);
  const fracs = [0];
  let acc = 0;
  for (let i = 0; i < segs; i += 1) {
    acc += weights[i] / sumW;
    fracs.push(i === segs - 1 ? 1 : acc);
  }

  // Horizontal meander: gentle random walk with momentum and a slight drizzle lean.
  const rawPts: { dx: number; dy: number }[] = [{ dx: 0, dy: 0 }];
  let dx = 0;
  let vx = rand(-0.65, 0.65) + (drizzle ? 0.14 : 0);
  const minBound = 8 - x;
  const maxBound = paneW - rw - 8 - x;
  const maxDrift = drizzle ? 15 : 21;
  for (let i = 1; i <= segs; i += 1) {
    const dy = dist * fracs[i];
    const stepY = dy - rawPts[i - 1].dy;
    vx = vx * 0.52 + rand(-1, 1) * 0.92 + (drizzle ? 0.08 : 0);
    const stepX = vx * Math.min(11, 1.8 + stepY * 0.17);
    dx = clamp(dx + stepX, Math.max(-maxDrift, minBound), Math.min(maxDrift, maxBound));
    rawPts.push({ dx, dy });
  }

  const minDx = Math.min(...rawPts.map((p) => p.dx));
  const maxDx = Math.max(...rawPts.map((p) => p.dx));
  const pad = Math.ceil(rw * 0.8) + 6;
  const svgW = maxDx - minDx + pad * 2;
  const svgH = dist + 4;
  const ox = -minDx + pad;

  const pts: Waypoint[] = rawPts.map((p, i) => {
    const clip = i === segs ? 0 : Math.max(0, (1 - p.dy / svgH) * 100);
    if (i === 0) return { dx: 0, dy: 0, r: 0, sx: 1, sy: 1, clip: 100 };
    const stepX = p.dx - rawPts[i - 1].dx;
    const stepY = p.dy - rawPts[i - 1].dy;
    const speed = (fracs[i] - fracs[i - 1]) * segs;
    let sx = 1;
    let sy = 1;
    if (!exits && i === segs) {
      sx = 1.05;
      sy = 0.94;
    } else if (speed > 1.25) {
      sx = clamp(0.95 - (speed - 1.25) * 0.07, 0.85, 0.95);
      sy = clamp(1.1 + (speed - 1.25) * 0.13, 1.1, 1.28);
    } else if (speed < 0.45) {
      sx = 1.06;
      sy = 0.93;
    } else {
      sx = 0.97;
      sy = 1.05;
    }
    const r =
      !exits && i === segs
        ? 0
        : clamp((-Math.atan2(stepX, Math.max(8, stepY)) * 180) / Math.PI * 0.65, -13, 13);
    return { dx: p.dx, dy: p.dy, r, sx, sy, clip };
  });

  const path = smoothPath(rawPts.map((p) => ({ x: ox + p.dx, y: p.dy })));
  const startMs = promoted ? 240 : Math.round(rand(360, 560));
  const baseDur = drizzle ? rand(3800, 6200) : rand(2300, 4000);
  const dur = Math.round(baseDur * Math.max(0.52, dist / 240));
  const restMs = exits ? 0 : Math.round(rand(10000, 19000));
  const trailDryMs = Math.round(rand(4800, 7400));
  const totalMs =
    startMs + dur + Math.max(trailDryMs, exits ? 0 : restMs + DRY_MS) + 600;

  return {
    id: nextId++,
    x,
    y,
    w: rw,
    h: rh,
    promoted,
    exits,
    startMs,
    dur,
    restMs,
    trailDryMs,
    svgLeft: minDx - pad + rw / 2,
    svgTop: rh / 2,
    svgW,
    svgH,
    trailW: Math.max(1.6, rw * rand(0.24, 0.34)),
    path,
    pts,
    gone: now + totalMs,
  };
}

/** Position (dx, dy) along a runner's waypoints at normalized time `u` (0..1). */
function runnerPosAt(r: Runner, u: number): { dx: number; dy: number } {
  for (let i = 1; i < STOP_T.length; i += 1) {
    if (u <= STOP_T[i]) {
      const span = STOP_T[i] - STOP_T[i - 1];
      const frac = span > 0 ? (u - STOP_T[i - 1]) / span : 0;
      const a = r.pts[i - 1];
      const b = r.pts[i];
      return { dx: a.dx + (b.dx - a.dx) * frac, dy: a.dy + (b.dy - a.dy) * frac };
    }
  }
  const last = r.pts[r.pts.length - 1];
  return { dx: last.dx, dy: last.dy };
}

export default function GlassDrops({ side }: { side: GlassSide }) {
  const { level, still } = useGlassRain(side);
  const layerRef = useRef<HTMLDivElement | null>(null);
  // The pane's size in its own px, kept in a ref: the timers read it, and a
  // pane that changes height need not re-render the drops.
  const size = useRef({ w: 0, h: 0 });
  const [beads, setBeads] = useState<Bead[]>([]);
  const [runners, setRunners] = useState<Runner[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const beadsRef = useRef(beads);
  beadsRef.current = beads;
  const runnersRef = useRef(runners);
  runnersRef.current = runners;
  // What the picture now up was drawn for, so it is drawn again only when
  // the rain or the pane has changed.
  const drawnFor = useRef<{ kind: WetKind; w: number; h: number } | null>(null);
  // Counted up when the pane has outgrown (or shrunk away from) its picture.
  const [resized, setResized] = useState(0);

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      size.current = { w: el.offsetWidth, h: el.offsetHeight };
      clearTimeout(settle);
      settle = setTimeout(() => {
        const had = drawnFor.current;
        const { w, h } = size.current;
        if (
          had &&
          (Math.abs(had.w - w) > FIELD_SLACK || Math.abs(had.h - h) > FIELD_SLACK)
        ) {
          setResized((n) => n + 1);
        }
      }, FIELD_SETTLE_MS);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(settle);
    };
  }, []);

  // While it rains: the transparent picture of fine settled water, refreshed
  // every few minutes so even the background condensation slowly evolves.
  useEffect(() => {
    if (level === "none") return;
    const kind = level;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fits = () => {
      const had = drawnFor.current;
      const { w, h } = size.current;
      return (
        !!had &&
        had.kind === kind &&
        Math.abs(had.w - w) <= FIELD_SLACK &&
        Math.abs(had.h - h) <= FIELD_SLACK
      );
    };
    const again = () => {
      if (!still) timer = setTimeout(paint, rand(FIELD_EVERY[0], FIELD_EVERY[1]));
    };
    const paint = async () => {
      const el = layerRef.current;
      const { w, h } = size.current;
      if (!el || w < 40 || h < 40) {
        timer = setTimeout(paint, 3000);
        return;
      }
      // Drawn at the size the pane is seen, so the drops are sharp: the
      // columns are scaled on screen (0.8 here, regions.css; scaled up on
      // the Wenzhou mirror).
      const scale =
        (el.getBoundingClientRect().width / w) * (window.devicePixelRatio || 1);
      const url = await drawWetGlass(w, h, kind, scale);
      if (!alive) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (url) {
        const first = drawnFor.current === null;
        drawnFor.current = { kind, w, h };
        const now = Date.now();
        setFields((prev) => [
          ...prev.map((f) =>
            f.leaving
              ? f
              : { ...f, leaving: "swap" as const, gone: now + FIELD_SWAP_MS + 500 },
          ),
          {
            id: nextId++,
            url,
            w,
            h,
            fadeIn: !first
              ? FIELD_SWAP_MS
              : performance.now() < SEED_WINDOW_MS
                ? 1400
                : FIELD_IN_MS,
            leaving: null,
            gone: Infinity,
          },
        ]);
      }
      again();
    };
    if (fits()) again();
    else timer = setTimeout(paint, rand(100, 2200));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [level, still, resized]);

  // The rain over, the glass dries: the picture fades off.
  useEffect(() => {
    if (level !== "none") return;
    drawnFor.current = null;
    setFields((prev) =>
      prev.some((f) => !f.leaving)
        ? prev.map((f) =>
            f.leaving
              ? f
              : { ...f, leaving: "dry" as const, gone: Date.now() + FIELD_DRY_MS + 500 },
          )
        : prev,
    );
  }, [level]);

  // A picture that has faded out is taken away, and its image let go.
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  useEffect(() => {
    const next = Math.min(...fields.map((f) => f.gone));
    if (!Number.isFinite(next)) return;
    const id = setTimeout(
      () => {
        const now = Date.now();
        const over = fieldsRef.current.filter((f) => f.gone <= now);
        if (over.length === 0) return;
        over.forEach((f) => URL.revokeObjectURL(f.url));
        setFields((prev) => prev.filter((f) => !over.includes(f)));
      },
      Math.max(0, next - Date.now()) + 50,
    );
    return () => clearTimeout(id);
  }, [fields]);
  useEffect(
    () => () => fieldsRef.current.forEach((f) => URL.revokeObjectURL(f.url)),
    [],
  );

  // While rain or drizzle falls: drops splash onto the pane and rivulets wind down.
  useEffect(() => {
    if (level === "none" || still) return;
    const kind = level;
    const drizzle = kind === "drizzle";
    let alive = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        if (alive) fn();
      }, ms);
      timers.add(t);
    };
    const target = () => {
      const { w, h } = size.current;
      return Math.max(
        4,
        Math.min(MAX_BEADS[kind], Math.round((w * h) / AREA_PER_BEAD[kind])),
      );
    };
    /** A place for a bead of width `bw`, clear of the ones already there. */
    const place = (bw: number, taken: Bead[]) => {
      const { w, h } = size.current;
      if (w < 40 || h < 40) return null;
      for (let tries = 0; tries < 6; tries += 1) {
        const x = rand(6, w - bw - 6);
        const y = rand(6, h - bw * 1.3 - 6);
        const clear = taken.every(
          (b) => Math.hypot(b.x - x, b.y - y) > (b.w + bw) * 0.72,
        );
        if (clear) return { x, y };
      }
      return null;
    };

    // Already raining as the mirror starts: seed a natural scatter right away.
    if (performance.now() < SEED_WINDOW_MS) {
      setBeads((prev) => {
        if (prev.length > 0) return prev;
        const now = Date.now();
        const seeded: Bead[] = [];
        const count = Math.round(target() * 0.5);
        for (let i = 0; i < count; i += 1) {
          const bw = beadWidth(kind);
          const spot = place(bw, seeded);
          if (!spot) continue;
          seeded.push(
            makeBead(spot.x, spot.y, bw, now, {
              kind: "quiet",
              life: rand(4000, LIFE_MS[kind][1]),
            }),
          );
        }
        return seeded;
      });
    }

    const land = () => {
      const { w: paneW, h: paneH } = size.current;
      setBeads((prev) => {
        const now = Date.now();
        const kept = prev.filter((b) => b.gone > now);
        if (kept.length >= target() * 1.35) return kept;
        const bw = beadWidth(kind);
        const spot = place(bw, kept);
        if (!spot) return kept.length === prev.length ? prev : kept;
        // Rain lands with a crisp splash; drizzle lands with a gentler ripple
        // (and fuller drizzle drops still give a subtle fuller impact).
        const impactKind: BeadKind =
          !drizzle || bw >= 7.5 ? "hit" : "soft";
        const fresh = [
          makeBead(spot.x, spot.y, bw, now, {
            kind: impactKind,
            life: rand(LIFE_MS[kind][0], LIFE_MS[kind][1]),
          }),
        ];
        // Radial flying splash micro-droplets thrown outward from the impact.
        const speckCount = drizzle
          ? bw >= 5.2
            ? Math.floor(rand(1, 3))
            : 0
          : bw >= 6.0
            ? Math.floor(rand(2, 5))
            : Math.random() < 0.35
              ? 1
              : 0;
        const cx = spot.x + bw / 2;
        const cy = spot.y + bw * 0.56;
        for (let i = 0; i < speckCount; i += 1) {
          const angle = rand(0, Math.PI * 2);
          const reach = drizzle
            ? bw * rand(0.9, 1.85) + rand(2, 5)
            : bw * rand(1.0, 2.2) + rand(3, 8);
          const sw = drizzle ? rand(1.5, 2.5) : rand(1.8, 3.2);
          const sx = clamp(cx + Math.cos(angle) * reach - sw / 2, 3, paneW - sw - 3);
          const sy = clamp(cy + Math.sin(angle) * reach - sw / 2, 3, paneH - sw - 3);
          fresh.push(
            makeBead(sx, sy, sw, now, {
              kind: "speck",
              fx: cx - (sx + sw / 2),
              fy: cy - (sy + sw / 2),
              rot: (angle * 180) / Math.PI + 90,
              delay: Math.round(rand(25, 85)),
              life: rand(6500, 16000),
            }),
          );
        }
        return [...kept, ...fresh];
      });
      // Natural uneven cadence: occasional quick double-hit clusters.
      const mean = (LIFE_MS[kind][0] + LIFE_MS[kind][1]) / 2 / target();
      const burst = Math.random() < (drizzle ? 0.18 : 0.26);
      later(land, burst ? rand(90, 280) : mean * rand(0.45, 1.45));
    };
    later(land, rand(150, 950));

    const run = () => {
      const { w, h } = size.current;
      const now = Date.now();
      const activeCount = runnersRef.current.filter((r) => r.gone > now).length;
      if (h >= 100 && w >= 80 && activeCount < MAX_RUNNERS[kind]) {
        // Often an existing bead in the upper pane breaks loose and starts running.
        const minPromoteW = drizzle ? 5.0 : 6.8;
        const candidates = beadsRef.current.filter(
          (b) =>
            b.y > 6 &&
            b.y < h * 0.56 &&
            b.x > 10 &&
            b.x < w - 18 &&
            b.w >= minPromoteW &&
            b.kind !== "speck" &&
            now > b.born + b.delay + 1200 &&
            b.gone - now > DRY_MS + 3500,
        );
        const picked =
          candidates.length > 0 && Math.random() < 0.58
            ? candidates[Math.floor(Math.random() * candidates.length)]
            : undefined;

        const nextRunner = buildRunner(
          kind,
          w,
          h,
          now,
          picked ? { x: picked.x, y: picked.y, w: picked.w } : undefined,
        );

        setRunners((prev) => [...prev.filter((r) => r.gone > now), nextRunner]);

        // Remove promoted bead (if any) and leave tiny droplets along the curved trail.
        setBeads((prev) => {
          const base = picked ? prev.filter((b) => b.id !== picked.id) : prev;
          const left: Bead[] = [];
          const count = drizzle ? Math.floor(rand(2, 5)) : Math.floor(rand(3, 6));
          for (let i = 0; i < count; i += 1) {
            const u = rand(0.12, 0.88);
            const pos = runnerPosAt(nextRunner, u);
            const bw = drizzle ? rand(1.6, 2.9) : rand(2.0, 3.8);
            const bx =
              nextRunner.x + nextRunner.w / 2 + pos.dx - bw / 2 + rand(-0.9, 0.9);
            const by = nextRunner.y + nextRunner.h / 2 + pos.dy - bw / 2;
            if (by > h - 8 || by < 4 || bx < 4 || bx > w - bw - 4) continue;
            left.push(
              makeBead(bx, by, bw, now, {
                kind: "quiet",
                delay: Math.round(nextRunner.startMs + nextRunner.dur * u + 130),
                life: rand(7500, 18000),
              }),
            );
          }
          return [...base, ...left];
        });
      }
      later(run, rand(RUNNER_EVERY[kind][0], RUNNER_EVERY[kind][1]));
    };
    // Start the first trickle soon so flowing water is visible right away.
    later(run, rand(drizzle ? 1200 : 700, drizzle ? 3600 : 2400));

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, [level, still]);

  // The rain over, the glass dries: nothing lands, so take the dried ones off.
  const wet = beads.length > 0 || runners.length > 0;
  useEffect(() => {
    if (!wet || still || level !== "none") return;
    const id = setInterval(() => {
      const now = Date.now();
      setBeads((prev) =>
        prev.some((b) => b.gone <= now) ? prev.filter((b) => b.gone > now) : prev,
      );
      setRunners((prev) =>
        prev.some((r) => r.gone <= now) ? prev.filter((r) => r.gone > now) : prev,
      );
    }, 2500);
    return () => clearInterval(id);
  }, [wet, still, level]);

  const cls = [
    "glass-drops",
    level !== "none" ? `gd-${level}` : "",
    still ? "gd-still" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cls} ref={layerRef} aria-hidden="true">
      {fields.map((f) => (
        <span
          key={f.id}
          className={`gd-field${f.leaving ? ` gd-field-${f.leaving}` : ""}`}
          style={
            {
              width: `${f.w}px`,
              height: `${f.h}px`,
              backgroundImage: `url(${f.url})`,
              "--gd-in": `${f.fadeIn}ms`,
            } as CSSProperties
          }
        />
      ))}
      {beads.map((b) => (
        <span
          key={b.id}
          className={`gd-bead${b.kind !== "hit" ? ` gd-${b.kind}` : ""}`}
          style={
            {
              left: `${b.x}px`,
              top: `${b.y}px`,
              width: `${b.w}px`,
              height: `${b.h}px`,
              borderRadius: b.radius,
              rotate: `${b.rot.toFixed(1)}deg`,
              "--gd-delay": `${b.delay}ms`,
              "--gd-life": `${b.delay + b.life}ms`,
              ...(b.kind === "speck"
                ? {
                    "--gd-fx": `${(b.fx ?? 0).toFixed(1)}px`,
                    "--gd-fy": `${(b.fy ?? 0).toFixed(1)}px`,
                  }
                : null),
            } as CSSProperties
          }
        />
      ))}
      {runners.map((r) => {
        const gradId = `gd-tg-${r.id}`;
        const runnerStyle = {
          left: `${r.x.toFixed(1)}px`,
          top: `${r.y.toFixed(1)}px`,
          width: `${r.w.toFixed(1)}px`,
          height: `${r.h.toFixed(1)}px`,
          "--gd-start": `${r.startMs}ms`,
          "--gd-dur": `${r.dur}ms`,
          "--gd-rest": `${r.restMs}ms`,
          "--gd-trail-dry": `${r.trailDryMs}ms`,
          ...Object.fromEntries(
            r.pts.flatMap((p, k) => [
              [`--x${k}`, `${p.dx.toFixed(1)}px`],
              [`--y${k}`, `${p.dy.toFixed(1)}px`],
              [`--r${k}`, `${p.r.toFixed(1)}deg`],
              [`--sx${k}`, p.sx.toFixed(3)],
              [`--sy${k}`, p.sy.toFixed(3)],
              [`--c${k}`, `${p.clip.toFixed(2)}%`],
            ]),
          ),
        } as CSSProperties;

        return (
          <span
            key={r.id}
            className={`gd-runner${r.exits ? "" : " gd-stops"}${r.promoted ? " gd-promoted" : ""}`}
            style={runnerStyle}
          >
            <svg
              className="gd-trail-svg"
              style={{
                left: `${r.svgLeft.toFixed(1)}px`,
                top: `${r.svgTop.toFixed(1)}px`,
                width: `${r.svgW.toFixed(1)}px`,
                height: `${r.svgH.toFixed(1)}px`,
              }}
              viewBox={`0 0 ${r.svgW.toFixed(1)} ${r.svgH.toFixed(1)}`}
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffffff" stopOpacity="0.04" />
                  <stop offset="0.32" stopColor="#ffffff" stopOpacity="0.18" />
                  <stop offset="1" stopColor="#ffffff" stopOpacity="0.36" />
                </linearGradient>
              </defs>
              {/* Soft wet ribbon on the glass. */}
              <path
                d={r.path}
                fill="none"
                stroke="rgba(220, 236, 255, 0.11)"
                strokeWidth={r.trailW.toFixed(2)}
                strokeLinecap="round"
              />
              {/* Bright meniscus edge catching top-left light. */}
              <path
                d={r.path}
                transform="translate(-0.45 0)"
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={Math.max(0.85, r.trailW * 0.42).toFixed(2)}
                strokeLinecap="round"
              />
              {/* Subtle dark refractive edge on the opposite side. */}
              <path
                d={r.path}
                transform="translate(0.55 0.35)"
                fill="none"
                stroke="rgba(4, 10, 18, 0.24)"
                strokeWidth={Math.max(0.75, r.trailW * 0.36).toFixed(2)}
                strokeLinecap="round"
              />
            </svg>
            <span className="gd-head" />
          </span>
        );
      })}
    </div>
  );
}
