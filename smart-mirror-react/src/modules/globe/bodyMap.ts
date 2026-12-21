// What the Moon (moonFace.ts) and the planets (planetFace.ts) are painted
// from, and the steps every painted face shares.
//
// A map is loaded once and kept in linear light, at full size and at halves
// down to 64 px wide, so a small disc reads a small level and does not
// shimmer. A face is painted into a small canvas with the body's north
// straight up, in the body's own axes, then turned to where its north lies
// on the screen: one painted face serves however the screen is turned.
import { loadImage } from "./textures";
import { cross3, dot3, unit3, type Vec3 } from "./vec";

// ---------------------------------------------------------------- the maps

/** A map in linear light, RGB, rows from the north pole down, columns east
 *  from 180°W. */
export interface MapLevel {
  w: number;
  h: number;
  px: Float32Array;
}

const maps = new Map<string, { levels: MapLevel[] | null; loading: boolean; retryAt: number }>();

/**
 * The map at `url` and its halves, or null until it has loaded. With
 * `white`, the map is scaled so all but that share of its pixels (the odd
 * fresh crater) is at most white, as the Moon looks in a photograph of it.
 */
export function mapLevels(url: string, white?: number): MapLevel[] | null {
  let entry = maps.get(url);
  if (!entry) maps.set(url, (entry = { levels: null, loading: false, retryAt: 0 }));
  if (entry.levels || entry.loading || Date.now() < entry.retryAt) return entry.levels;
  const e = entry;
  e.loading = true;
  loadImage(url)
    .then((img) => {
      e.levels = buildLevels(img, white);
    })
    .catch(() => {
      // Try again in a minute rather than on every frame.
      e.retryAt = Date.now() + 60_000;
    })
    .finally(() => {
      e.loading = false;
    });
  return null;
}

/** An image's pixels, RGBA. */
export function imagePixels(img: HTMLImageElement): { w: number; h: number; data: Uint8ClampedArray } {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

export const toLinear = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

const SRGB_STEPS = 4096;
const toSrgb = new Uint8ClampedArray(SRGB_STEPS).map((_, i) => {
  const c = i / (SRGB_STEPS - 1);
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
});

/** A linear value as an sRGB byte, white and over as 255. */
export const encode = (c: number) => toSrgb[Math.min(SRGB_STEPS - 1, Math.max(0, Math.round(c * (SRGB_STEPS - 1))))];

function buildLevels(img: HTMLImageElement, white?: number): MapLevel[] {
  const { w, h, data: src } = imagePixels(img);
  const px = new Float32Array(w * h * 3);
  let gain = 1;
  if (white !== undefined) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < w * h; i += 1) {
      hist[Math.round(0.2126 * src[i * 4] + 0.7152 * src[i * 4 + 1] + 0.0722 * src[i * 4 + 2])] += 1;
    }
    let seen = 0;
    let top = 255;
    while (top > 0 && seen < w * h * white) seen += hist[top--];
    gain = 1 / Math.max(0.05, toLinear[top]);
  }
  for (let i = 0; i < w * h; i += 1) {
    px[i * 3] = toLinear[src[i * 4]] * gain;
    px[i * 3 + 1] = toLinear[src[i * 4 + 1]] * gain;
    px[i * 3 + 2] = toLinear[src[i * 4 + 2]] * gain;
  }
  const out: MapLevel[] = [{ w, h, px }];
  while (out[out.length - 1].w > 64) out.push(halve(out[out.length - 1]));
  return out;
}

function halve(a: MapLevel): MapLevel {
  const w = a.w >> 1;
  const h = a.h >> 1;
  const px = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i0 = (2 * y * a.w + 2 * x) * 3;
      const i1 = i0 + a.w * 3;
      for (let k = 0; k < 3; k += 1) {
        px[(y * w + x) * 3 + k] = (a.px[i0 + k] + a.px[i0 + 3 + k] + a.px[i1 + k] + a.px[i1 + 3 + k]) / 4;
      }
    }
  }
  return { w, h, px };
}

/** The level with at least one texel a sample across the middle of a face
 *  `samples` wide (half the map's width spans it). */
export function pickLevel(levels: MapLevel[], samples: number): MapLevel {
  let lv = levels[0];
  for (const l of levels) if (l.w / 2 >= samples) lv = l;
  return lv;
}

/** The map where the unit vector (nx, ny, nz), in the body's axes, meets
 *  the surface: bilinear, wrapping round in longitude. Written to `out`. */
export function sampleMap(lv: MapLevel, nx: number, ny: number, nz: number, out: Float32Array) {
  const { w: mw, h: mh, px: mp } = lv;
  const fx = (Math.atan2(ny, nx) / (2 * Math.PI) + 0.5) * mw - 0.5;
  const fy = (0.5 - Math.asin(Math.max(-1, Math.min(1, nz))) / Math.PI) * mh - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.min(mh - 1, Math.max(0, Math.floor(fy)));
  const y1 = Math.min(mh - 1, y0 + 1);
  const tx = fx - x0;
  const ty = Math.min(1, Math.max(0, fy - y0));
  const xa = ((x0 % mw) + mw) % mw;
  const xc = (xa + 1) % mw;
  const a = (y0 * mw + xa) * 3;
  const b = (y0 * mw + xc) * 3;
  const c = (y1 * mw + xa) * 3;
  const d = (y1 * mw + xc) * 3;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  out[0] = mp[a] * w00 + mp[b] * w10 + mp[c] * w01 + mp[d] * w11;
  out[1] = mp[a + 1] * w00 + mp[b + 1] * w10 + mp[c + 1] * w01 + mp[d + 1] * w11;
  out[2] = mp[a + 2] * w00 + mp[b + 2] * w10 + mp[c + 2] * w01 + mp[d + 2] * w11;
}

// ------------------------------------------------------------ the faces

/** A body's own axes: z to its north pole, x to its longitude 0, y to 90°E. */
export interface BodyAxes {
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

/** The axes of a body with this `pole`, longitude 0 the way `zero` lies
 *  across it (any direction not along the pole will do). */
export function bodyAxes(pole: Vec3, zero: Vec3): BodyAxes {
  const z = unit3(pole);
  let x = zero;
  if (Math.hypot(...cross3(z, x)) < 1e-6) x = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  x = unit3(cross3(cross3(z, x), z)); // across the axis
  return { x, y: cross3(z, x), z };
}

/** `v` in the body's axes. */
export const inBody = (a: BodyAxes, v: Vec3): Vec3 => [dot3(v, a.x), dot3(v, a.y), dot3(v, a.z)];

/** The way up a face is painted, in the body's axes: its north as seen
 *  from `eye`; seen from over a pole, any way across the line of sight. */
export function paintUp(eye: Vec3): Vec3 {
  const up: Vec3 = [-eye[2] * eye[0], -eye[2] * eye[1], 1 - eye[2] * eye[2]];
  return unit3(Math.hypot(...up) < 1e-3 ? cross3(eye, [1, 0, 0]) : up);
}

/** How far to turn a face painted with `up` (body axes) so it lies right
 *  on a screen whose right and up, where it is drawn, are `right` and
 *  `screenUp` (the axes `a` is in). */
export function screenTurn(a: BodyAxes, up: Vec3, right: Vec3, screenUp: Vec3): number {
  const onScreen: Vec3 = [
    up[0] * a.x[0] + up[1] * a.y[0] + up[2] * a.z[0],
    up[0] * a.x[1] + up[1] * a.y[1] + up[2] * a.z[1],
    up[0] * a.x[2] + up[1] * a.y[2] + up[2] * a.z[2],
  ];
  return Math.atan2(-dot3(onScreen, screenUp), dot3(onScreen, right)) + Math.PI / 2;
}

/** The size to paint a face drawn `across` px wide: in device pixels, in
 *  steps of about a tenth so one that grows or shrinks (on the flight) is
 *  not repainted for every pixel, and at most 320. */
export function paintSize(ctx: CanvasRenderingContext2D, across: number): number {
  const m = ctx.getTransform();
  const device = across * Math.hypot(m.a, m.b);
  return Math.min(320, Math.max(8, Math.ceil(2 ** (Math.ceil(Math.log2(Math.max(1, device)) * 8) / 8))));
}

/** A direction as a cache key, to about a quarter of a degree. */
export const keyOf = (v: Vec3) => `${Math.round(v[0] * 256)},${Math.round(v[1] * 256)},${Math.round(v[2] * 256)}`;

/** Painted faces, the most recently used last. Two callers can draw in
 *  the same frame (the globe's sky and the flight hand over by fading), so
 *  a few are kept rather than one. */
export class FaceCache {
  private faces: { key: string; canvas: HTMLCanvasElement }[] = [];
  constructor(private keep: number) {}

  get(key: string, paint: () => HTMLCanvasElement): HTMLCanvasElement {
    const at = this.faces.findIndex((f) => f.key === key);
    if (at >= 0) {
      const [face] = this.faces.splice(at, 1);
      this.faces.push(face);
      return face.canvas;
    }
    const canvas = paint();
    this.faces.push({ key, canvas });
    if (this.faces.length > this.keep) this.faces.shift();
    return canvas;
  }
}

/** Lay a painted face on the screen: centred on (x, y), `half` px from the
 *  middle to each side, turned by `turn`. */
export function layFace(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  half: number,
  turn: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvas, -half, -half, 2 * half, 2 * half);
  ctx.restore();
}
