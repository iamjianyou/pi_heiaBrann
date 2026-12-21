/**
 * The camera's way out from the Earth to the edge of the universe that can be
 * seen, and home again (spaceFlight.ts draws what it passes).
 *
 * It is one unbroken pull-back, not a set of views: the camera only ever
 * moves further off (or, coming home, nearer), and what it looks at and how
 * it is tipped change with how far out it is, never with the clock. So the
 * way home runs back down the same road, and a visit that ends far out picks
 * up there when the next one begins.
 *
 * Distances here are the camera's from what it is looking at, in km, and
 * mostly as their log10 — each whole number is ten times further:
 *    4  just above the Earth        14  the nearest stars
 *    6  the Moon's orbit            18  the Milky Way, whole
 *    9  the inner planets           19  the galaxies next door
 *   10  the outer planets           22  the web of galaxies
 *   13  the comets round the Sun    24  everything light has reached us from
 *
 * "World" axes are the Earth's own, as the globe's shader has them (vec.ts
 * toVec), with the Earth's centre at the origin.
 */
import type { EarthFocus } from "../../types";
import { SKY_FOCAL } from "./skyLens";
import { ANDROMEDA_AT, GALACTIC_AXES, SUN_FROM_CENTRE } from "./universe";
import { add3, cross3, dot3, mix3, scale3, sub3, unit3, type Vec3 } from "./vec";

export const EARTH_KM = 6378;
export const AU_KM = 149_597_870.7;
export const LY_KM = 9.4607e12;

const DEG = Math.PI / 180;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 up to `a`, 1 from `b`, and a soft step between. */
export function ease(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (6 * t - 15) + 10);
}

// ----- When: the flight against the globe's turn ----------------------------

// Where on the turn the flight goes is its focus's `flightRoad`
// (types/earthGlobe.ts): the longitudes facing us as it leaves the Earth,
// when it is furthest out, and when it is home. The globe turns westward
// (focus.ts), so each is further west than the one before, and the flight
// can only come home to what lies just west of where it left. To land on
// Bergen it leaves after the flight routes over Russia
// (config/modules/earthGlobe.ts), not over the Pacific: from there, the
// next thing round is China.
//
// The Wenzhou mirror's road is the default. Its visits open and close with
// the date line facing us (whole turns, counted from 180°), so it lays the
// flight across that line: out over the Pacific from 68°W at the end of a
// visit, furthest off as it closes, and home over 150°E, to China, as the
// next one opens.
export type FlightRoad = [leave: number, far: number, home: number];
export const DEFAULT_ROAD: FlightRoad = [-68, 180, 150];

const wrap = (x: number) => ((x % 1) + 1) % 1;

export interface FlightClock {
  /** Seconds the way out takes, and the way home. */
  out: number;
  back: number;
  /** Where the flight is with `lonDeg` facing us: seconds before its far
   *  end (negative) or after it; null when the globe is not flying. */
  at(lonDeg: number): number | null;
  /** The longitude facing us at that moment of the flight, degrees. */
  lonAt(seconds: number): number;
}

/** The flight's timetable, read off the globe's own turn: `pace` is the
 *  turn's re-timing from focus.ts (paceOfTurn), so a `slow` on the flight's
 *  focus is what gives the flight its time. */
export function flightClock(
  periodMs: number,
  pace: (turned: number) => number,
  road: FlightRoad = DEFAULT_ROAD,
): FlightClock {
  // `pace` says how far round the globe has got at each moment of a turn;
  // the flight needs it the other way about, so it is tabulated.
  const N = 1440;
  const round = new Float64Array(N + 1);
  for (let i = 0; i < N; i += 1) round[i] = pace(i / N);
  round[N] = 1;
  const momentOf = (way: number) => {
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (round[mid] <= way) lo = mid;
      else hi = mid;
    }
    const span = round[hi] - round[lo];
    return (lo + (span > 0 ? (way - round[lo]) / span : 0)) / N;
  };
  const period = periodMs / 1000;
  // How far round from the date line a longitude is, as part of a turn:
  // `pace` counts from there.
  const wayOf = (lonDeg: number) => wrap((180 - lonDeg) / 360);
  const [leave, far, home] = road;
  const farWay = wayOf(far);
  const farMoment = momentOf(farWay);
  // Counted on from the far end, the way home is the first stretch of the
  // turn after it and the way out the last one before it comes round again.
  const homeBy = wrap(wayOf(home) - farWay);
  const leaveFrom = wrap(wayOf(leave) - farWay);
  const sinceFar = (way: number) => wrap(momentOf(way) - farMoment);
  return {
    out: (1 - sinceFar(wayOf(leave))) * period,
    back: sinceFar(wayOf(home)) * period,
    at(lonDeg) {
      const way = wayOf(lonDeg);
      const past = wrap(way - farWay);
      if (past <= homeBy) return sinceFar(way) * period;
      if (past >= leaveFrom) return (sinceFar(way) - 1) * period;
      return null;
    },
    lonAt(seconds) {
      return 180 - 360 * pace(wrap(farMoment + seconds / period));
    },
  };
}

/** The focus that flies, if the `focus` list asks for the flight at all. */
export const flightFocus = (focus: EarthFocus[]) => focus.find((f) => f.spaceFlight);

// ----- How far: the pull-back itself ----------------------------------------

/** A quintic Bézier per leg. Matching speeds and zero acceleration on both
 *  sides of each join keep the move into and out of a linger continuous. */
function through(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i += 1) slope.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i += 1) {
    const a = slope[i - 1];
    const b = slope[i];
    // Keep the control points in order, even going from a very slow leg
    // into a fast one, so the camera never overshoots or reverses here.
    m[i] = a * b <= 0
      ? 0
      : Math.sign(a) * Math.min(Math.abs((2 * a * b) / (a + b)), 1.25 * Math.min(Math.abs(a), Math.abs(b)));
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i += 1;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const u = 1 - t;
    // The control points are y0, y0 + d0, y0 + 2d0, y1 - 2d1,
    // y1 - d1, y1. Write them relative to y0 so the curve stays exact
    // even for the short, nearly flat stretch at the turnaround.
    return ys[i] + (ys[i + 1] - ys[i]) * ease(0, 1, t)
      + h * t * u * (m[i] * u ** 2 * (1 + 3 * t) - m[i + 1] * t ** 2 * (1 + 3 * u));
  };
}

// The way out: [part of the way's time, log10 km]. It lingers where there is
// something to take in — pairs close together in distance — and hurries
// through the emptiness between, which is most of it. The first entry's
// distance is the globe's own (set in flightReach).
const OUT: [number, number][] = [
  [0, 0],
  [0.032, 4.22],
  [0.095, 5.68], // the Moon's orbit comes into view
  [0.15, 6.03],
  [0.218, 8.32], // the Sun and the inner planets
  [0.278, 8.74],
  [0.33, 9.81], // out to Neptune, and the ring of ice beyond
  [0.39, 10.14],
  [0.468, 13.28], // the comets' cloud
  [0.51, 13.62],
  [0.536, 14.40], // the bright stars round the Sun, and the Big Dipper's shape
  [0.583, 14.82],
  [0.642, 16.03],
  [0.704, 16.55],
  [0.744, 17.8], // up out of the disc: the Milky Way
  [0.797, 18.13],
  [0.845, 19.35], // Andromeda and the galaxies round us
  [0.895, 19.58],
  [0.937, 21.85], // the clusters, and the threads between them
  [0.961, 22.15],
  [0.992, 23.89], // all of it
  [1, 23.93],
];
// The return lingers at the same landmarks, with extra time
// at the turnaround and on approach, where the globe leans in on Bergen.
const BACK: [number, number][] = [
  [0, 23.93],
  [0.072, 23.89],
  [0.143, 22.15],
  [0.182, 21.85],
  [0.245, 19.58],
  [0.30, 19.35],
  [0.35, 18.13],
  [0.41, 17.8],
  [0.45, 16.55],
  [0.511, 16.03],
  [0.565, 14.82],
  [0.618, 14.40],
  [0.636, 13.62],
  [0.668, 13.28],
  [0.737, 10.14],
  [0.77, 9.81],
  [0.808, 8.74],
  [0.841, 8.32],
  [0.889, 6.03],
  [0.925, 5.68],
  [0.969, 4.45],
  [1, 0],
];

export interface FlightReach {
  /** log10 of how far out the flight is at that moment, km. */
  log(seconds: number): number;
  /** How fast it is going: tenfolds a second. */
  speed(seconds: number): number;
  /** The moment the way out (or, with `home`, the way back) is `logKm`
   *  out: for holding one distance still on screen (`?globe&space=18`). */
  when(logKm: number, home: boolean): number;
}

/** How far out the flight is at each moment. `restKm` is the camera's
 *  distance with the globe at its ordinary size: where both ways meet it. */
export function flightReach(clock: FlightClock, restKm: number): FlightReach {
  const rest = Math.log10(restKm);
  // A small configured globe already starts farther out; do not make
  // it grow on departure just to reach an inner waypoint.
  const beyondRest = (y: number) => Math.max(rest, y);
  const out = through(
    OUT.map(([x]) => (x - 1) * clock.out),
    OUT.map(([, y]) => beyondRest(y)),
  );
  const back = through(
    BACK.map(([x]) => x * clock.back),
    BACK.map(([, y]) => beyondRest(y)),
  );
  const log = (s: number) => (s <= 0 ? out(s) : back(s));
  return {
    log,
    speed: (s) => Math.abs(log(s + 0.2) - log(s - 0.2)) / 0.4,
    when(logKm, home) {
      // Further with time on the way out, nearer on the way home.
      let lo = home ? 0 : -clock.out;
      let hi = home ? clock.back : 0;
      for (let i = 0; i < 40; i += 1) {
        const mid = (lo + hi) / 2;
        if (log(mid) < logKm !== home) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    },
  };
}

/** The camera's distance from the Earth's centre when the globe is drawn
 *  `zoom` times its ordinary size, km. The globe itself is drawn as from
 *  infinitely far (shader.ts); this is the distance at which a real lens of
 *  the sky's focal length would show the Earth that big, which is where the
 *  flight takes over from it and hands back to it. */
export function restDistance(radiusFrac: number, zoom: number): number {
  return EARTH_KM * Math.hypot(1, SKY_FOCAL / (radiusFrac * zoom));
}

// ----- Which way is which ---------------------------------------------------

/** A set of axes, as where its x, y and z point in world axes. */
export type Axes = [Vec3, Vec3, Vec3];

export const WORLD: Axes = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export interface SkyAxes {
  /** The planets' plane: x to the March equinox, z to its north pole. */
  ecliptic: Axes;
  /** The Milky Way's: x to its centre, z to its north pole. */
  galactic: Axes;
}

/**
 * Where the sky's axes point in world axes right now. `gmst` is how far the
 * Earth has turned under the stars and `tilt` how far its axis leans
 * (lib/sky.ts gmst and obliquity); `toJ2000` undoes the slow wobble of that
 * axis since 2000 (lib/sky.ts precessToJ2000), the date the galaxy's axes are
 * tied to — the same turn EarthGlobe gives the star map, so the named stars
 * sit on their own pictures in it.
 */
export function skyAxes(
  gmst: number,
  tilt: number,
  toJ2000: (v: Vec3) => Vec3,
): SkyAxes {
  const cg = Math.cos(gmst);
  const sg = Math.sin(gmst);
  // Sky axes of today (x to the equinox, z to the pole) to the Earth's own.
  const down = ([x, y, z]: Vec3): Vec3 => [x * cg + y * sg, -x * sg + y * cg, z];
  // toJ2000 is a pure turn, so going the other way is its transpose: read
  // across the three vectors it sends the axes to.
  const px = toJ2000([1, 0, 0]);
  const py = toJ2000([0, 1, 0]);
  const pz = toJ2000([0, 0, 1]);
  const toDate = (v: Vec3): Vec3 => [dot3(px, v), dot3(py, v), dot3(pz, v)];
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return {
    ecliptic: [down([1, 0, 0]), down([0, c, s]), down([0, -s, c])],
    galactic: [
      down(toDate(GALACTIC_AXES[0])),
      down(toDate(GALACTIC_AXES[1])),
      down(toDate(GALACTIC_AXES[2])),
    ],
  };
}

/** A point given in `axes` (any unit), in world axes (the same unit). */
export const fromAxes = (axes: Axes, v: Vec3): Vec3 => [
  axes[0][0] * v[0] + axes[1][0] * v[1] + axes[2][0] * v[2],
  axes[0][1] * v[0] + axes[1][1] * v[1] + axes[2][1] * v[2],
  axes[0][2] * v[0] + axes[1][2] * v[1] + axes[2][2] * v[2],
];

// ----- The camera -----------------------------------------------------------

/** A camera's own axes in world axes: to its right, up, and straight back
 *  out of the lens — it looks along minus `back`. The globe's `east`,
 *  `north` and `fwd` are exactly these. */
export interface Basis {
  right: Vec3;
  up: Vec3;
  back: Vec3;
}

type Quat = [number, number, number, number]; // x, y, z, w

function quatOf({ right: r, up: u, back: b }: Basis): Quat {
  // The turn whose matrix has the three as its columns.
  const trace = r[0] + u[1] + b[2];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    return [(u[2] - b[1]) / s, (b[0] - r[2]) / s, (r[1] - u[0]) / s, s / 4];
  }
  if (r[0] > u[1] && r[0] > b[2]) {
    const s = 2 * Math.sqrt(1 + r[0] - u[1] - b[2]);
    return [s / 4, (u[0] + r[1]) / s, (b[0] + r[2]) / s, (u[2] - b[1]) / s];
  }
  if (u[1] > b[2]) {
    const s = 2 * Math.sqrt(1 + u[1] - r[0] - b[2]);
    return [(u[0] + r[1]) / s, s / 4, (b[1] + u[2]) / s, (b[0] - r[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + b[2] - r[0] - u[1]);
  return [(b[0] + r[2]) / s, (b[1] + u[2]) / s, s / 4, (r[1] - u[0]) / s];
}

function basisOf([x, y, z, w]: Quat): Basis {
  return {
    right: [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    up: [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    back: [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  };
}

/** Part of the way from one way of facing to another, by the short road. */
function turnBetween(a: Quat, b: Quat, t: number): Quat {
  if (t <= 0) return a;
  if (t >= 1) return b;
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = d < 0 ? -1 : 1;
  d = Math.abs(d);
  let ka = 1 - t;
  let kb = t;
  if (d < 0.9995) {
    const angle = Math.acos(d);
    ka = Math.sin((1 - t) * angle) / Math.sin(angle);
    kb = Math.sin(t * angle) / Math.sin(angle);
  }
  kb *= sign;
  const q: Quat = [
    ka * a[0] + kb * b[0],
    ka * a[1] + kb * b[1],
    ka * a[2] + kb * b[2],
    ka * a[3] + kb * b[3],
  ];
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** Part of the way from one camera's facing to another's. */
export function blendBasis(a: Basis, b: Basis, t: number): Basis {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return basisOf(turnBetween(quatOf(a), quatOf(b), t));
}

/** Degrees above the planets' plane the solar system is seen from, and above
 *  the Milky Way's disc the galaxies are: high enough to read the orbits and
 *  the spiral as rings, low enough that they still have depth. */
const ABOVE_PLANETS = 32 * DEG;
const ABOVE_GALAXY = 38 * DEG;

export interface FlightCamera {
  basis: Basis;
  /** Where it is, world km. */
  eye: Vec3;
}

/**
 * The flight's camera when it is `logKm` out (log10 km): where it is and how
 * it faces.
 *
 * It looks at the Earth to begin with, then the Sun, the middle of the Milky
 * Way, our group of galaxies, and at the last at ourselves again, in the
 * middle of all we can see — each handed over to the next while the camera is
 * between the two scales, so nothing is ever cut to.
 *
 * Its facing starts as the globe's own (`globe`, which goes on turning under
 * the flight). Further out it keeps the globe's bearing but looks down on the
 * planets' plane from a fixed height, and further still on the galaxy's — so
 * the whole flight drifts slowly round what it shows, as the globe turns, and
 * meets the globe's view exactly at both ends.
 *
 * `awayKm` is how far the camera is from what it looks at: `logKm` as a
 * distance, but for the globe's own zoom at the two ends.
 */
export function flightCamera(
  logKm: number,
  awayKm: number,
  globe: Basis,
  axes: SkyAxes,
  sun: Vec3,
): FlightCamera {
  const planetPole = axes.ecliptic[2];
  const galaxyPole = axes.galactic[2];
  // The line the two planes cross on. Bearings are counted from it in both,
  // so going from one plane to the other is one tip of 60 degrees about it,
  // however the globe happens to be turned.
  const node = unit3(cross3(planetPole, galaxyPole));
  const planetSide = cross3(planetPole, node);
  const galaxySide = cross3(galaxyPole, node);
  const bearing = Math.atan2(dot3(globe.back, planetSide), dot3(globe.back, node));
  const from = (pole: Vec3, side: Vec3, height: number): Basis => {
    const level = add3(scale3(node, Math.cos(bearing)), scale3(side, Math.sin(bearing)));
    const back = add3(scale3(level, Math.cos(height)), scale3(pole, Math.sin(height)));
    const up = unit3(sub3(pole, scale3(back, dot3(pole, back))));
    return { right: cross3(up, back), up, back };
  };
  let basis = blendBasis(globe, from(planetPole, planetSide, ABOVE_PLANETS), ease(4.6, 7, logKm));
  basis = blendBasis(basis, from(galaxyPole, galaxySide, ABOVE_GALAXY), ease(15.2, 17.2, logKm));

  const centre = add3(sun, scale3(axes.galactic[0], SUN_FROM_CENTRE * 1000 * LY_KM));
  const andromeda = add3(sun, scale3(fromAxes(axes.galactic, ANDROMEDA_AT), LY_KM));
  let look: Vec3 = scale3(sun, ease(6.9, 8.2, logKm)); // from the Earth, at the origin
  look = mix3(look, centre, ease(16.7, 17.7, logKm));
  look = mix3(look, mix3(centre, andromeda, 0.5), ease(18.5, 19.2, logKm));
  look = mix3(look, sun, ease(20.3, 21.3, logKm));
  return { basis, eye: add3(look, scale3(basis.back, awayKm)) };
}

/** A camera as seen from inside a set of axes: its own three in them, and
 *  where it is, in that set's unit from its origin. Points given in those
 *  axes are then placed straight from their own numbers, which keeps small
 *  things exact when the world's numbers are astronomical. */
export interface LocalCamera {
  right: Vec3;
  up: Vec3;
  back: Vec3;
  eye: Vec3;
}

export function localCamera(
  camera: FlightCamera,
  axes: Axes,
  originKm: Vec3,
  unitKm: number,
): LocalCamera {
  const into = (v: Vec3): Vec3 => [dot3(axes[0], v), dot3(axes[1], v), dot3(axes[2], v)];
  return {
    right: into(camera.basis.right),
    up: into(camera.basis.up),
    back: into(camera.basis.back),
    eye: scale3(into(sub3(camera.eye, originKm)), 1 / unitKm),
  };
}
