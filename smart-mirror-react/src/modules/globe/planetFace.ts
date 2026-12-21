// The planets as they look: each painted from a map of it (assets/planets/,
// see planets.md there), on its real axis, turned to its real hour, and lit
// by the Sun from where it really is. So Venus and Mercury show their
// phases and Mars its gibbous face away from opposition, Uranus lies on its
// side, and Saturn's rings open as far as they really are today, with their
// shadow across the planet and the planet's across them. Drawn by the
// globe's sky (skyCanvas.ts) the same way as the Moon (moonFace.ts), with
// the steps they share in bodyMap.ts.
//
// Each face is painted once into a small canvas and laid on the screen each
// frame with one drawImage. A planet turns under its painted face: Jupiter,
// the quickest, by a third of a degree in half a minute, so a face is
// repainted about that often, a few thousand pixels each time.
import jupiterUrl from "../../assets/planets/jupiter.jpg";
import marsUrl from "../../assets/planets/mars.jpg";
import mercuryUrl from "../../assets/planets/mercury.jpg";
import neptuneUrl from "../../assets/planets/neptune.jpg";
import ringUrl from "../../assets/planets/saturn-ring.png";
import saturnUrl from "../../assets/planets/saturn.jpg";
import uranusUrl from "../../assets/planets/uranus.jpg";
import venusUrl from "../../assets/planets/venus.jpg";
import type { Planet } from "../../lib/sky";
import {
  bodyAxes, encode, FaceCache, imagePixels, inBody, keyOf, layFace, mapLevels, paintSize,
  paintUp, pickLevel, sampleMap, screenTurn, toLinear, type MapLevel,
} from "./bodyMap";
import { loadImage } from "./textures";
import { cross3, unit3, type Vec3 } from "./vec";

/** How a planet is seen. All in the same axes, any axes. */
export interface PlanetView {
  /** From the planet, unit: to the viewer and to the Sun. */
  eye: Vec3;
  sun: Vec3;
  /** Its north pole, and its longitude 0 where it crosses its equator. */
  pole: Vec3;
  meridian: Vec3;
  /** The screen's right and up, where the planet is. */
  right: Vec3;
  up: Vec3;
}

interface Look {
  url: string;
  /** Its polar radius over its equatorial one: Jupiter and Saturn are
   *  visibly squashed by their spin. */
  squash: number;
  /** How much of its light comes back as off dust on bare rock, bright
   *  right to the edge as on the Moon (Lommel-Seeliger, see moonFace.ts),
   *  and not as off cloud, which darkens towards the edge (Lambert). */
  dusty: number;
  /** Brightness over the map's own: the maps are of what each is made of,
   *  some darker than the planet looks lit in a black sky. */
  gain: number;
}

const LOOK: Record<Planet, Look> = {
  mercury: { url: mercuryUrl, squash: 1, dusty: 0.7, gain: 2 },
  venus: { url: venusUrl, squash: 1, dusty: 0.3, gain: 1.15 },
  mars: { url: marsUrl, squash: 0.994, dusty: 0.4, gain: 1.9 },
  jupiter: { url: jupiterUrl, squash: 0.935, dusty: 0, gain: 1.6 },
  saturn: { url: saturnUrl, squash: 0.902, dusty: 0, gain: 1.1 },
  uranus: { url: uranusUrl, squash: 0.977, dusty: 0, gain: 1.05 },
  neptune: { url: neptuneUrl, squash: 0.983, dusty: 0, gain: 2.4 },
};

// ------------------------------------------------------------ the rings

/** Where Saturn's ring map (saturn-ring.png) runs from and to, in Saturn's
 *  equatorial radii (60,268 km). Measured on the map: the B ring's outer
 *  edge (117,580 km) is 0.668 of the way across and the A ring's (136,775
 *  km) 0.944, and on that scale the Encke gap and the C ring's inner edge
 *  fall where they should. */
const RING_IN = 1.18;
const RING_OUT = 2.334;
/** The ring map is darker than the rings look: this brings the B ring up
 *  to about the planet's own brightness, as it is in photographs. */
const RING_GAIN = 2.5;
/** Seen from the side the Sun is not on, the rings shine only by the light
 *  that gets through them: most where they are half clear, like the
 *  Cassini division, hardly at all through the dense B ring. */
const RING_THROUGH = 0.35;

interface Rings {
  /** Out from RING_IN to RING_OUT: how much of the light they stop, seen
   *  straight on, and their colour, linear RGB. */
  alpha: Float32Array;
  color: Float32Array;
}

let rings: Rings | null = null;
let ringsLoading = false;
let ringsRetryAt = 0;

function ringMap(): Rings | null {
  if (rings || ringsLoading || Date.now() < ringsRetryAt) return rings;
  ringsLoading = true;
  loadImage(ringUrl)
    .then((img) => {
      rings = buildRings(img);
    })
    .catch(() => {
      ringsRetryAt = Date.now() + 60_000;
    })
    .finally(() => {
      ringsLoading = false;
    });
  return null;
}

/** The ring map, a strip from the inner edge to the outer, averaged down
 *  its height into one line. */
function buildRings(img: HTMLImageElement): Rings {
  const { w, h, data } = imagePixels(img);
  const alpha = new Float32Array(w);
  const color = new Float32Array(w * 3);
  for (let x = 0; x < w; x += 1) {
    let a = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let y = 0; y < h; y += 1) {
      const o = (y * w + x) * 4;
      const k = data[o + 3] / 255;
      a += k;
      r += toLinear[data[o]] * k;
      g += toLinear[data[o + 1]] * k;
      b += toLinear[data[o + 2]] * k;
    }
    alpha[x] = Math.min(0.97, a / h);
    const share = a > 0 ? RING_GAIN / a : 0;
    color[x * 3] = r * share;
    color[x * 3 + 1] = g * share;
    color[x * 3 + 2] = b * share;
  }
  return { alpha, color };
}

/** How far a planet's disc reaches from its centre, in its radii: Saturn's
 *  rings go well past it. */
export const planetReach = (body: Planet) => (body === "saturn" ? RING_OUT : 1);

// ------------------------------------------------------------ the face

/** A few faces for each planet, for when two views of it are drawn at
 *  once (the whole sky and the globe's ordinary sky as they hand over). */
const faces = new Map<Planet, FaceCache>();

/** The planet at (x, y), its equator `r` px from the middle. False while
 *  its map is still loading: the caller draws a plain disc meanwhile. */
export function drawPlanet(
  ctx: CanvasRenderingContext2D,
  body: Planet,
  x: number,
  y: number,
  r: number,
  view: PlanetView,
): boolean {
  const map = mapLevels(LOOK[body].url);
  const ring = body === "saturn" ? ringMap() : null;
  if (!map || (body === "saturn" && !ring)) return false;

  const axes = bodyAxes(view.pole, view.meridian);
  const eye = unit3(inBody(axes, view.eye));
  const sun = unit3(inBody(axes, view.sun));
  const up = paintUp(eye);
  const reach = planetReach(body);
  const size = paintSize(ctx, 2 * reach * r);
  const key = `${size}|${keyOf(eye)}|${keyOf(sun)}`;
  let cache = faces.get(body);
  if (!cache) faces.set(body, (cache = new FaceCache(2)));
  const face = cache.get(key, () => paintFace(body, size, eye, sun, up, map, ring));
  layFace(ctx, face, x, y, reach * r, screenTurn(axes, up, view.right, view.up));
  return true;
}

/**
 * The face, `size` px square with the planet's north up, in its own axes
 * (z to its north pole). Each pixel's line of sight is followed in: where
 * it meets the planet (an ellipsoid, squashed at the poles) that is lit by
 * the Sun unless the rings are between; where it crosses the rings'
 * plane in front of the planet, or beside it, the rings are laid over,
 * dark where the planet's shadow falls on them.
 */
function paintFace(
  body: Planet,
  size: number,
  eye: Vec3,
  sun: Vec3,
  up: Vec3,
  map: MapLevel[],
  ring: Rings | null,
): HTMLCanvasElement {
  const { squash: c, dusty, gain } = LOOK[body];
  const reach = planetReach(body);
  const right = cross3(up, eye);
  // Three by three samples a pixel while small (the usual size), two by
  // two past that.
  const SS = size <= 64 ? 3 : 2;
  const n = SS * SS;
  const lv = pickLevel(map, (size / reach) * SS);
  const albedo = new Float32Array(3);

  // The planet is a unit ball once heights along its axis are divided by
  // `c`: the lines of sight and to the Sun, so measured.
  const ez = eye[2] / c;
  const eyeA = eye[0] * eye[0] + eye[1] * eye[1] + ez * ez;
  const sz = sun[2] / c;
  const sunA = sun[0] * sun[0] + sun[1] * sun[1] + sz * sz;

  // The rings: seen from nearly edge on they are left out (they would be a
  // line under a pixel wide). Seen at a slant their light is spread over
  // less of the view and stopped over a longer path, so thin parts look
  // denser the flatter they lie (1 - (1 - a)^(1/mu)); lit, they throw the
  // light back as dust does, about as bright from any angle
  // (Lommel-Seeliger: 2 mu0 / (mu0 + mu)).
  const ringOn = ring !== null && Math.abs(eye[2]) > 1e-3;
  const mu = Math.abs(eye[2]);
  const mu0 = Math.max(1e-3, Math.abs(sun[2]));
  const litSide = sun[2] * eye[2] > 0;
  const ringLit = litSide ? (2 * mu0) / (mu0 + mu) : 0;
  const bins = ring ? ring.alpha.length : 0;
  const ringBin = (rho: number) =>
    rho < RING_IN || rho >= RING_OUT ? -1 : Math.floor(((rho - RING_IN) / (RING_OUT - RING_IN)) * bins);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(size, size);
  const out = img.data;

  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      // Light and coverage, the light weighted by its coverage.
      let pr = 0;
      let pg = 0;
      let pb = 0;
      let pa = 0;
      for (let sj = 0; sj < SS; sj += 1) {
        for (let si = 0; si < SS; si += 1) {
          const u = (((i + (si + 0.5) / SS) * 2) / size - 1) * reach;
          const v = (1 - ((j + (sj + 0.5) / SS) * 2) / size) * reach;
          const qx = u * right[0] + v * up[0];
          const qy = u * right[1] + v * up[1];
          const qz = u * right[2] + v * up[2];

          // The planet, where the line of sight meets it nearest the eye.
          const qzs = qz / c;
          const B = 2 * (qx * eye[0] + qy * eye[1] + qzs * ez);
          const C = qx * qx + qy * qy + qzs * qzs - 1;
          const disc = B * B - 4 * eyeA * C;
          const onPlanet = disc >= 0;
          let tp = 0;
          let hr = 0;
          let hg = 0;
          let hb = 0;
          if (onPlanet) {
            tp = (-B + Math.sqrt(disc)) / (2 * eyeA);
            const px = qx + tp * eye[0];
            const py = qy + tp * eye[1];
            const pz = qz + tp * eye[2];
            const nzs = pz / (c * c);
            const nl = Math.hypot(px, py, nzs);
            const nx = px / nl;
            const ny = py / nl;
            const nz = nzs / nl;
            const muE = Math.max(1e-3, nx * eye[0] + ny * eye[1] + nz * eye[2]);
            const muS = nx * sun[0] + ny * sun[1] + nz * sun[2];
            if (muS > 0) {
              let light = (1 - dusty) * muS + (2 * dusty * muS) / (muS + muE);
              // The rings' shadow: where the way to the Sun crosses them.
              if (ring) {
                const s = -pz / sun[2];
                if (s > 0) {
                  const k = ringBin(Math.hypot(px + s * sun[0], py + s * sun[1]));
                  if (k >= 0) light *= (1 - ring.alpha[k]) ** (1 / mu0);
                }
              }
              sampleMap(lv, px, py, pz / c, albedo);
              light *= gain;
              hr = albedo[0] * light;
              hg = albedo[1] * light;
              hb = albedo[2] * light;
            }
          }

          // The rings, where the line of sight crosses their plane.
          let ra = 0;
          let rr = 0;
          let rg = 0;
          let rb = 0;
          let tr = 0;
          if (ringOn) {
            tr = -qz / eye[2];
            const rx = qx + tr * eye[0];
            const ry = qy + tr * eye[1];
            const k = ringBin(Math.hypot(rx, ry));
            const a0 = k >= 0 ? ring.alpha[k] : 0;
            if (a0 > 0.002) {
              ra = 1 - (1 - a0) ** (1 / mu);
              let light = litSide ? ringLit : RING_THROUGH * 4 * a0 * (1 - a0);
              // The planet's shadow: the way to the Sun meets the planet.
              const sb = 2 * (rx * sun[0] + ry * sun[1]);
              const sc = rx * rx + ry * ry - 1;
              if (sb < 0 && sb * sb >= 4 * sunA * sc) light *= 0.02;
              rr = ring.color[k * 3] * light;
              rg = ring.color[k * 3 + 1] * light;
              rb = ring.color[k * 3 + 2] * light;
            }
          }

          if (onPlanet) {
            // The rings over the planet where they are nearer the eye.
            const over = ra > 0 && tr > tp ? ra : 0;
            pr += rr * over + hr * (1 - over);
            pg += rg * over + hg * (1 - over);
            pb += rb * over + hb * (1 - over);
            pa += 1;
          } else if (ra > 0) {
            pr += rr * ra;
            pg += rg * ra;
            pb += rb * ra;
            pa += ra;
          }
        }
      }
      if (pa <= 0) continue;
      const o = (j * size + i) * 4;
      out[o] = encode(pr / pa);
      out[o + 1] = encode(pg / pa);
      out[o + 2] = encode(pb / pa);
      out[o + 3] = Math.round((pa / n) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
