/**
 * Where the Sun, the Moon and the other planets are in the sky at a given
 * moment, as directions from the Earth's centre.
 *
 * Paul Schlyter's "How to compute planetary positions" — Keplerian elements
 * with slow drifts, plus the largest lunar perturbations. Good to about a
 * degree for the planets and half a degree for the Moon: far finer than the
 * globe's sky needs, and all of it pure arithmetic with no tables to ship.
 */

const DEG = Math.PI / 180;
const AU_KM = 149_597_870.7; // the same as globe/flightPath.ts

export type SkyBody =
  | "sun"
  | "moon"
  | "mercury"
  | "venus"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export interface SkyPosition {
  body: SkyBody;
  /** Right ascension and declination, radians. */
  ra: number;
  dec: number;
  /** Distance from the Earth's centre, km. */
  distanceKm?: number;
}

interface Elements {
  N: number; // longitude of the ascending node
  i: number; // inclination
  w: number; // argument of perihelion
  a: number; // semi-major axis (AU; Earth radii for the Moon)
  e: number; // eccentricity
  M: number; // mean anomaly
}

/** Orbital elements at day `d` (days from 2000 Jan 0.0 UT), in degrees. */
function elements(body: Exclude<SkyBody, "sun"> | "sunOrbit", d: number): Elements {
  switch (body) {
    case "sunOrbit":
      return { N: 0, i: 0, w: 282.9404 + 4.70935e-5 * d, a: 1, e: 0.016709 - 1.151e-9 * d, M: 356.047 + 0.9856002585 * d };
    case "moon":
      return { N: 125.1228 - 0.0529538083 * d, i: 5.1454, w: 318.0634 + 0.1643573223 * d, a: 60.2666, e: 0.0549, M: 115.3654 + 13.0649929509 * d };
    case "mercury":
      return { N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d };
    case "venus":
      return { N: 76.6799 + 2.4659e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.891 + 1.38374e-5 * d, a: 0.72333, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d };
    case "mars":
      return { N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d };
    case "jupiter":
      return { N: 100.4542 + 2.76854e-5 * d, i: 1.303 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.895 + 0.0830853001 * d };
    case "saturn":
      return { N: 113.6634 + 2.3898e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.967 + 0.0334442282 * d };
    case "uranus":
      return { N: 74.0005 + 1.3978e-5 * d, i: 0.7733 + 1.9e-8 * d, w: 96.6612 + 3.0565e-5 * d, a: 19.18171 - 1.55e-8 * d, e: 0.047318 + 7.45e-9 * d, M: 142.5905 + 0.011725806 * d };
    case "neptune":
      return { N: 131.7806 + 3.0173e-5 * d, i: 1.77 - 2.55e-7 * d, w: 272.8461 - 6.027e-6 * d, a: 30.05826 + 3.313e-8 * d, e: 0.008606 + 2.15e-9 * d, M: 260.2471 + 0.005995147 * d };
  }
}

/** Position in the orbit's own ecliptic frame (heliocentric, or geocentric
 *  for the Moon), from the elements. */
function orbitAt(el: Elements, E: number) {
  const { e } = el;
  const xv = el.a * (Math.cos(E) - e);
  const yv = el.a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const N = el.N * DEG;
  const i = el.i * DEG;
  const vw = v + el.w * DEG;
  const x = r * (Math.cos(N) * Math.cos(vw) - Math.sin(N) * Math.sin(vw) * Math.cos(i));
  const y = r * (Math.sin(N) * Math.cos(vw) + Math.cos(N) * Math.sin(vw) * Math.cos(i));
  const z = r * Math.sin(vw) * Math.sin(i);
  return { x, y, z, lon: vw, r };
}

function orbitPosition(el: Elements) {
  const M = el.M * DEG;
  const { e } = el;
  // Kepler's equation, a few Newton steps from a good first guess.
  let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
  for (let k = 0; k < 5; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return orbitAt(el, E);
}

const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"] as const;
const orbitalDay = (date: Date) => date.getTime() / 86_400_000 + 2440587.5 - 2451543.5;

/** How many points an orbit is drawn with: enough that the ring reads as a
 *  curve when it fills the screen (globe/spaceFlight.ts). */
const ORBIT_POINTS = 120;

/** How far the Earth's axis leans from the pole of the planets' plane at
 *  `date`, radians: the turn between ecliptic and equatorial axes. */
export function obliquity(date: Date): number {
  return (23.4393 - 3.563e-7 * orbitalDay(date)) * DEG;
}

/** Heliocentric ecliptic positions and osculating orbits in AU. Earth is
 *  opposite the Sun in the same model used by skyPositions. */
export function solarSystem(date: Date) {
  const d = orbitalDay(date);
  return PLANETS.map((body) => {
    const el = elements(body === "earth" ? "sunOrbit" : body, d);
    const sign = body === "earth" ? -1 : 1;
    const vector = ({ x, y, z }: { x: number; y: number; z: number }): [number, number, number] =>
      [x * sign, y * sign, z * sign];
    return {
      body,
      pos: vector(orbitPosition(el)),
      orbit: Array.from({ length: ORBIT_POINTS }, (_, i) =>
        vector(orbitAt(el, (i * 2 * Math.PI) / ORBIT_POINTS)),
      ),
    };
  });
}

/** Ecliptic cartesian (geocentric) -> right ascension / declination. */
function toEquatorial(x: number, y: number, z: number, d: number) {
  const ecl = (23.4393 - 3.563e-7 * d) * DEG;
  const xe = x;
  const ye = y * Math.cos(ecl) - z * Math.sin(ecl);
  const ze = y * Math.sin(ecl) + z * Math.cos(ecl);
  return { ra: Math.atan2(ye, xe), dec: Math.atan2(ze, Math.hypot(xe, ye)) };
}

/** Every body's direction at `date`. */
export function skyPositions(date: Date): SkyPosition[] {
  const d = orbitalDay(date);

  // The Sun, as seen from the Earth: the Earth's orbit turned round.
  const sunEl = elements("sunOrbit", d);
  const sunOrbit = orbitPosition(sunEl);
  const xs = sunOrbit.r * Math.cos(sunOrbit.lon);
  const ys = sunOrbit.r * Math.sin(sunOrbit.lon);
  const out: SkyPosition[] = [{ body: "sun", ...toEquatorial(xs, ys, 0, d), distanceKm: sunOrbit.r * AU_KM }];

  // The Moon: geocentric already, plus its largest perturbations.
  const mEl = elements("moon", d);
  const moon = orbitPosition(mEl);
  const Ms = sunEl.M * DEG;
  const Mm = mEl.M * DEG;
  const Ls = (sunEl.M + sunEl.w) * DEG;
  const Lm = (mEl.M + mEl.w + mEl.N) * DEG;
  const D = Lm - Ls;
  const F = Lm - mEl.N * DEG;
  let lon = Math.atan2(moon.y, moon.x);
  let lat = Math.atan2(moon.z, Math.hypot(moon.x, moon.y));
  lon +=
    (-1.274 * Math.sin(Mm - 2 * D) +
      0.658 * Math.sin(2 * D) -
      0.186 * Math.sin(Ms) -
      0.059 * Math.sin(2 * Mm - 2 * D) -
      0.057 * Math.sin(Mm - 2 * D + Ms) +
      0.053 * Math.sin(Mm + 2 * D) +
      0.046 * Math.sin(2 * D - Ms) +
      0.041 * Math.sin(Mm - Ms) -
      0.035 * Math.sin(D) -
      0.031 * Math.sin(Mm + Ms)) *
    DEG;
  lat +=
    (-0.173 * Math.sin(F - 2 * D) -
      0.055 * Math.sin(Mm - F - 2 * D) -
      0.046 * Math.sin(Mm + F - 2 * D) +
      0.033 * Math.sin(F + 2 * D)) *
    DEG;
  out.push({
    body: "moon",
    ...toEquatorial(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat), d),
    distanceKm: (moon.r - 0.58 * Math.cos(Mm - 2 * D) - 0.46 * Math.cos(2 * D)) * 6378.137,
  });

  // The planets: heliocentric orbit + the Sun's geocentric position.
  for (const body of PLANETS) {
    if (body === "earth") continue;
    const p = orbitPosition(elements(body, d));
    out.push({
      body,
      ...toEquatorial(p.x + xs, p.y + ys, p.z, d),
      distanceKm: Math.hypot(p.x + xs, p.y + ys, p.z) * AU_KM,
    });
  }
  return out;
}

/** Greenwich mean sidereal time at `date`, radians — turns sky directions
 *  (right ascension) into Earth-fixed ones (longitude = RA - GMST). */
export function gmst(date: Date): number {
  const d = date.getTime() / 86_400_000 - 10957.5; // days since J2000.0
  const hours = (18.697374558 + 24.06570982441908 * d) % 24;
  return ((hours < 0 ? hours + 24 : hours) * 15) * DEG;
}

/** Undo equatorial precession (IAU 1976) to line up directions of date
 *  with NASA's J2000 star map. Return the rotation to reuse on each axis. */
export function precessToJ2000(date: Date) {
  const t = (date.getTime() / 86_400_000 - 10957.5) / 36525;
  const arcsec = DEG / 3600;
  const zeta = t * (2306.2181 + t * (0.30188 + 0.017998 * t)) * arcsec;
  const z = t * (2306.2181 + t * (1.09468 + 0.018203 * t)) * arcsec;
  const theta = t * (2004.3109 + t * (-0.42665 - 0.041833 * t)) * arcsec;
  const ca = Math.cos(zeta), sa = Math.sin(zeta);
  const cb = Math.cos(z), sb = Math.sin(z);
  const cc = Math.cos(theta), sc = Math.sin(theta);
  return ([x, y, z]: [number, number, number]): [number, number, number] => {
    const x1 = cb * x + sb * y;
    const y1 = -sb * x + cb * y;
    const x2 = cc * x1 + sc * z;
    return [ca * x2 + sa * y1, -sa * x2 + ca * y1, -sc * x1 + cc * z];
  };
}

export type Planet = Exclude<SkyBody, "sun" | "moon">;

/** What painting a planet's face needs (globe/planetFace.ts): from the
 *  planet, the ways to the Earth and to the Sun, its north pole, and its
 *  prime meridian (longitude 0 on its equator). Unit vectors in equatorial
 *  axes of date: x to the March equinox, z to the sky's north pole. */
export interface PlanetFacing {
  toEarth: [number, number, number];
  toSun: [number, number, number];
  pole: [number, number, number];
  meridian: [number, number, number];
}

/**
 * Each planet's north pole (right ascension, declination) and how far it
 * has turned (W, from where its equator crosses the sky's), from the IAU
 * working group on cartographic coordinates and rotational elements (2015),
 * without its small periodic terms: [α0, α0 a century, δ0, δ0 a century, W,
 * W a day], degrees, from 2000 January 1.5. Venus and Uranus turn
 * backwards. The poles are given in the axes of 2000; the sky has precessed
 * a third of a degree from them since, too little to see in a disc this
 * size.
 */
const ROTATION: Record<Planet, [number, number, number, number, number, number]> = {
  mercury: [281.0103, -0.0328, 61.4155, -0.0049, 329.5988, 6.1385108],
  venus: [272.76, 0, 67.16, 0, 160.2, -1.4813688],
  mars: [317.269202, -0.10927547, 54.432516, -0.05827105, 176.049863, 350.891982443297],
  jupiter: [268.056595, -0.006499, 64.495303, 0.002413, 284.95, 870.536],
  saturn: [40.589, -0.036, 83.537, -0.004, 38.9, 810.7939024],
  uranus: [257.311, 0, -15.175, 0, 203.81, -501.1600928],
  neptune: [299.36, 0, 43.46, 0, 249.978, 541.1397757],
};

/** Every planet's facing at `date` (see PlanetFacing). */
export function planetFacings(date: Date): Map<Planet, PlanetFacing> {
  const d = orbitalDay(date);
  const ecl = (23.4393 - 3.563e-7 * d) * DEG;
  const ce = Math.cos(ecl);
  const se = Math.sin(ecl);
  const unit = (x: number, y: number, z: number): [number, number, number] => {
    const n = Math.hypot(x, y, z) || 1;
    return [x / n, y / n, z / n];
  };
  /** An ecliptic vector in equatorial axes, one long. */
  const equatorial = (x: number, y: number, z: number) => unit(x, y * ce - z * se, y * se + z * ce);
  // The Sun from the Earth, ecliptic, AU.
  const sunOrbit = orbitPosition(elements("sunOrbit", d));
  const xs = sunOrbit.r * Math.cos(sunOrbit.lon);
  const ys = sunOrbit.r * Math.sin(sunOrbit.lon);
  const days = date.getTime() / 86_400_000 - 10957.5; // since 2000 January 1.5
  const T = days / 36525;
  const out = new Map<Planet, PlanetFacing>();
  for (const body of PLANETS) {
    if (body === "earth") continue;
    const p = orbitPosition(elements(body, d));
    const [a0, a1, d0, d1, w0, w1] = ROTATION[body];
    const ra = (a0 + a1 * T) * DEG;
    const dec = (d0 + d1 * T) * DEG;
    const w = (((w0 + w1 * days) % 360) + 360) % 360 * DEG;
    const cd = Math.cos(dec);
    const sd = Math.sin(dec);
    const ca = Math.cos(ra);
    const sa = Math.sin(ra);
    // The prime meridian: W along the planet's equator from where it
    // crosses the sky's going north, towards its own 90° east.
    const node = [-sa, ca, 0];
    const across = [-sd * ca, -sd * sa, cd];
    out.set(body, {
      toEarth: equatorial(-(p.x + xs), -(p.y + ys), -p.z),
      toSun: equatorial(-p.x, -p.y, -p.z),
      pole: [cd * ca, cd * sa, sd],
      meridian: unit(
        Math.cos(w) * node[0] + Math.sin(w) * across[0],
        Math.cos(w) * node[1] + Math.sin(w) * across[1],
        Math.cos(w) * node[2] + Math.sin(w) * across[2],
      ),
    });
  }
  return out;
}
