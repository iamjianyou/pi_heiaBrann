// The Moon as it looks: NASA's map of it (assets/earth/moon.jpg, see
// moon.md there) turned to whoever is looking and lit by the Sun pixel by
// pixel, so the dark seas, the bright rayed craters and the line between
// day and night all sit where they really are. Drawn by the globe's sky
// (skyCanvas.ts) and by the flight out (spaceFlight.ts); the planets are
// painted the same way (planetFace.ts), with the steps shared in bodyMap.ts.
//
// Each face is painted once into a small canvas and kept while the view
// holds still: the globe's Moon changes only as the sky moves, every 30 s,
// and is laid on the screen each frame with one drawImage, which the Pi
// barely notices. Until the map has loaded, the plain disc with its phase
// stands in.
import moonUrl from "../../assets/earth/moon.jpg";
import {
  bodyAxes, encode, FaceCache, inBody, keyOf, layFace, mapLevels, paintSize, paintUp,
  pickLevel, sampleMap, screenTurn, type MapLevel,
} from "./bodyMap";
import { cross3, dot3, unit3, type Vec3 } from "./vec";

/** How the Moon is seen. All in the same axes, any axes. */
export interface MoonView {
  /** From the Moon, unit: to the viewer, to the Sun and to the Earth. */
  eye: Vec3;
  sun: Vec3;
  earth: Vec3;
  /** Its spin axis, to its north pole. */
  pole: Vec3;
  /** The screen's right and up, where the Moon is. */
  right: Vec3;
  up: Vec3;
}

/** The Moon at (x, y), `r` px round. */
export function drawMoon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  view: MoonView,
) {
  const lit = Math.max(-1, Math.min(1, dot3(view.eye, view.sun)));
  // A faint glow round it, as the Moon has in a dark sky, by how much of
  // the face is lit: none at new moon, the most at full.
  const glow = 0.1 * ((1 + lit) / 2);
  if (glow > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 2.6);
    g.addColorStop(0, `rgba(225, 230, 240, ${glow})`);
    g.addColorStop(1, "rgba(225, 230, 240, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
    ctx.restore();
  }
  if (drawFace(ctx, x, y, r, view)) return;

  // The stand-in: where the sunlit limb faces on screen, and the
  // Sun-Moon-viewer angle (0 full, pi new).
  const along = dot3(view.sun, view.eye);
  const t: Vec3 = [
    view.sun[0] - along * view.eye[0],
    view.sun[1] - along * view.eye[1],
    view.sun[2] - along * view.eye[2],
  ];
  const limb = Math.atan2(-dot3(t, view.up), dot3(t, view.right));
  drawPhase(ctx, x, y, r, limb, Math.acos(lit));
}

/** The plain Moon with its phase: `limb` is the screen angle the sunlit
 *  side faces, `phase` the Sun-Moon-viewer angle (0 = full, pi = new). */
function drawPhase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  limb: number,
  phase: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(limb);
  // The night side, faintly lit by the Earth.
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(48, 52, 62, 0.95)";
  ctx.fill();
  // The day side: the sunward half, closed by the terminator — an ellipse
  // whose width is cos(phase), bulging past the middle when gibbous.
  const k = Math.cos(phase);
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
  for (let i = 0; i <= 32; i++) {
    const t = Math.PI / 2 + (Math.PI * i) / 32;
    ctx.lineTo(r * k * Math.cos(t), r * Math.sin(t));
  }
  ctx.closePath();
  const lit = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
  lit.addColorStop(0, "#f4f2ec");
  lit.addColorStop(1, "#b9b6ad");
  ctx.fillStyle = lit;
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------ the face

// The Moon's own axes: x to the middle of the side that faces the Earth
// (0°, 0°), y to 90°E (Mare Crisium's side, on the right as the Earth
// sees it with north up), z to its north pole.

const faces = new FaceCache(4);

function drawFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  view: MoonView,
): boolean {
  // Scaled so the brightest of it (bar the odd fresh crater) is near
  // white, the highlands a bright grey and the seas dark, as the Moon looks
  // in a photograph of it.
  const map = mapLevels(moonUrl, 0.005);
  if (!map) return false;

  const axes = bodyAxes(view.pole, view.earth);
  const eye = unit3(inBody(axes, view.eye));
  const sun = unit3(inBody(axes, view.sun));
  const earth = unit3(inBody(axes, view.earth));
  const up = paintUp(eye);
  const size = paintSize(ctx, 2 * r);
  const key = `${size}|${keyOf(eye)}|${keyOf(sun)}|${keyOf(earth)}`;
  const face = faces.get(key, () => paintFace(size, eye, sun, earth, up, map));
  layFace(ctx, face, x, y, r, screenTurn(axes, up, view.right, view.up));
  return true;
}

/** How the surface throws light back: the lunar-Lambert blend, mostly
 *  Lommel-Seeliger, which is why the full Moon is about as bright at its
 *  edge as in its middle rather than a shaded ball. */
const LUNAR_LAMBERT = 0.7;
/** The night side: a floor, so the whole disc still reads against the
 *  stars (as the plain stand-in's rgba(48, 52, 62) did), and the Earth's
 *  light on it, strongest at a thin crescent when the Earth seen from the
 *  Moon is full. Both bluish, the colour of earthlight. */
const NIGHT_FLOOR = 0.02;
const EARTHSHINE = 0.035;
const NIGHT_TINT: Vec3 = [0.78, 0.86, 1.1];

function paintFace(size: number, eye: Vec3, sun: Vec3, earth: Vec3, up: Vec3, map: MapLevel[]): HTMLCanvasElement {
  const right = cross3(up, eye);
  // Two by two samples a pixel.
  const SS = 2;
  const lv = pickLevel(map, size * SS);
  const earthLit = (1 - dot3(sun, earth)) / 2;
  const half = size / 2;
  const albedo = new Float32Array(3);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(size, size);
  const out = img.data;

  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      // Coverage of the round edge, from the pixel centre's distance.
      const cu = (i + 0.5 - half) / half;
      const cv = (half - j - 0.5) / half;
      const alpha = Math.min(1, Math.max(0, (1 - Math.hypot(cu, cv)) * half + 0.5));
      if (alpha <= 0) continue;
      let cr = 0;
      let cg = 0;
      let cb = 0;
      for (let sj = 0; sj < SS; sj += 1) {
        for (let si = 0; si < SS; si += 1) {
          let u = (i + (si + 0.5) / SS - half) / half;
          let v = (half - j - (sj + 0.5) / SS) / half;
          const d2 = u * u + v * v;
          if (d2 > 0.998) {
            const k = Math.sqrt(0.998 / d2);
            u *= k;
            v *= k;
          }
          const mu = Math.sqrt(Math.max(0, 1 - u * u - v * v));
          const nx = u * right[0] + v * up[0] + mu * eye[0];
          const ny = u * right[1] + v * up[1] + mu * eye[1];
          const nz = u * right[2] + v * up[2] + mu * eye[2];
          sampleMap(lv, nx, ny, nz, albedo);

          const mu0 = nx * sun[0] + ny * sun[1] + nz * sun[2];
          const day = mu0 > 0 ? (1 - LUNAR_LAMBERT) * mu0 + (2 * LUNAR_LAMBERT * mu0) / (mu0 + mu) : 0;
          const night =
            NIGHT_FLOOR + EARTHSHINE * earthLit * Math.max(0, nx * earth[0] + ny * earth[1] + nz * earth[2]);
          cr += albedo[0] * (day + night * NIGHT_TINT[0]);
          cg += albedo[1] * (day + night * NIGHT_TINT[1]);
          cb += albedo[2] * (day + night * NIGHT_TINT[2]);
        }
      }
      const n = SS * SS;
      const o = (j * size + i) * 4;
      out[o] = encode(cr / n);
      out[o + 1] = encode(cg / n);
      out[o + 2] = encode(cb / n);
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
