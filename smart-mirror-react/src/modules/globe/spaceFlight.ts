/**
 * The flight out: from the turning Earth back and back — past the Moon, the
 * planets on their orbits, the comets' cloud, the Sun's neighbours, up out of
 * the Milky Way, through the galaxies round it and the web they hang in, to
 * the edge of everything that can be seen — and home again.
 *
 * It is one camera pulling away through things that are really there in three
 * dimensions (flightPath.ts has its road; universe.ts what stands along it),
 * so each scale shrinks into the next in front of you. The planets and the
 * Moon are where they are today (lib/sky.ts), at their true distances: the
 * emptiness between things is the point. Names sit beside objects, while
 * the globe's persistent distance ruler tracks the camera.
 *
 * The stars, belts and galaxies are points drawn by the GPU on the globe's
 * own WebGL canvas, after its sky; the orbits, the planets and the names go
 * on the 2D canvas over it.
 */
import { obliquity, solarSystem } from "../../lib/sky";
import {
  AU_KM,
  blendBasis,
  EARTH_KM,
  ease,
  flightCamera,
  flightReach,
  fromAxes,
  localCamera,
  LY_KM,
  restDistance,
  skyAxes,
  WORLD,
  type Basis,
  type FlightCamera,
  type FlightClock,
  type LocalCamera,
  type SkyAxes,
} from "./flightPath";
import { compile } from "./shader";
import { drawMoon } from "./moonFace";
import { BODY, nameBlockHeight, subLine, subPx, writeName, type Named } from "./skyCanvas";
import { LABEL_HALF_FRACTION, SKY_FOCAL } from "./skyLens";
import {
  cachedCloud,
  cacheCloud,
  CLUSTER_MARKS,
  cloud,
  DIPPER_LINE,
  DIPPER_MARK,
  GALAXY_MARKS,
  POINT_FLOATS,
  SATELLITE_MARKS,
  STAR_MARKS,
  SUN_FROM_CENTRE,
  UNIVERSE_RADIUS,
  type Cloud,
  type CloudName,
  type Mark,
} from "./universe";
import { cross3, dot3, scale3, sub3, unit3, type Vec3 } from "./vec";

/** Where the flight wrote its names in its last frame, and when. The
 *  constellations' names (constellations.ts) keep clear of them: they are
 *  placed before the flight's in each frame, so they go by the frame
 *  before, which at the flight's pace is the same place. */
export const flightNames: { at: number; boxes: [number, number, number, number][] } = {
  at: -Infinity,
  boxes: [],
};

const MOON_KM = 1737;

/** Shown between two distances: fading in from `a` to `b`, out from `c` to
 *  `d` (log10 km out). */
type Band = [number, number, number, number];
const band = (x: number, [a, b, c, d]: Band) => ease(a, b, x) * (1 - ease(c, d, x));
const NEVER = 99;

// ----- The points -----------------------------------------------------------

interface Layer {
  cloud: CloudName;
  axes: keyof SkyAxes;
  /** The unit its points are in, km. */
  unitKm: number;
  show: Band;
  /** A point's size on screen, px at 1080p: never smaller than the first,
   *  nor bigger than the second — or the third, for the wide soft glows. */
  dot: [number, number, number];
  /** Points this wide or wider (in the layer's unit) are glows. */
  glowFrom: number;
  /** Nothing nearer the camera than this is drawn (the layer's unit): a
   *  point passing right by the lens would fill the screen. */
  near: number;
  gain: number;
}

const KLY = 1000 * LY_KM;
const MLY = 1e6 * LY_KM;

// Start once per page, before the flight. The CPU data survives globe
// visits; only the buffers themselves belong to the current WebGL context.
let preparationTried = false;
let preparing = false;
function prepareClouds(): void {
  if (preparationTried) return;
  preparationTried = true;
  try {
    const worker = new Worker(new URL("./universe.worker.ts", import.meta.url), { type: "module" });
    const finish = () => {
      preparing = false;
      worker.terminate();
    };
    preparing = true;
    worker.onmessage = ({ data }: MessageEvent<"ready" | (Cloud & { name: CloudName })>) => {
      if (data === "ready") finish();
      else cacheCloud(data.name, data);
    };
    // Keep the synchronous path for browsers that cannot start the worker.
    worker.onerror = finish;
    worker.onmessageerror = finish;
  } catch {
    preparing = false;
  }
}

// Each layer comes in as the camera reaches its scale and goes as it has
// shrunk to a speck in the next. They are drawn in this order, light added
// to light, so the order does not show.
const LAYERS: Layer[] = [
  { cloud: "asteroidBelt", axes: "ecliptic", unitKm: AU_KM, show: [8, 8.4, 9.5, 10], dot: [1.5, 3, 3], glowFrom: NEVER, near: 0.05, gain: 1.8 },
  { cloud: "kuiperBelt", axes: "ecliptic", unitKm: AU_KM, show: [9.4, 9.8, 10.8, 11.3], dot: [1.5, 3, 3], glowFrom: NEVER, near: 1, gain: 1.6 },
  { cloud: "oortCloud", axes: "ecliptic", unitKm: 1000 * AU_KM, show: [11.7, 12.5, 13.7, 14.3], dot: [1.6, 4, 4], glowFrom: NEVER, near: 0.3, gain: 1.3 },
  { cloud: "nearStars", axes: "galactic", unitKm: LY_KM, show: [12.7, 13.3, 15.6, 16.3], dot: [1.8, 13, 13], glowFrom: NEVER, near: 0.3, gain: 1 },
  { cloud: "farStars", axes: "galactic", unitKm: LY_KM, show: [14.8, 15.6, 17.2, 17.8], dot: [1.7, 9, 30], glowFrom: 20, near: 20, gain: 1 },
  { cloud: "milkyWay", axes: "galactic", unitKm: KLY, show: [15.9, 16.9, 18.68, 19.25], dot: [1.7, 5, 70], glowFrom: 2, near: 0.6, gain: 1 },
  { cloud: "milkyWayFar", axes: "galactic", unitKm: MLY, show: [18.68, 19.25, 21, 21.7], dot: [1.5, 5, 5], glowFrom: NEVER, near: 0.02, gain: 1 },
  { cloud: "localGroup", axes: "galactic", unitKm: MLY, show: [18.5, 19.1, 21, 21.7], dot: [1.6, 7, 7], glowFrom: NEVER, near: 0.02, gain: 1 },
  { cloud: "localUniverse", axes: "galactic", unitKm: MLY, show: [19.9, 20.7, 22.02, 22.95], dot: [1.6, 7, 7], glowFrom: NEVER, near: 2, gain: 1 },
  { cloud: "cosmicWeb", axes: "galactic", unitKm: 1000 * MLY, show: [21.65, 22.75, NEVER, NEVER + 1], dot: [1.5, 6, 6], glowFrom: NEVER, near: 0.05, gain: 1 },
];

// A point is placed by the GPU from its own numbers and the camera's, both
// in the layer's unit, so the Milky Way's stars and the planets' belts each
// keep their precision however far apart the two scales are.
const POINT_VERTEX = `
attribute vec3 aAt;
attribute float aWide;
attribute vec3 aTint;
uniform mat3 uTurn;   // the layer's axes to the camera's: right, up, back
uniform vec3 uEye;    // the camera, in the layer's axes and unit
uniform vec2 uMiddle; // where it looks, in clip space
uniform vec2 uLens;   // its focal length over half the screen, x and y
uniform float uFocal; // and in buffer px
uniform vec4 uDot;    // px: smallest, biggest, biggest glow; glows from width
uniform float uNear;
uniform float uGain;
varying vec3 vTint;
varying float vSoft;
void main() {
  vec3 p = uTurn * (aAt - uEye);
  float depth = -p.z;
  float px = aWide * uFocal / max(depth, 1e-6);
  float cap = aWide >= uDot.w ? uDot.z : uDot.y;
  float size = clamp(px, uDot.x, cap);
  // Too far to have a size, a point keeps its dot but gives less light, so
  // distance still reads; passing the lens it fades rather than swells.
  float faint = clamp(px / uDot.x, 0.3, 1.0);
  float close = smoothstep(uNear, 2.0 * uNear, depth);
  vTint = aTint * (uGain * faint * close);
  vSoft = smoothstep(3.0, 8.0, size);
  gl_PointSize = size;
  gl_Position = depth > 0.0
    ? vec4(uMiddle + uLens * p.xy / depth, 0.0, 1.0)
    : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const POINT_FRAGMENT = `
precision mediump float;
varying vec3 vTint;
varying float vSoft;
void main() {
  vec2 q = 2.0 * gl_PointCoord - 1.0;
  float a = max(0.0, 1.0 - dot(q, q));
  // A small dot is a few pixels and needs all its light; a big one is a
  // glow, and must fall away to nothing at its edge.
  gl_FragColor = vec4(vTint * mix(a, a * a, vSoft), 1.0);
}
`;

// ----- What one frame of it needs, and gives --------------------------------

export interface FlightInput {
  /** Seconds before (negative) or after the flight's far end. */
  at: number;
  held: boolean;
  now: Date;
  /** The screen, CSS px, and where the globe's centre is on it. */
  w: number;
  h: number;
  cx: number;
  cy: number;
  /** The WebGL canvas's pixels per CSS px. */
  dpr: number;
  /** The globe's own camera, and how many times its ordinary size it would
   *  draw the Earth: where the flight leaves from and comes home to. */
  globe: Basis;
  zoom: number;
  /** The globe's camera for its sky, which it keeps level. */
  sky: Basis;
  gmst: number;
  toJ2000: (v: Vec3) => Vec3;
  /** The Moon from the Earth's centre: which way (world axes), how far. */
  moonDir: Vec3;
  moonKm: number;
}

export interface FlightFrame {
  /** How far out, log10 km. */
  logKm: number;
  /** How far the flight has taken the view over from the globe, 0 to 1. */
  hold: number;
  camera: FlightCamera;
  /** The Earth as the globe's shader should draw it: its camera axes and
   *  how many times its ordinary size — past nothing at all, far enough. */
  earth: Basis;
  zoom: number;
  /** False once the Earth is under half a pixel: a dot is drawn instead. */
  earthShown: boolean;
  /** The camera the star map is to be seen through, and how bright: the
   *  picture is the sky from HERE, so it goes as the Sun falls behind. */
  sky: Basis;
  skyGain: number;
  /** How much of the globe's own Sun, Moon and planets to draw: they are
   *  far bigger than life, and give way to the real ones. */
  globeSky: number;
  // And for the two drawing passes below.
  input: FlightInput;
  axes: SkyAxes;
  sun: Vec3;
  focal: number;
  awayKm: number;
  speed: number;
}

export type SpaceFlight = NonNullable<ReturnType<typeof createSpaceFlight>>;

/**
 * Set the flight up on the globe's WebGL context. Null if the GPU will not
 * take its little shader: the globe then just turns, as it did before.
 */
export function createSpaceFlight(
  gl: WebGLRenderingContext,
  clock: FlightClock,
  radiusFrac: number,
) {
  let program: WebGLProgram;
  try {
    program = gl.createProgram()!;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, POINT_VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, POINT_FRAGMENT));
    // Fixed places, so the globe's own single attribute (0) can be put back
    // after the points without asking where anything went.
    gl.bindAttribLocation(program, 0, "aAt");
    gl.bindAttribLocation(program, 1, "aWide");
    gl.bindAttribLocation(program, 2, "aTint");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
    }
  } catch (err) {
    console.warn("[earthglobe] space flight unavailable — the globe just turns", err);
    return null;
  }
  const u = (name: string) => gl.getUniformLocation(program, name);
  const uTurn = u("uTurn");
  const uEye = u("uEye");
  const uMiddle = u("uMiddle");
  const uLens = u("uLens");
  const uFocal = u("uFocal");
  const uDot = u("uDot");
  const uNear = u("uNear");
  const uGain = u("uGain");
  const biggestDot = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
  const turn = new Float32Array(9);
  prepareClouds();

  // The renderer never waits for a cloud that is still being prepared.
  // A held preview can open directly on a deep scene, unlike a normal leg.
  const buffers = new Map<CloudName, { buffer: WebGLBuffer; count: number }>();
  const bufferOf = (name: CloudName) => {
    let b = buffers.get(name);
    if (!b) {
      const points = cachedCloud(name) ?? (preparing ? undefined : cloud(name));
      if (!points) return undefined;
      const { data, count } = points;
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      b = { buffer, count };
      buffers.set(name, b);
    }
    return b;
  };

  const restKm = restDistance(radiusFrac, 1);
  const restLog = Math.log10(restKm);
  const reach = flightReach(clock, restKm);

  // The planets barely move in half a minute; the camera and the Earth's
  // turn under the sky use the time of every frame.
  let systemAt = -Infinity;
  let system: ReturnType<typeof solarSystem> = [];
  let tilt = 0;

  /** This frame of the flight; null while it has not left the globe. */
  const frame = (input: FlightInput): FlightFrame | null => {
    const logKm = reach.log(input.at);
    const outKm = 10 ** logKm;
    if (!(outKm - restKm > 1)) return null;
    if (Math.abs(input.now.getTime() - systemAt) >= 30_000) {
      systemAt = input.now.getTime();
      system = solarSystem(input.now);
      tilt = obliquity(input.now);
    }
    const axes = skyAxes(input.gmst, tilt, input.toJ2000);
    const home = system.find((b) => b.body === "earth")!.pos;
    const sun = scale3(fromAxes(axes.ecliptic, home), -AU_KM);
    // At the two ends the globe may be leaning in on a place: the flight
    // leaves from, and lands at, however close it is just then. What sets
    // the Earth's size on screen is the camera's distance past the Earth's
    // edge, so that is what the lean scales, and over more than a tenfold
    // of the way: added on as plain kilometres it all arrived in the last
    // third of a second, a lurch into the close view of Bergen.
    const lean = input.zoom ** (ease(restLog + 0.1, restLog + 1.6, logKm) - 1);
    const pastEdge = Math.sqrt(outKm * outKm - EARTH_KM * EARTH_KM) * lean;
    const awayKm = Math.hypot(EARTH_KM, pastEdge);
    const camera = flightCamera(logKm, awayKm, input.globe, axes, sun);

    // The Earth for the globe's shader, which draws a ball seen from
    // straight in front: the way to the camera, and the camera's own right
    // and up squared to it.
    const far = Math.hypot(camera.eye[0], camera.eye[1], camera.eye[2]);
    const back = scale3(camera.eye, 1 / far);
    const right = unit3(sub3(camera.basis.right, scale3(back, dot3(camera.basis.right, back))));
    const focal = SKY_FOCAL * input.h;
    const radius = (focal * EARTH_KM) / Math.sqrt(Math.max(1, far * far - EARTH_KM * EARTH_KM));
    return {
      logKm,
      hold: ease(restLog, restLog + 0.35, logKm),
      camera,
      earth: { right, up: cross3(back, right), back },
      zoom: radius / (input.h * radiusFrac),
      // It is still in the middle of the screen until the camera turns to
      // the Sun, by when it is long since a speck.
      earthShown: radius >= 0.5 && logKm < 6.9,
      sky: blendBasis(input.sky, camera.basis, ease(restLog + 0.05, restLog + 0.8, logKm)),
      skyGain: 1 - ease(14.3, 16, logKm),
      globeSky: 1 - ease(restLog + 0.05, restLog + 0.45, logKm),
      input,
      axes,
      sun,
      focal,
      awayKm,
      speed: input.held ? 0 : reach.speed(input.at),
    };
  };

  /** The points, over whatever the globe's shader has just drawn. `restore`
   *  puts the globe's own program and buffer back. */
  const paint = (f: FlightFrame, restore: () => void) => {
    const { w, h, cx, cy, dpr } = f.input;
    const scale = (h / 1080) * dpr;
    let begun = false;
    for (const layer of LAYERS) {
      const gain = layer.gain * band(f.logKm, layer.show);
      if (gain < 0.004) continue;
      const b = bufferOf(layer.cloud);
      if (!b) continue;
      if (!begun) {
        begun = true;
        gl.useProgram(program);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.enableVertexAttribArray(1);
        gl.enableVertexAttribArray(2);
        gl.uniform2f(uMiddle, (2 * cx) / w - 1, 1 - (2 * cy) / h);
        gl.uniform2f(uLens, (2 * f.focal) / w, (2 * f.focal) / h);
        gl.uniform1f(uFocal, f.focal * dpr);
      }
      const { buffer, count } = b;
      const stride = POINT_FLOATS * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
      const c = localCamera(f.camera, f.axes[layer.axes], f.sun, layer.unitKm);
      for (let j = 0; j < 3; j += 1) {
        turn[3 * j] = c.right[j];
        turn[3 * j + 1] = c.up[j];
        turn[3 * j + 2] = c.back[j];
      }
      gl.uniformMatrix3fv(uTurn, false, turn);
      gl.uniform3f(uEye, c.eye[0], c.eye[1], c.eye[2]);
      gl.uniform4f(
        uDot,
        layer.dot[0] * scale,
        Math.min(biggestDot, layer.dot[1] * scale),
        Math.min(biggestDot, layer.dot[2] * scale),
        layer.glowFrom,
      );
      gl.uniform1f(uNear, layer.near);
      gl.uniform1f(uGain, gain);
      gl.drawArrays(gl.POINTS, 0, count);
    }
    if (!begun) return;
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    restore();
  };

  // One spot reused for every point placed on the 2D canvas.
  const spot = { x: 0, y: 0, depth: 0 };

  /** The orbits, the Sun, the Moon and the planets, and the names. */
  const annotate = (
    ctx: CanvasRenderingContext2D,
    f: FlightFrame,
    rulerBox: [number, number, number, number],
  ) => {
    const { w, h, cx, cy, moonDir, moonKm } = f.input;
    const L = f.logKm;
    const sc = h / 1080;
    const { focal } = f;
    /** Where a point given in a camera's own axes lands; false behind it. */
    const see = (c: LocalCamera, p: Vec3): boolean => {
      const dx = p[0] - c.eye[0];
      const dy = p[1] - c.eye[1];
      const dz = p[2] - c.eye[2];
      const depth = -(c.back[0] * dx + c.back[1] * dy + c.back[2] * dz);
      if (depth <= 0) return false;
      spot.x = cx + (focal * (c.right[0] * dx + c.right[1] * dy + c.right[2] * dz)) / depth;
      spot.y = cy - (focal * (c.up[0] * dx + c.up[1] * dy + c.up[2] * dz)) / depth;
      spot.depth = depth;
      return true;
    };
    const world = localCamera(f.camera, WORLD, [0, 0, 0], 1);
    const planets = localCamera(f.camera, f.axes.ecliptic, f.sun, AU_KM);
    const stars = localCamera(f.camera, f.axes.galactic, f.sun, LY_KM);
    /** The camera's distance from the Sun, AU and light-years. */
    const sunAu = Math.hypot(planets.eye[0], planets.eye[1], planets.eye[2]);

    // Names are gathered as things are drawn and written last, each on the
    // first free side of its thing. Unreadable fly-by labels stay out of the
    // way through the fastest stretches, on either leg.
    const nameGain = 1 - ease(0.65, 1.4, f.speed);
    const names: { text: string; sub?: string; x: number; y: number; clear: number; alpha: number; tint: string }[] = [];
    const name = (label: Named, clear: number, alpha: number, tint = "#ebf2ff") => {
      if (alpha * nameGain > 0.03) {
        names.push({ text: label.name, sub: subLine(label), x: spot.x, y: spot.y, clear, alpha: alpha * nameGain, tint });
      }
    };

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    /** A closed line through points, lifted where it passes behind or too
     *  near the lens. */
    const ring = (c: LocalCamera, pts: Vec3[], near: number, closed = true) => {
      ctx.beginPath();
      let pen = false;
      const n = closed ? pts.length + 1 : pts.length;
      for (let i = 0; i < n; i += 1) {
        if (!see(c, pts[i % pts.length]) || spot.depth < near) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(spot.x, spot.y);
        else ctx.moveTo(spot.x, spot.y);
        pen = true;
      }
      ctx.stroke();
    };
    /** How visible a ring `px` across its radius is: not as a speck, and
     *  not from inside it. */
    const ringSize = (px: number) => ease(5, 14, px) * (1 - ease(1400, 3200, px));

    // The Moon's orbit: a circle through where the Moon is, in the plane
    // nearest the planets' — its real one is within 5 degrees of that.
    const moonRing = band(L, [5, 5.5, 6.9, 7.4]);
    if (moonRing > 0.01) {
      const pole = f.axes.ecliptic[2];
      const side = unit3(cross3(pole, moonDir));
      const pts: Vec3[] = [];
      for (let i = 0; i < 96; i += 1) {
        const a = (i / 96) * 2 * Math.PI;
        pts.push([
          moonKm * (Math.cos(a) * moonDir[0] + Math.sin(a) * side[0]),
          moonKm * (Math.cos(a) * moonDir[1] + Math.sin(a) * side[1]),
          moonKm * (Math.cos(a) * moonDir[2] + Math.sin(a) * side[2]),
        ]);
      }
      ctx.globalAlpha = 0.52 * moonRing;
      ctx.strokeStyle = ORBIT_COLOR.moon;
      ctx.lineWidth = Math.max(1, 1.45 * sc);
      ring(world, pts, moonKm * 0.05);
      ctx.globalAlpha = 1;
    }

    // The planets' orbits, each where it really lies today.
    const inner = band(L, [7, 7.8, 10.9, 11.6]);
    const outer = band(L, [8.2, 9, 10.9, 11.6]);
    for (const { body, orbit } of system) {
      const far = body === "jupiter" || body === "saturn" || body === "uranus" || body === "neptune";
      const size = Math.hypot(orbit[0][0], orbit[0][1], orbit[0][2]);
      const a = (far ? outer : inner) * ringSize((focal * size) / sunAu);
      if (a < 0.01) continue;
      ctx.globalAlpha = 0.63 * a;
      ctx.strokeStyle = ORBIT_COLOR[body];
      ctx.lineWidth = Math.max(1, 1.45 * sc);
      ring(planets, orbit, sunAu * 0.02);
    }
    ctx.globalAlpha = 1;

    // The Sun: a glow, drawing in as it falls away, until it is one more
    // star among the points.
    const bodies = ease(4.5, 5.1, L);
    const sunGlow = bodies * (1 - ease(12.6, 13.4, L));
    if (sunGlow > 0.01 && see(planets, [0, 0, 0])) {
      const r = (26 + 44 * (1 - ease(8.8, 11, L))) * sc;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, r);
      g.addColorStop(0, `rgba(255, 248, 228, ${sunGlow})`);
      g.addColorStop(0.07, `rgba(255, 240, 200, ${0.95 * sunGlow})`);
      g.addColorStop(0.2, `rgba(255, 206, 130, ${0.3 * sunGlow})`);
      g.addColorStop(1, "rgba(255, 170, 80, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(spot.x - r, spot.y - r, 2 * r, 2 * r);
      ctx.restore();
      name(BODY.sun, 12 * sc, band(L, [7.4, 7.9, 10.7, 11.2]));
      // Further out the planets are lost in its light: the name is the
      // whole system's, and then a star's among its neighbours.
      name(NAMES.solarSystem, 9 * sc, band(L, [11, 11.4, 13.3, 13.8]));
    }

    const dot = (r: number, color: string, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    // The planets: true places, but dots — at these distances the biggest
    // of them is a hundredth of a pixel.
    for (const { body, pos } of system) {
      const far = body === "jupiter" || body === "saturn" || body === "uranus" || body === "neptune";
      const shown = far ? band(L, [8.2, 8.8, 10.9, 11.5]) : band(L, [7.2, 7.8, 9.6, 10]);
      if (body === "earth" || shown < 0.01 || !see(planets, pos)) continue;
      const r = DOT[body] * sc;
      if (body === "saturn") {
        ctx.beginPath();
        ctx.ellipse(spot.x, spot.y, r * 2.1, r * 0.7, -0.35, 0, 2 * Math.PI);
        ctx.globalAlpha = 0.8 * shown;
        ctx.strokeStyle = ORBIT_COLOR[body];
        ctx.lineWidth = Math.max(1, sc);
        ctx.stroke();
      }
      dot(r, ORBIT_COLOR[body], shown);
      name(BODY[body], r + 3 * sc, far ? band(L, [8.9, 9.3, 10.6, 11.1]) : band(L, [7.9, 8.3, 9.15, 9.5]), ORBIT_COLOR[body]);
    }

    // The Earth, once the shader's ball is too small to see: a blue dot.
    if (see(world, [0, 0, 0])) {
      const r = (focal * EARTH_KM) / spot.depth;
      const asDot = (1 - ease(2.2, 4.5, r)) * (1 - ease(9.6, 10, L));
      if (asDot > 0.01) dot(Math.max(2.8 * sc, r), ORBIT_COLOR.earth, asDot);
      // Named from when it is small enough to need it.
      name(NAMES.earth, Math.max(2.8 * sc, r) + 4 * sc, (1 - ease(6, 14, r)) * band(L, [5.2, 5.6, 9.25, 9.6]), ORBIT_COLOR.earth);
    }

    // The Moon's sunlit side depends on the flying camera's position, not
    // just the phase seen from Earth. As the disc shrinks, leave a small
    // marker in its place so its orbit still has a visible Moon on it.
    const moonShown = bodies * (1 - ease(7.2, 7.6, L));
    const moon = scale3(moonDir, moonKm);
    if (moonShown > 0.01 && see(world, moon)) {
      const radius = (focal * MOON_KM) / spot.depth;
      const r = Math.max(2.3 * sc, radius);
      if (spot.x >= -r && spot.x <= w + r && spot.y >= -r && spot.y <= h + r) {
        const disc = ease(3 * sc, 9 * sc, radius);
        if (disc < 1) dot(r, "#d9d6cf", moonShown * (1 - disc));
        if (disc > 0) {
          // Its spin axis is the planets' pole to within a degree and a half.
          ctx.globalAlpha = moonShown * disc;
          drawMoon(ctx, spot.x, spot.y, r, {
            eye: unit3(sub3(f.camera.eye, moon)),
            sun: unit3(sub3(f.sun, moon)),
            earth: scale3(moonDir, -1),
            pole: f.axes.ecliptic[2],
            right: world.right,
            up: world.up,
          });
          ctx.globalAlpha = 1;
        }
        name(BODY.moon, r + 3 * sc, band(L, [5.05, 5.45, 6.9, 7.3]));
      }
    }

    // The belts and the comets' cloud are named at their far side, over
    // the Sun, where the ring is flattest and the name clear of it.
    const beyond = (au: number, label: Named, show: Band) => {
      const a = band(L, show);
      if (a < 0.03) return;
      // The camera's up, laid into the planets' plane.
      const flat = unit3([planets.up[0], planets.up[1], 0]);
      if (see(planets, scale3(flat, au))) name(label, 4 * sc, a);
    };
    beyond(2.75, NAMES.asteroidBelt, [8.35, 8.6, 9.3, 9.6]);
    beyond(46, NAMES.kuiperBelt, [9.8, 10.05, 10.9, 11.3]);
    beyond(42_000, NAMES.oortCloud, [12.3, 12.9, 13.75, 14.2]);

    // A thin circle round a named thing among the points, so the name is
    // plainly its.
    const marked = (c: LocalCamera, at: Vec3, label: Named, alpha: number, r = 7) => {
      if (alpha * nameGain < 0.03 || !see(c, at)) return;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, r * sc, 0, 2 * Math.PI);
      ctx.strokeStyle = `rgba(210, 224, 250, ${0.7 * alpha * nameGain})`;
      ctx.lineWidth = Math.max(1, sc);
      ctx.stroke();
      name(label, (r + 3) * sc, alpha);
    };
    /** Named from a little nearer than it is until it is lost in the
     *  crowd, well beyond. */
    const mark = (m: Mark) => {
      const at = Math.log10(m.far * LY_KM);
      marked(stars, m.at, m, band(L, [at - 0.5, at - 0.15, at + 1, at + 1.35]));
    };

    // The Sun itself, a star among stars; then the solar system's place in
    // the Milky Way, and the Milky Way's among the galaxies.
    marked(stars, [0, 0, 0], BODY.sun, band(L, [13.7, 14.1, 15.3, 15.8]), 8);
    STAR_MARKS.forEach(mark);
    const dipper = band(L, [14.3, 14.7, 15.9, 16.3]);
    if (dipper * nameGain > 0.03) {
      ctx.strokeStyle = `rgba(190, 205, 235, ${0.4 * dipper * nameGain})`;
      ctx.lineWidth = Math.max(1, sc);
      ring(stars, DIPPER_LINE, 1, false);
      if (see(stars, DIPPER_MARK.at)) name(DIPPER_MARK, 6 * sc, dipper);
    }
    marked(stars, [0, 0, 0], NAMES.solarSystem, band(L, [16.9, 17.4, 18.8, 19.2]), 8);
    // Gone before the flight rests on our group of galaxies (flightPath.ts),
    // where these two would sit on top of each other beside the Milky Way.
    for (const m of SATELLITE_MARKS) {
      marked(stars, m.at, m, band(L, [17.7, 18.05, 18.9, 19.25]));
    }
    const centre: Vec3 = [SUN_FROM_CENTRE * 1000, 0, 0];
    if (see(stars, centre)) name(NAMES.milkyWay, 16 * sc, band(L, [18.8, 19.1, 20.2, 20.6]));
    GALAXY_MARKS.forEach(mark);
    marked(stars, centre, NAMES.localGroup, band(L, [20.7, 21, 22.2, 22.6]), 10);
    CLUSTER_MARKS.forEach(mark);
    // At the last: where we are in all of it, and the edge — as far as
    // light has had time to come from since the beginning.
    const all = ease(23.2, 23.6, L);
    marked(stars, [0, 0, 0], NAMES.weAreHere, ease(22.9, 23.3, L), 8);
    if (all > 0.03 && see(stars, [0, 0, 0])) {
      // The outline of a ball, which is a little wider than its radius
      // from this close.
      const edge = UNIVERSE_RADIUS * 1e9;
      const r = (focal * edge) / Math.sqrt(Math.max(1, spot.depth ** 2 - edge ** 2));
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, r, 0, 2 * Math.PI);
      ctx.strokeStyle = `rgba(170, 190, 235, ${0.22 * all})`;
      ctx.lineWidth = Math.max(1, sc);
      ctx.stroke();
      spot.y += r;
      name(NAMES.universe, 6 * sc, all);
    }

    // The names: beside the thing, on the first side that is free, and only
    // in the open middle between the mirror's two columns.
    // Two lines to a name, the Norwegian and the small Chinese and English
    // under it, laid out and written as in the sky round the globe
    // (writeName in skyCanvas.ts).
    const px = 17 * sc;
    const font = `600 ${px}px Nunito, sans-serif`;
    const sp = subPx(px, sc);
    const subFont = `600 ${sp}px Nunito, sans-serif`;
    const x0 = cx - w * LABEL_HALF_FRACTION;
    const x1 = cx + w * LABEL_HALF_FRACTION;
    const taken = [rulerBox];
    ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
    ctx.shadowBlur = 6 * sc;
    for (const n of names) {
      if (n.x < x0 || n.x > x1 || n.y < 0.03 * h || n.y > 0.97 * h) continue;
      ctx.font = font;
      let width = ctx.measureText(n.text).width;
      if (n.sub) {
        ctx.font = subFont;
        width = Math.max(width, ctx.measureText(n.sub).width);
      }
      // The block's height, and where its top goes: level with the thing
      // beside it, or wholly under or over it.
      const tall = n.sub ? nameBlockHeight(px, sp) : px * 1.24;
      const sides: [number, number, CanvasTextAlign][] = [
        [n.x + n.clear + 3 * sc, n.y - tall / 2, "left"],
        [n.x - n.clear - 3 * sc, n.y - tall / 2, "right"],
        [n.x, n.y + n.clear, "center"],
        [n.x, n.y - n.clear - tall, "center"],
      ];
      for (const [tx, top, align] of sides) {
        const left = align === "left" ? tx : align === "right" ? tx - width : tx - width / 2;
        const box: [number, number, number, number] = [left - 3, top, left + width + 3, top + tall];
        if (box[0] < x0 || box[2] > x1) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        ctx.globalAlpha = n.alpha;
        ctx.fillStyle = n.tint;
        writeName(
          ctx, n.text, n.sub, tx, top, align, px, sp, font, subFont,
          "rgba(235, 242, 255, 0.58)",
        );
        break;
      }
    }
    flightNames.at = Date.now();
    flightNames.boxes = taken.slice(1);
    ctx.restore();
  };

  return {
    frame,
    paint,
    annotate,
    /** The moment the flight is `logKm` out, on the way out or back, for
     *  holding it there (`?globe&space=18`). */
    when: reach.when,
    dispose() {
      buffers.forEach(({ buffer }) => gl.deleteBuffer(buffer));
      gl.deleteProgram(program);
    },
  };
}

/** The flight's own names, for what is not a body (skyCanvas.ts) or a mark
 *  among the stars (universe.ts): Norwegian, with the Chinese (the Wenzhou
 *  mirror's) and the English on the small line under it. */
const NAMES = {
  earth: { name: "Jorda", zh: "地球", en: "Earth" },
  solarSystem: { name: "Solsystemet", zh: "太阳系", en: "Solar System" },
  asteroidBelt: { name: "Asteroidebeltet", zh: "小行星带", en: "Asteroid Belt" },
  kuiperBelt: { name: "Kuiperbeltet", zh: "柯伊伯带", en: "Kuiper Belt" },
  oortCloud: { name: "Oortskyen", zh: "奥尔特云", en: "Oort Cloud" },
  milkyWay: { name: "Melkeveien", zh: "银河系", en: "Milky Way" },
  localGroup: { name: "Den lokale gruppen", zh: "本星系群", en: "Local Group" },
  weAreHere: { name: "Vi er her", zh: "我们在这里", en: "We are here" },
  universe: { name: "Det observerbare universet", zh: "可观测宇宙", en: "Observable Universe" },
} satisfies Record<string, Named>;

/** The planets' dots, px at 1080p: by rank, not to scale. */
const DOT: Record<Exclude<keyof typeof BODY, "sun" | "moon">, number> = {
  mercury: 2.2,
  venus: 2.8,
  mars: 2.4,
  jupiter: 4.2,
  saturn: 3.6,
  uranus: 3.2,
  neptune: 3.2,
};

// Keep the orbits and their markers in the same colors so a foreshortened
// group of rings can still be read against the Milky Way's bright band.
const ORBIT_COLOR: Record<keyof typeof DOT | "earth" | "moon", string> = {
  mercury: "#c5a5ff",
  venus: "#ffba81",
  earth: "#66cfff",
  mars: "#ff8075",
  jupiter: "#ffe279",
  saturn: "#f7a3d8",
  uranus: "#6de8b0",
  neptune: "#8d9fff",
  moon: "#e1e9fa",
};
