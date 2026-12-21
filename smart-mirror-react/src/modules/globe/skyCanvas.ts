// The sky round the globe, drawn on a 2D canvas over it: the Sun, the Moon
// with its phase, and the planets with theirs, each named.
import {
  gmst, planetFacings, skyPositions, type Planet, type PlanetFacing, type SkyBody,
} from "../../lib/sky";
import { drawMoon } from "./moonFace";
import { drawPlanet, planetReach } from "./planetFace";
import { projectSky, type SkyLens } from "./skyLens";
import { dot3, type Vec3 } from "./vec";

// Drawn far larger than life: at true size every planet is a speck and the
// Moon a small coin, so the sky would read as empty. Radii are px at 1080,
// a planet's to its equator: Saturn's rings reach well past it. The
// planets are big enough for their faces to read (planetFace.ts): Jupiter's
// belts, Saturn's rings, Mars's dark markings and a crescent Venus.
// The names are Norwegian, with the Chinese (the Wenzhou mirror's own) and
// the English on a small line under them. They are also what the flight
// out into space writes beside them (spaceFlight.ts).
export const BODY: Record<SkyBody, Named & { r: number; color: string }> = {
  sun: { name: "Sola", zh: "太阳", en: "Sun", r: 20, color: "#fff4d6" },
  moon: { name: "Månen", zh: "月亮", en: "Moon", r: 22, color: "#e9e6de" },
  mercury: { name: "Merkur", zh: "水星", en: "Mercury", r: 5, color: "#bdb4aa" },
  venus: { name: "Venus", zh: "金星", en: "Venus", r: 8, color: "#fff1c9" },
  mars: { name: "Mars", zh: "火星", en: "Mars", r: 7.5, color: "#e2704a" },
  jupiter: { name: "Jupiter", zh: "木星", en: "Jupiter", r: 14, color: "#e8cfa3" },
  saturn: { name: "Saturn", zh: "土星", en: "Saturn", r: 11, color: "#e6d196" },
  uranus: { name: "Uranus", zh: "天王星", en: "Uranus", r: 8, color: "#a9e3df" },
  neptune: { name: "Neptun", zh: "海王星", en: "Neptune", r: 8, color: "#759de8" },
};

/** A thing named on the globe or on the flight: the Norwegian, and the
 *  Chinese and English for the small line under it. */
export type Named = { name: string; zh?: string; en?: string };

/** The small line: "太阳系 · Solar System", the English left out where it
 *  is the same as the Norwegian above it ("金星", not "金星 · Venus"). */
export function subLine(n: Named): string | undefined {
  const parts = [n.zh, n.en !== n.name ? n.en : undefined].filter(Boolean);
  return parts.length ? parts.join(" · ") : undefined;
}

/** The small line's size against the name's, never under 8px at 1080p
 *  (`sc`) so it can still be read beside the smallest names, and the
 *  height of the two lines together. Shared with the flight's names
 *  (spaceFlight.ts). */
export const SUB_SCALE = 0.72;
export const subPx = (px: number, sc: number) => Math.max(px * SUB_SCALE, 8 * sc);
export const nameBlockHeight = (px: number, sub: number) => px + sub * 1.25;

/** A name and its small line under it, the two filling the box from `top`
 *  down, each aligned as `align` says at `x`. */
export function writeName(
  ctx: CanvasRenderingContext2D,
  text: string,
  sub: string | undefined,
  x: number,
  top: number,
  align: CanvasTextAlign,
  px: number,
  subSize: number,
  font: string,
  subFont: string,
  subColor: string,
) {
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.font = font;
  ctx.fillText(text, x, top + px / 2);
  if (!sub) return;
  ctx.font = subFont;
  ctx.fillStyle = subColor;
  ctx.fillText(sub, x, top + px + (subSize * 1.25) / 2);
}

/** Where each planet's axis points, how far it has turned and where the
 *  Sun is from it: worked out every 10 s, as in that time none of them
 *  turns far enough to see. */
let facingAt = -Infinity;
let facings = new Map<Planet, PlanetFacing>();
/** How far each is from the Earth's centre, km, at the same moment. */
let distanceKm = new Map<SkyBody, number>();

interface SkyView {
  cx: number; cy: number; R: number; sc: number;
  /** The Moon's label, if it is to say more than its name (EarthGlobe adds
   *  its distance in the whole-sky view). */
  moonName?: string;
  /** The names' size in px: smaller while the Earth is drawn small. */
  labelPx: number;
  w: number; h: number; east: Vec3; north: Vec3; fwd: Vec3;
  /** The lens the shader lays the stars out by (skyLens.ts). */
  lens: SkyLens;
}

/**
 * The Sun, the Moon and the planets at their real places in today's sky, seen
 * past the Earth from the circling camera — so they come into view and slide
 * away as it turns, and hide behind the globe when it is in the way. The Moon
 * wears its real phase; the Sun, when the Earth hides it, lights the limb.
 *
 * In the whole-sky view (`lens.panorama` 1) every body is drawn, the far
 * side of the sky as well, so none of them hides behind the Earth; the discs
 * and their names are spread so that a close pair does not land in a heap.
 *
 * The directions are in the Earth's own axes at this moment (EarthGlobe's
 * skyDir): the planets' axes and the Sun as seen from each are turned into
 * them by the same sidereal time.
 */
export function drawSky(
  ctx: CanvasRenderingContext2D,
  bodies: { body: SkyBody; dir: Vec3 }[],
  v: SkyView,
) {
  const back: Vec3 = [-v.fwd[0], -v.fwd[1], -v.fwd[2]]; // where the camera looks
  const sunDir = bodies.find((b) => b.body === "sun")!.dir;
  const placed: Placed[] = [];
  const { lens } = v;
  const overview = lens.panorama >= 1;
  const nameOf = (body: SkyBody) =>
    body === "moon" ? (v.moonName ?? BODY.moon.name) : BODY[body].name;
  const subOf = (body: SkyBody) => subLine(BODY[body]);
  const now = Date.now();
  if (Math.abs(now - facingAt) >= 10_000) {
    facings = planetFacings(new Date(now));
    distanceKm = new Map();
    for (const b of skyPositions(new Date(now))) {
      if (b.distanceKm !== undefined) distanceKm.set(b.body, b.distanceKm);
    }
    facingAt = now;
  }
  // From the sky's axes (right ascension) to the Earth's (longitude).
  const g = gmst(new Date(now));
  const cg = Math.cos(g);
  const sg = Math.sin(g);
  const earthFixed = (a: Vec3): Vec3 => [cg * a[0] + sg * a[1], -sg * a[0] + cg * a[1], a[2]];
  for (const { body, dir } of bodies) {
    // Bearing and height off the line of sight, then out from the centre by
    // the lens's rule — the same one the shader lays the stars out by.
    const lon = Math.atan2(dot3(dir, v.east), dot3(dir, back));
    const lat = Math.asin(Math.max(-1, Math.min(1, dot3(dir, v.north))));
    const p = projectSky(lon, lat, lens);
    if (!p) continue; // behind the camera, or far out of the frame
    const x = v.cx + p.x;
    const y = v.cy - p.y;
    if (x < -150 || x > v.w + 150 || y < -150 || y > v.h + 150) continue;
    // A little smaller in the whole-sky view, where there are more of them.
    const r = Math.max(3, BODY[body].r * (1 - 0.47 * lens.panorama)) * v.sc;
    placed.push({ body, dir, x, y, r });
  }
  if (overview) separateOverviewDiscs(placed, v);
  const away = overview ? null : keepOffDiscs(placed, v);

  const font = `600 ${v.labelPx}px Nunito, sans-serif`;
  const sp = subPx(v.labelPx, v.sc);
  const subFont = `600 ${sp}px Nunito, sans-serif`;
  // Each name is two lines, the Norwegian and the small Chinese and
  // English under it, and takes the room of both.
  const blockH = nameBlockHeight(v.labelPx, sp);
  const widthOf = (body: SkyBody) => {
    ctx.font = font;
    const no = ctx.measureText(nameOf(body)).width;
    ctx.font = subFont;
    const sub = ctx.measureText(subOf(body) ?? "").width;
    return Math.max(no, sub);
  };
  const gap = 6 * v.sc;
  const names = new Map<Placed, Spot>();
  const taken: Box[] = [];

  // How far each is: a dashed line from the Earth's edge to its own, drawn
  // afresh each frame so it stays on both as they move, its dashes drifting
  // slowly out from the Earth, and the distance between their centres
  // written in a break in it, or, where there is no room for that, under
  // the name. The lines fade as the whole sky opens, where the bodies are
  // spread out of their places and the Moon's name itself says how far
  // (EarthGlobe's moonName).
  const lineAlpha = overview ? 0 : 1 - lens.panorama;
  // As big as the names' small line, or a little bigger with the names
  // full size.
  const kmPx = Math.max(v.labelPx * 0.82, sp);
  const kmFont = `600 ${kmPx}px Nunito, sans-serif`;
  const kmH = kmPx * 1.25;
  const lines = lineAlpha > 0.01 ? distanceLines(ctx, placed, v, kmFont, kmPx) : new Map<Placed, DistanceLine>();
  for (const l of lines.values()) if (l.box) taken.push(l.box);
  /** The distance goes under the name when it is not on the line. */
  const kmUnder = (p: Placed) => {
    const l = lines.get(p);
    return l && !l.box ? l : undefined;
  };
  /** Whether a name could go in `b`: clear of every disc and name placed
   *  so far and of every distance line, the box sitting on none. */
  const free = (b: Box) =>
    !taken.some((t) => overlaps(t, b)) &&
    ![...lines.values()].some((l) => l.length >= 8 * v.sc && segmentHits(b, l.ax, l.ay, l.bx, l.by));
  /** A name's width and height, the distance under it included. */
  const nameSize = (p: Placed) => {
    const l = kmUnder(p);
    return { w: Math.max(widthOf(p.body), l?.width ?? 0), h: l ? blockH + kmH : blockH };
  };

  // The planets' names are placed next, so the Sun's and the Moon's can
  // keep clear of them and of the planets themselves. In the whole-sky view
  // every disc is reserved first and every name, the Sun's and the Moon's
  // too, takes the nearest free side of its own. A name goes over its
  // planet when the planet's line comes in from below, out of its way.
  ctx.save();
  ctx.font = font;
  if (overview) {
    const disc = (x: number, y: number, r: number): Box =>
      ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    taken.push(disc(v.cx, v.cy, v.R + 3 * v.sc));
    for (const p of placed) taken.push(disc(p.x, p.y, discReach(p)));
  }
  for (const p of placed) {
    if (!overview && (p.body === "sun" || p.body === "moon")) continue;
    const { w: width, h } = nameSize(p);
    const fromBelow = (lines.get(p)?.uy ?? 0) < -0.3;
    const spot = overview
      ? overviewName(p, gap, width, h, v, taken)
      : clearSpot(planetSpot(p, away?.get(p) ?? (fromBelow ? { ux: 0, uy: -1 } : undefined), gap), p, gap, width, h, free);
    names.set(p, spot);
    const reach = discReach(p);
    if (!overview) taken.push({ x0: p.x - reach, y0: p.y - p.r, x1: p.x + reach, y1: p.y + p.r });
    taken.push(textBox(spot, width, h));
  }
  ctx.restore();

  if (lines.size > 0) {
    ctx.save();
    ctx.globalAlpha *= lineAlpha;
    const dash = 5 * v.sc;
    for (const [p, l] of lines) {
      if (l.length >= 8 * v.sc) {
        ctx.save();
        if (l.box) {
          // The break for the distance: everything but its box.
          ctx.beginPath();
          ctx.rect(0, 0, v.w, v.h);
          ctx.rect(l.box.x0, l.box.y0, l.box.x1 - l.box.x0, l.box.y1 - l.box.y0);
          ctx.clip("evenodd");
        }
        ctx.setLineDash([dash, dash]);
        // One dash and gap a second: in a quiet window the globe is drawn
        // once a second (EarthGlobe), and then the lines simply hold still
        // rather than jumping.
        ctx.lineDashOffset = -((now / 1000) % 1) * 2 * dash;
        ctx.lineWidth = 1.2 * v.sc;
        // The Sun's and the Moon's a little brighter than the planets'.
        const near = p.body === "sun" || p.body === "moon";
        ctx.strokeStyle = `rgba(255, 255, 255, ${near ? 0.5 : 0.32})`;
        ctx.beginPath();
        ctx.moveTo(l.ax, l.ay);
        ctx.lineTo(l.bx, l.by);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = `rgba(255, 255, 255, ${near ? 0.6 : 0.42})`;
        for (const [x, y] of [[l.ax, l.ay], [l.bx, l.by]]) {
          ctx.beginPath();
          ctx.arc(x, y, 1.6 * v.sc, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (l.box) {
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
        ctx.shadowBlur = (6 * v.labelPx) / 17;
        ctx.font = kmFont;
        ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(l.text, (l.box.x0 + l.box.x1) / 2, (l.box.y0 + l.box.y1) / 2);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  for (const p of placed) {
    const { body, dir, x, y, r } = p;
    const spec = BODY[body];
    const fromCentre = Math.hypot(x - v.cx, y - v.cy);

    if (body === "sun") {
      if (!overview && fromCentre < v.R) {
        // Eclipsed by the Earth: a flare where it is about to rise over the
        // limb, fading as it goes deeper behind.
        const f = 1 - (v.R - fromCentre) / (0.2 * v.R);
        if (f <= 0) continue;
        const lx = v.cx + ((x - v.cx) / fromCentre) * v.R;
        const ly = v.cy + ((y - v.cy) / fromCentre) * v.R;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gl = ctx.createRadialGradient(lx, ly, 0, lx, ly, 150 * v.sc);
        gl.addColorStop(0, `rgba(255, 244, 214, ${0.85 * f})`);
        gl.addColorStop(1, "rgba(255, 244, 214, 0)");
        ctx.fillStyle = gl;
        ctx.fillRect(lx - 150 * v.sc, ly - 150 * v.sc, 300 * v.sc, 300 * v.sc);
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 6);
      glow.addColorStop(0, "rgba(255, 240, 200, 0.55)");
      glow.addColorStop(1, "rgba(255, 240, 200, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = spec.color;
      ctx.fill();
    } else {
      if (!overview && fromCentre < v.R + r * 0.5) continue; // behind the Earth
      if (body === "moon") {
        // Seen from the Earth, so its near side faces us, and lit by a Sun
        // far enough off to be in the same direction from both. Its axis is
        // taken as the sky's pole, which keeps its north up as in most
        // pictures of it; the true axis (the ecliptic's) leans up to 25°
        // from that, which at this size does not show.
        const toEarth: Vec3 = [-dir[0], -dir[1], -dir[2]];
        drawMoon(ctx, x, y, r, {
          eye: toEarth, earth: toEarth, sun: sunDir, pole: [0, 0, 1], ...screenAxes(dir, back, v),
        });
      } else {
        // On its own axis and lit from where the Sun is seen from it, which
        // for Mercury and Venus is far from where it is seen from here.
        const f = facings.get(body);
        const drawn =
          f !== undefined &&
          drawPlanet(ctx, body, x, y, r, {
            eye: [-dir[0], -dir[1], -dir[2]],
            sun: earthFixed(f.toSun),
            pole: earthFixed(f.pole),
            meridian: earthFixed(f.meridian),
            ...screenAxes(dir, back, v),
          });
        if (!drawn) {
          // Until its map has loaded: a plain shaded ball.
          const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
          grad.addColorStop(0, "#ffffff");
          grad.addColorStop(0.35, spec.color);
          grad.addColorStop(1, "rgba(20, 20, 30, 1)");
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
        }
      }
    }

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
    ctx.shadowBlur = (6 * v.labelPx) / 17;
    // The Sun and the Moon are named under the disc, or over it when a
    // planet moved beside it is in the way, or when its line comes in from
    // below.
    const { w: tw, h: th } = nameSize(p);
    const line = lines.get(p);
    let spot = names.get(p);
    if (!spot) {
      const under: Spot = { x, y: y + r + gap, align: "center", baseline: "top" };
      const over: Spot = { x, y: y - r - gap, align: "center", baseline: "bottom" };
      spot = clearSpot(line && line.uy < -0.3 ? over : under, p, gap, tw, th, free);
    }
    const top = textBox(spot, tw, th).y0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    writeName(
      ctx, nameOf(body), subOf(body), spot.x, top,
      spot.align, v.labelPx, sp, font, subFont, "rgba(255, 255, 255, 0.45)",
    );
    const under = kmUnder(p);
    if (under) {
      ctx.globalAlpha *= lineAlpha;
      ctx.font = kmFont;
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.fillText(under.text, spot.x, top + blockH + kmH / 2);
    }
    ctx.restore();
  }
}

interface Placed {
  body: SkyBody;
  dir: Vec3;
  x: number;
  y: number;
  r: number;
}

/** A body's distance line: from just off the Earth's edge to just off the
 *  body's, straight out from the Earth's centre, the way out and its
 *  length; the distance as written, its width, and the box it is written
 *  in on the line, or null when it goes under the name instead. */
interface DistanceLine {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ux: number;
  uy: number;
  length: number;
  text: string;
  width: number;
  box: Box | null;
}

/**
 * The distance lines of every body drawn clear of the Earth. The Moon's
 * distance is written on its line first, then the Sun's, then the
 * planets', each where its line is long enough to break for it and the
 * break lands on no disc and no distance written before it.
 */
function distanceLines(
  ctx: CanvasRenderingContext2D,
  placed: Placed[],
  v: SkyView,
  kmFont: string,
  kmPx: number,
): Map<Placed, DistanceLine> {
  const lines = new Map<Placed, DistanceLine>();
  const blocked: Box[] = placed.map((p) => {
    const reach = discReach(p);
    return { x0: p.x - reach, x1: p.x + reach, y0: p.y - p.r, y1: p.y + p.r };
  });
  const rank = (p: Placed) => (p.body === "moon" ? 0 : p.body === "sun" ? 1 : 2);
  const pad = 6 * v.sc;
  ctx.save();
  ctx.font = kmFont;
  for (const p of [...placed].sort((a, b) => rank(a) - rank(b))) {
    const km = distanceKm.get(p.body);
    if (km === undefined) continue;
    const dx = p.x - v.cx;
    const dy = p.y - v.cy;
    const d = Math.hypot(dx, dy);
    // Behind the Earth, where it is not drawn (as in drawSky).
    if (d < v.R + (p.body === "sun" ? 0 : p.r * 0.5)) continue;
    const ux = dx / d;
    const uy = dy / d;
    const a = v.R + 5 * v.sc;
    const b = d - p.r - 5 * v.sc;
    const text = distanceText(km);
    const width = ctx.measureText(text).width;
    const boxW = width + 2 * pad;
    const boxH = kmPx * 1.2 + 2 * pad;
    // How much of the line the box covers: from its middle out to where
    // the line leaves it, each way.
    const inBox = Math.min(
      Math.abs(ux) > 1e-6 ? boxW / 2 / Math.abs(ux) : Infinity,
      Math.abs(uy) > 1e-6 ? boxH / 2 / Math.abs(uy) : Infinity,
    );
    const mx = v.cx + (ux * (a + b)) / 2;
    const my = v.cy + (uy * (a + b)) / 2;
    const box: Box = { x0: mx - boxW / 2, x1: mx + boxW / 2, y0: my - boxH / 2, y1: my + boxH / 2 };
    const fits =
      b - a >= 2 * inBox + 28 * v.sc &&
      box.x0 >= 0 && box.x1 <= v.w && box.y0 >= 0 && box.y1 <= v.h &&
      !blocked.some((o) => overlaps(o, box));
    if (fits) blocked.push(box);
    lines.set(p, {
      ax: v.cx + ux * a, ay: v.cy + uy * a, bx: v.cx + ux * b, by: v.cy + uy * b,
      ux, uy, length: b - a, text, width, box: fits ? box : null,
    });
  }
  ctx.restore();
  return lines;
}

/** A distance as it is written: 368 000 km, 147,1 mill. km, 1,46 mrd. km. */
function distanceText(km: number): string {
  const nb = (x: number, digits: number) =>
    x.toLocaleString("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (km < 1e6) return `${nb(Math.round(km / 1000) * 1000, 0)} km`;
  if (km < 1e9) return `${nb(km / 1e6, km < 1e8 ? 1 : 0)} mill. km`;
  return `${nb(km / 1e9, 2)} mrd. km`;
}

/** How far a disc reaches sideways: Saturn's rings go well past it. */
function discReach(p: Placed): number {
  return p.body === "sun" || p.body === "moon" ? p.r : p.r * planetReach(p.body);
}

/**
 * The screen's right and up where a body in direction `dir` is drawn: the
 * lens lays bearing out across and height up, so they are the ways those
 * grow there. In the middle that is the camera's own east and north; out at
 * the sides of the whole-sky view it is not, and taking the camera's there
 * put the Moon's lit side wherever rounding left it.
 */
function screenAxes(dir: Vec3, back: Vec3, v: SkyView): { right: Vec3; up: Vec3 } {
  const lon = Math.atan2(dot3(dir, v.east), dot3(dir, back));
  const lat = Math.asin(Math.max(-1, Math.min(1, dot3(dir, v.north))));
  const out = (k: number, a: Vec3, b: Vec3, c: number): Vec3 =>
    [k * a[0] + c * b[0], k * a[1] + c * b[1], k * a[2] + c * b[2]];
  const level = out(Math.cos(lon), back, v.east, Math.sin(lon));
  return {
    right: out(-Math.sin(lon), back, v.east, Math.cos(lon)),
    up: out(-Math.sin(lat), level, v.north, Math.cos(lat)),
  };
}

const DIRECTIONS = [
  [0, 1], [0, -1], [1, 0], [-1, 0],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
] as const;

/** In the whole-sky view, discs drawn many times their size would overlap
 *  wherever two bodies are close in the sky, and the Earth would hide any
 *  behind it. Each is kept in the open middle between the mirror's columns
 *  and moved, in small steps, to the nearest place clear of the Earth and of
 *  the discs placed before it. Moves `bodies` in place. */
function separateOverviewDiscs(bodies: Placed[], v: SkyView): void {
  const taken = [{ x: v.cx, y: v.cy, r: v.R + 3 * v.sc }];
  const gap = 3 * v.sc;
  for (const p of bodies) {
    const r = discReach(p);
    const x0 = v.cx - v.lens.labelHalfWidth + r;
    const x1 = v.cx + v.lens.labelHalfWidth - r;
    const y0 = r;
    const y1 = v.h - r;
    p.x = Math.min(x1, Math.max(x0, p.x));
    p.y = Math.min(y1, Math.max(y0, p.y));
    const clear = (x: number, y: number) =>
      x >= x0 && x <= x1 && y >= y0 && y <= y1 &&
      taken.every((t) => Math.hypot(x - t.x, y - t.y) >= r + t.r + gap);
    if (!clear(p.x, p.y)) {
      search: for (let step = 1; step <= 16; step++) {
        const d = step * 6 * v.sc;
        for (const [sx, sy] of DIRECTIONS) {
          const k = sx && sy ? Math.SQRT1_2 : 1;
          const x = p.x + sx * k * d;
          const y = p.y + sy * k * d;
          if (!clear(x, y)) continue;
          p.x = x;
          p.y = y;
          break search;
        }
      }
    }
    taken.push({ x: p.x, y: p.y, r });
  }
}

/** A name in the whole-sky view: on the nearest side of its disc that is
 *  free and between the mirror's columns, further out a line at a time if
 *  none is; failing that anywhere on screen, and at the last under it. */
function overviewName(
  p: Placed,
  gap: number,
  w: number,
  h: number,
  v: SkyView,
  taken: Box[],
): Spot {
  const m = 10 * v.sc;
  const left = Math.max(m, v.cx - v.lens.labelHalfWidth - m);
  const right = Math.min(v.w - m, v.cx + v.lens.labelHalfWidth + m);
  const r = discReach(p);
  let onScreen: Spot | undefined;
  for (let i = 0; i < 6; i++) {
    const d = r + gap + i * (h + 2 * v.sc);
    for (const [sx, sy] of DIRECTIONS) {
      const spot: Spot = {
        x: p.x + sx * d,
        y: p.y + sy * d,
        align: sx < 0 ? "right" : sx > 0 ? "left" : "center",
        baseline: sy < 0 ? "bottom" : sy > 0 ? "top" : "middle",
      };
      const box = textBox(spot, w, h);
      if (box.x0 < left || box.x1 > right || box.y0 < m || box.y1 > v.h - m) continue;
      onScreen ??= spot;
      if (!taken.some((t) => overlaps(t, box))) return spot;
    }
  }
  return onScreen ?? { x: p.x, y: p.y + r + gap, align: "center", baseline: "top" };
}

/** Where a name is written: the point, and how the text hangs off it. */
interface Spot {
  x: number;
  y: number;
  align: "center" | "left" | "right";
  baseline: "top" | "middle" | "bottom";
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Which way a planet lies from the disc it was kept off (a unit vector). */
interface Away {
  ux: number;
  uy: number;
}

/**
 * The Sun and the Moon are drawn many times their true size, so a planet
 * near either in the real sky — Venus beside the crescent, Mercury by the
 * Sun — would land on the disc, and its name would read as the disc's. Such
 * a planet is moved just clear of the whole disc (the Moon's dark part too),
 * straight out from its centre. The planets moved, or close enough that
 * their name could touch the disc, are returned with the way to name them.
 * Moves `placed` in place.
 */
function keepOffDiscs(placed: Placed[], v: SkyView): Map<Placed, Away> {
  const discs = placed.filter((p) => {
    const fromCentre = Math.hypot(p.x - v.cx, p.y - v.cy);
    // Only the discs actually drawn, not a Sun or Moon behind the Earth.
    return (
      (p.body === "sun" && fromCentre >= v.R) ||
      (p.body === "moon" && fromCentre >= v.R + p.r * 0.5)
    );
  });
  const away = new Map<Placed, Away>();
  for (const p of placed) {
    if (p.body === "sun" || p.body === "moon") continue;
    const reach = discReach(p);
    for (const disc of discs) {
      let dx = p.x - disc.x;
      let dy = p.y - disc.y;
      if (Math.hypot(dx, dy) < 1e-3) {
        // Dead centre: out away from the Earth, so it stays in the open sky.
        dx = disc.x - v.cx;
        dy = disc.y - v.cy;
      }
      const d = Math.hypot(dx, dy);
      const ux = dx / d;
      const uy = dy / d;
      const clear = disc.r + reach + 6 * v.sc;
      if (d < clear) {
        p.x = disc.x + ux * clear;
        p.y = disc.y + uy * clear;
      }
      if (d < clear + 3 * v.labelPx) away.set(p, { ux, uy });
    }
  }
  return away;
}

/** A planet's name: under the disc, or, beside the Sun or the Moon, on the
 *  side away from it. */
function planetSpot(p: Placed, from: Away | undefined, gap: number): Spot {
  const below = p.body === "saturn" ? p.r * 1.2 : p.r;
  const side = discReach(p);
  if (!from || from.uy > 0.6) return { x: p.x, y: p.y + below + gap, align: "center", baseline: "top" };
  if (from.uy < -0.6) return { x: p.x, y: p.y - below - gap, align: "center", baseline: "bottom" };
  return from.ux > 0
    ? { x: p.x + side + gap, y: p.y, align: "left", baseline: "middle" }
    : { x: p.x - side - gap, y: p.y, align: "right", baseline: "middle" };
}

/** A name where it is `free` (clear of the discs, the names placed before
 *  it and the distance lines): at `first`, or failing that under the disc,
 *  over it, or beside it, right then left. Two planets close in the sky
 *  (Saturn and Neptune all through 2026) would otherwise write their names
 *  over each other, and a name could sit on its own line. */
function clearSpot(first: Spot, p: Placed, gap: number, w: number, h: number, free: (b: Box) => boolean): Spot {
  const side = discReach(p);
  const below = p.body === "saturn" ? p.r * 1.2 : p.r;
  const tries: Spot[] = [
    first,
    { x: p.x, y: p.y + below + gap, align: "center", baseline: "top" },
    { x: p.x, y: p.y - below - gap, align: "center", baseline: "bottom" },
    { x: p.x + side + gap, y: p.y, align: "left", baseline: "middle" },
    { x: p.x - side - gap, y: p.y, align: "right", baseline: "middle" },
  ];
  return tries.find((s) => free(textBox(s, w, h))) ?? first;
}

/** Whether the line from (ax, ay) to (bx, by) passes through `b`
 *  (Liang-Barsky: the part of it inside each edge in turn). */
function segmentHits(b: Box, ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, ax - b.x0], [dx, b.x1 - ax], [-dy, ay - b.y0], [dy, b.y1 - ay]]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** The box a name `w` wide and `h` tall covers, written at `s`. */
function textBox(s: Spot, w: number, h: number): Box {
  const x0 = s.align === "center" ? s.x - w / 2 : s.align === "right" ? s.x - w : s.x;
  const y0 = s.baseline === "top" ? s.y : s.baseline === "bottom" ? s.y - h : s.y - h / 2;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}
