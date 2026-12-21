/**
 * What there is to see on the way out from the Earth (spaceFlight.ts): the
 * belts of the solar system, the stars round the Sun, the Milky Way, its
 * neighbours, and the web of galaxies out to the edge of what can be seen.
 *
 * None of it is a picture. Each is a cloud of points in space — every point
 * a place, a size and a colour — that the flight's camera really moves
 * through, so near things pass and far things hold still, as they would.
 * The well-known ones are where they really are: the stars with names, the
 * Magellanic Clouds, Andromeda, the great clusters. The rest (which star is
 * where, the shape of each spiral arm, the threads of the web) is made up by
 * rule from a fixed seed, so it is the same sky on every mirror and on every
 * visit, and is built once in a session.
 *
 * Two sets of axes, both centred on the Sun:
 *   ecliptic  the plane of the planets (x to the March equinox), in AU;
 *   galactic  the plane of the Milky Way (x to its centre, z to its north
 *             pole), in light-years, or thousands or millions of them.
 */
import { cross3, dot3, unit3, type Vec3 } from "./vec";

/** Floats per point: x, y, z, how wide it is (in the cloud's unit), r, g, b. */
export const POINT_FLOATS = 7;

export interface Cloud {
  data: Float32Array;
  count: number;
}

type Rgb = [number, number, number];

const DEG = Math.PI / 180;

/** The Sun's distance from the centre of the Milky Way, thousand light-years. */
export const SUN_FROM_CENTRE = 26.7;
/** How far the Milky Way's disc of stars reaches, thousand light-years. */
export const MILKY_WAY_RADIUS = 55;
/** How far light from the early universe has come to reach us, as the
 *  distance to where it set out is now: thousand million light-years. */
export const UNIVERSE_RADIUS = 46.5;

// ----- Numbers by rule ------------------------------------------------------

/** A stream of numbers that is the same every time (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Bell-shaped round 0, about two thirds of them within 1 either side. */
  const gauss = () =>
    Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
  /** A direction, any one as likely as another. */
  const dir = (): Vec3 => {
    const z = 2 * rand() - 1;
    const a2 = 2 * Math.PI * rand();
    const s = Math.sqrt(1 - z * z);
    return [s * Math.cos(a2), s * Math.sin(a2), z];
  };
  return { rand, gauss, dir };
}
type Dice = ReturnType<typeof seeded>;

class Builder {
  private buf = new Float32Array(POINT_FLOATS * 4096);
  count = 0;
  add(x: number, y: number, z: number, size: number, [r, g, b]: Rgb, bright = 1) {
    if ((this.count + 1) * POINT_FLOATS > this.buf.length) {
      const bigger = new Float32Array(this.buf.length * 2);
      bigger.set(this.buf);
      this.buf = bigger;
    }
    this.buf.set(
      [x, y, z, size, (r / 255) * bright, (g / 255) * bright, (b / 255) * bright],
      this.count * POINT_FLOATS,
    );
    this.count += 1;
  }
  done(): Cloud {
    return {
      data: this.buf.slice(0, this.count * POINT_FLOATS),
      count: this.count,
    };
  }
}

// ----- Directions -----------------------------------------------------------

/** From the sky's own coordinates (right ascension, declination — J2000) to
 *  the Milky Way's axes: the standard turn. Its rows are, in the sky's axes,
 *  the way to the galaxy's centre, the way the Sun is carried round it, and
 *  the galaxy's north pole. */
export const GALACTIC_AXES: [Vec3, Vec3, Vec3] = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];

const eqToGal = (v: Vec3): Vec3 => [
  dot3(GALACTIC_AXES[0], v),
  dot3(GALACTIC_AXES[1], v),
  dot3(GALACTIC_AXES[2], v),
];
const eqDir = (raDeg: number, decDeg: number): Vec3 => [
  Math.cos(decDeg * DEG) * Math.cos(raDeg * DEG),
  Math.cos(decDeg * DEG) * Math.sin(raDeg * DEG),
  Math.sin(decDeg * DEG),
];
/** A place in the sky at a distance, in the Milky Way's axes. */
const galAt = (raDeg: number, decDeg: number, dist: number): Vec3 => {
  const g = eqToGal(eqDir(raDeg, decDeg));
  return [g[0] * dist, g[1] * dist, g[2] * dist];
};
/** Which way a galaxy's disc faces, from how it is seen in our sky: tipped
 *  `tilt` degrees from face-on, its long axis `turn` degrees east of north. */
function discFacing(raDeg: number, decDeg: number, tilt: number, turn: number): Vec3 {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const sight = eqDir(raDeg, decDeg);
  const north: Vec3 = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  const east: Vec3 = [-Math.sin(ra), Math.cos(ra), 0];
  const a = (turn + 90) * DEG; // the short axis, across the long one
  const short: Vec3 = [
    Math.cos(a) * north[0] + Math.sin(a) * east[0],
    Math.cos(a) * north[1] + Math.sin(a) * east[1],
    Math.cos(a) * north[2] + Math.sin(a) * east[2],
  ];
  const c = Math.cos(tilt * DEG);
  const s = Math.sin(tilt * DEG);
  return unit3(
    eqToGal([
      c * sight[0] + s * short[0],
      c * sight[1] + s * short[1],
      c * sight[2] + s * short[2],
    ]),
  );
}

// ----- Things with names ----------------------------------------------------

export interface Mark {
  /** What the mirror writes beside it. */
  name: string;
  /** The same in Chinese and in English, written small under it. English
   *  is left out where it is the Norwegian. */
  zh?: string;
  en?: string;
  /** Where it is from the Sun, light-years, in the Milky Way's axes. */
  at: Vec3;
  /** How far away that is, light-years: the flight names a thing while its
   *  camera is at about that distance from home. */
  far: number;
}

interface Star {
  name?: string;
  /** The name in Chinese and in English, written small under it. */
  zh?: string;
  en?: string;
  ra: number;
  dec: number;
  /** Light-years. */
  dist: number;
  color: Rgb;
  /** How big and bright it is drawn beside an ordinary star (1). */
  big: number;
}

const WHITE: Rgb = [255, 250, 240];
const BLUE: Rgb = [185, 208, 255];
const YELLOW: Rgb = [255, 236, 190];
const ORANGE: Rgb = [255, 196, 130];
const RED: Rgb = [255, 150, 110];

// The Sun's neighbours, and the stars everybody knows by name. Places and
// distances from the Hipparcos and Gaia catalogues, rounded.
const NEAR_STARS: Star[] = [
  { name: "Proxima Centauri", zh: "比邻星", ra: 217.43, dec: -62.68, dist: 4.24, color: RED, big: 1.5 },
  { ra: 219.9, dec: -60.83, dist: 4.37, color: YELLOW, big: 2.4 }, // Alpha Centauri
  { ra: 269.45, dec: 4.69, dist: 5.96, color: RED, big: 1 }, // Barnard's star
  { name: "Sirius", zh: "天狼星", ra: 101.29, dec: -16.72, dist: 8.6, color: BLUE, big: 2.8 },
  { ra: 53.23, dec: -9.46, dist: 10.5, color: ORANGE, big: 1.3 }, // Epsilon Eridani
  { ra: 114.83, dec: 5.22, dist: 11.46, color: WHITE, big: 2.2 }, // Procyon
  { name: "Altair", zh: "牛郎星", ra: 297.7, dec: 8.87, dist: 16.7, color: WHITE, big: 2.3 },
  { name: "Vega", zh: "织女星", ra: 279.23, dec: 38.78, dist: 25, color: BLUE, big: 2.5 },
  { ra: 344.41, dec: -29.62, dist: 25.1, color: WHITE, big: 2 }, // Fomalhaut
  { ra: 116.33, dec: 28.03, dist: 33.8, color: ORANGE, big: 2 }, // Pollux
  { name: "Arcturus", zh: "大角星", ra: 213.92, dec: 19.18, dist: 36.7, color: ORANGE, big: 2.6 },
  { ra: 79.17, dec: 46.0, dist: 42.9, color: YELLOW, big: 2.4 }, // Capella
];

/** Karlsvogna, bowl to handle, in the order the line joins them. */
const DIPPER: Star[] = [
  { ra: 165.93, dec: 61.75, dist: 123, color: ORANGE, big: 2.2 }, // Dubhe
  { ra: 165.46, dec: 56.38, dist: 79.7, color: WHITE, big: 2 }, // Merak
  { ra: 178.46, dec: 53.69, dist: 83.2, color: WHITE, big: 2 }, // Phecda
  { ra: 183.86, dec: 57.03, dist: 80.5, color: WHITE, big: 1.7 }, // Megrez
  { ra: 193.51, dec: 55.96, dist: 82.6, color: WHITE, big: 2.2 }, // Alioth
  { ra: 200.98, dec: 54.93, dist: 82.9, color: WHITE, big: 2.1 }, // Mizar
  { ra: 206.89, dec: 49.31, dist: 103.9, color: BLUE, big: 2.1 }, // Alkaid
];

// Far enough to be among the Milky Way's bright giants.
const FAR_STARS: Star[] = [
  { name: "Canopus", zh: "老人星", ra: 95.99, dec: -52.7, dist: 310, color: WHITE, big: 3 },
  { name: "Polarstjernen", zh: "北极星", en: "Polaris", ra: 37.95, dec: 89.26, dist: 433, color: YELLOW, big: 2.6 },
  { name: "Betelgeuse", zh: "参宿四", ra: 88.79, dec: 7.41, dist: 550, color: RED, big: 3 },
  { ra: 247.35, dec: -26.43, dist: 550, color: RED, big: 2.8 }, // Antares
  { ra: 78.63, dec: -8.2, dist: 860, color: BLUE, big: 3 }, // Rigel
  { name: "Deneb", zh: "天津四", ra: 310.36, dec: 45.28, dist: 2600, color: WHITE, big: 3.2 },
];

const PLEIADES = { ra: 56.87, dec: 24.12, dist: 444 };
const ORION_NEBULA = { ra: 83.82, dec: -5.39, dist: 1344 };

const starMark = (s: Star): Mark[] =>
  s.name ? [{ name: s.name, zh: s.zh, en: s.en, at: galAt(s.ra, s.dec, s.dist), far: s.dist }] : [];

/** The stars the flight names as it passes them. */
export const STAR_MARKS: Mark[] = [
  ...NEAR_STARS.flatMap(starMark),
  ...FAR_STARS.flatMap(starMark),
  { name: "Sjustjernen", zh: "昴星团", en: "Pleiades", at: galAt(PLEIADES.ra, PLEIADES.dec, PLEIADES.dist), far: PLEIADES.dist },
  { name: "Oriontåken", zh: "猎户座大星云", en: "Orion Nebula", at: galAt(ORION_NEBULA.ra, ORION_NEBULA.dec, ORION_NEBULA.dist), far: ORION_NEBULA.dist },
];

/** Karlsvogna: its seven stars in order, for the line through them, and where
 *  its name goes. */
export const DIPPER_LINE: Vec3[] = DIPPER.map((s) => galAt(s.ra, s.dec, s.dist));
export const DIPPER_MARK: Mark = {
  name: "Karlsvogna",
  zh: "北斗七星",
  en: "Big Dipper",
 
  at: galAt(183.86, 57.03, 80.5),
  far: 90,
};

const KLY = 1000;
const MLY = 1e6;

const LMC = { ra: 80.89, dec: -69.76, dist: 163 * KLY };
const SMC = { ra: 13.19, dec: -72.83, dist: 200 * KLY };
const ANDROMEDA = { ra: 10.685, dec: 41.269, dist: 2.54 * MLY, tilt: 77.5, turn: 37.7 };
const TRIANGULUM = { ra: 23.462, dec: 30.66, dist: 2.73 * MLY, tilt: 54, turn: 23 };

/** The Milky Way's two companions that can be seen with the naked eye. */
export const SATELLITE_MARKS: Mark[] = [
  { name: "Den store magellanske sky", zh: "大麦哲伦云", en: "Large Magellanic Cloud", at: galAt(LMC.ra, LMC.dec, LMC.dist), far: LMC.dist },
  { name: "Den lille magellanske sky", zh: "小麦哲伦云", en: "Small Magellanic Cloud", at: galAt(SMC.ra, SMC.dec, SMC.dist), far: SMC.dist },
];

/** Where Andromeda is from the Sun, light-years in the Milky Way's axes:
 *  the flight's camera (flightPath.ts) frames our group of galaxies between
 *  it and us. */
export const ANDROMEDA_AT: Vec3 = galAt(ANDROMEDA.ra, ANDROMEDA.dec, ANDROMEDA.dist);

/** The other two big galaxies of our group. */
export const GALAXY_MARKS: Mark[] = [
  { name: "Andromedagalaksen", zh: "仙女座星系", en: "Andromeda Galaxy", at: galAt(ANDROMEDA.ra, ANDROMEDA.dec, ANDROMEDA.dist), far: ANDROMEDA.dist },
  { name: "Triangelgalaksen", zh: "三角座星系", en: "Triangulum Galaxy", at: galAt(TRIANGULUM.ra, TRIANGULUM.dec, TRIANGULUM.dist), far: TRIANGULUM.dist },
];

interface Cluster {
  name?: string;
  /** The name in Chinese and in English, written small under it. */
  zh?: string;
  en?: string;
  ra: number;
  dec: number;
  /** Million light-years. */
  dist: number;
  /** How many galaxies it gets beside an ordinary knot of the web (1). */
  rich: number;
}

// The great clusters of galaxies near us; the web is hung between them.
const CLUSTERS: Cluster[] = [
  { name: "Virgohopen", zh: "室女座星系团", en: "Virgo Cluster", ra: 187.71, dec: 12.39, dist: 54, rich: 5 },
  { ra: 54.62, dec: -35.45, dist: 62, rich: 2 }, // Fornax
  { ra: 192.2, dec: -41.3, dist: 170, rich: 4 }, // Centaurus
  { ra: 159.17, dec: -27.52, dist: 190, rich: 3 }, // Hydra
  { name: "Den store attraktoren", zh: "巨引源", en: "Great Attractor", ra: 243.59, dec: -60.87, dist: 222, rich: 5 }, // Norma
  { ra: 49.95, dec: 41.51, dist: 240, rich: 5 }, // Perseus
  { name: "Comahopen", zh: "后发座星系团", en: "Coma Cluster", ra: 194.95, dec: 27.98, dist: 321, rich: 6 },
  { ra: 176.1, dec: 19.8, dist: 330, rich: 3 }, // Leo
  { ra: 241.31, dec: 17.75, dist: 500, rich: 4 }, // Hercules
  { name: "Shapley-superhopen", zh: "夏普力超星系团", en: "Shapley Supercluster", ra: 201.99, dec: -31.5, dist: 650, rich: 8 },
];

/** The clusters the flight names. */
export const CLUSTER_MARKS: Mark[] = CLUSTERS.flatMap((c) =>
  c.name
    ? [{ name: c.name, zh: c.zh, en: c.en, at: galAt(c.ra, c.dec, c.dist * MLY), far: c.dist * MLY }]
    : [],
);

// ----- The solar system -----------------------------------------------------

/** The asteroid belt, between Mars and Jupiter. Ecliptic axes, AU. */
function asteroidBelt(): Cloud {
  const { rand, gauss } = seeded(11);
  const b = new Builder();
  for (let i = 0; i < 1400; i += 1) {
    const r = 2.1 + 1.2 * (rand() + rand()) * 0.5 + gauss() * 0.06;
    const a = rand() * 2 * Math.PI;
    const tip = gauss() * 6 * DEG;
    b.add(
      r * Math.cos(a) * Math.cos(tip),
      r * Math.sin(a) * Math.cos(tip),
      r * Math.sin(tip),
      0.006,
      [205, 192, 170],
      0.3 + rand() * 0.35,
    );
  }
  return b.done();
}

/** The Kuiper belt: the ring of ice beyond Neptune. Ecliptic axes, AU. */
function kuiperBelt(): Cloud {
  const { rand, gauss } = seeded(12);
  const b = new Builder();
  for (let i = 0; i < 2600; i += 1) {
    // Most of it between 39 and 48 AU, thinning out to 55.
    const r = rand() < 0.75 ? 39 + 9 * rand() + gauss() * 1.2 : 31 + 24 * rand();
    const a = rand() * 2 * Math.PI;
    const tip = gauss() * 7 * DEG;
    b.add(
      r * Math.cos(a) * Math.cos(tip),
      r * Math.sin(a) * Math.cos(tip),
      r * Math.sin(tip),
      0.12,
      [176, 196, 226],
      0.25 + rand() * 0.3,
    );
  }
  return b.done();
}

/** The Oort cloud: the shell of comets round the solar system, out to a
 *  light-year and a half. Ecliptic axes, thousands of AU. */
function oortCloud(): Cloud {
  const { rand, gauss, dir } = seeded(13);
  const b = new Builder();
  for (let i = 0; i < 5000; i += 1) {
    // A third of them in the thick inner part, within 20 thousand AU; the
    // rest thinning outward through the great shell, to 100 thousand.
    const r = rand() < 0.3 ? 3 + 17 * rand() : 20 + 80 * Math.pow(rand(), 0.75);
    const d = dir();
    // The inner part is a thick disc near the planets' plane; further out
    // passing stars have stirred it into a ball.
    const flat = r < 20 ? 0.35 + 0.65 * (r / 20) : 1;
    const z = d[2] * flat + (flat < 1 ? gauss() * 0.05 : 0);
    const n = Math.hypot(d[0], d[1], z) || 1;
    b.add((r * d[0]) / n, (r * d[1]) / n, (r * z) / n, 0.26, [156, 180, 220], 0.3 + rand() * 0.3);
  }
  return b.done();
}

// ----- The stars ------------------------------------------------------------

/** A star of the kind most stars are: small, cool and faint, with a few
 *  hot bright ones among them. */
function anyStar(rand: () => number): { color: Rgb; bright: number; big: number } {
  const u = rand();
  if (u < 0.68) return { color: RED, bright: 0.28 + rand() * 0.2, big: 0.8 };
  if (u < 0.82) return { color: ORANGE, bright: 0.45 + rand() * 0.2, big: 0.95 };
  if (u < 0.92) return { color: YELLOW, bright: 0.6 + rand() * 0.2, big: 1.1 };
  if (u < 0.975) return { color: WHITE, bright: 0.75 + rand() * 0.2, big: 1.3 };
  return { color: BLUE, bright: 0.9, big: 1.7 };
}

/** The Sun's neighbourhood: every star within 70 light-years, the Sun one
 *  of them at the middle. Galactic axes, light-years. */
function nearStars(): Cloud {
  const { rand, dir } = seeded(21);
  const b = new Builder();
  // Far wider than any star: a star's own disc is nothing at these
  // distances, and this is the glare that makes it a point of light.
  const size = 0.22;
  // The Sun, a yellow star like the rest.
  b.add(0, 0, 0, size * 2.6, [255, 240, 200], 1);
  for (const s of [...NEAR_STARS, ...DIPPER.filter((d) => d.dist < 70)]) {
    const p = galAt(s.ra, s.dec, s.dist);
    b.add(p[0], p[1], p[2], size * s.big, s.color, 1);
  }
  for (let i = 0; i < 2600; i += 1) {
    // Evenly through the ball, but none nearer than the real nearest.
    const r = 70 * Math.cbrt(rand());
    if (r < 6.5) continue;
    const d = dir();
    const kind = anyStar(rand);
    b.add(r * d[0], r * d[1], r * d[2], size * kind.big, kind.color, kind.bright);
  }
  return b.done();
}

/** The bright stars of our part of the Milky Way, out to 4500 light-years:
 *  a slab, as the galaxy's disc is thin. Galactic axes, light-years. */
function farStars(): Cloud {
  const { rand, gauss } = seeded(22);
  const b = new Builder();
  const size = 6.5;
  for (const s of [...FAR_STARS, ...DIPPER.filter((d) => d.dist >= 70)]) {
    const p = galAt(s.ra, s.dec, s.dist);
    b.add(p[0], p[1], p[2], size * 0.5 * s.big, s.color, 1);
  }
  // Sjustjernen (the Pleiades): a tight knot of young blue stars.
  const seven = galAt(PLEIADES.ra, PLEIADES.dec, PLEIADES.dist);
  for (let i = 0; i < 10; i += 1) {
    b.add(seven[0] + gauss() * 5, seven[1] + gauss() * 5, seven[2] + gauss() * 5, size * 0.8, BLUE, 0.9);
  }
  // The Orion nebula: a faint rose glow where stars are being born.
  const nebula = galAt(ORION_NEBULA.ra, ORION_NEBULA.dec, ORION_NEBULA.dist);
  for (let i = 0; i < 26; i += 1) {
    b.add(
      nebula[0] + gauss() * 14,
      nebula[1] + gauss() * 14,
      nebula[2] + gauss() * 14,
      size * 5,
      [255, 120, 150],
      0.1,
    );
  }
  for (let i = 0; i < 11000; i += 1) {
    const r = 4500 * Math.sqrt(rand());
    if (r < 75) continue;
    const a = rand() * 2 * Math.PI;
    const z = gauss() * 330;
    const u = rand();
    const color = u < 0.45 ? BLUE : u < 0.75 ? WHITE : u < 0.9 ? YELLOW : ORANGE;
    b.add(r * Math.cos(a), r * Math.sin(a), z, size * (0.7 + rand() * 0.8), color, 0.4 + rand() * 0.5);
  }
  return b.done();
}

// ----- Galaxies -------------------------------------------------------------

const ARM_WIND = Math.tan(12.5 * DEG); // how tightly the Milky Way's arms wind

/** The Milky Way: a bar and bulge of old yellow stars, four arms of young
 *  blue ones with rose patches where stars are born, the thin disc between
 *  them, and the Sun out in a spur between two arms. Its two bright
 *  companions go with it. Galactic axes centred on the SUN, thousand
 *  light-years: the galaxy's centre is at x = SUN_FROM_CENTRE. */
function milkyWay(): Cloud {
  const { rand, gauss, dir } = seeded(31);
  const b = new Builder();
  const size = 0.24;
  const R0 = SUN_FROM_CENTRE;
  /** Placed from the galaxy's centre; stored from the Sun. */
  const put = (x: number, y: number, z: number, s: number, c: Rgb, bright: number) =>
    b.add(x + R0, y, z, s, c, bright);

  // The arms. Seen from the Sun (at angle π from the centre's own x axis)
  // one passes 21.5 thousand light-years out, the next 30.5 — the
  // Sagittarius and Perseus arms, with the Sun between them. Stars are born
  // in knots along an arm, so most of its points gather round those.
  const armAt = (j: number, r: number) => Math.PI + (j * Math.PI) / 2 + Math.log(r / 21.5) / ARM_WIND;
  for (let j = 0; j < 4; j += 1) {
    const knots: [number, number][] = [];
    for (let i = 0; i < 240; i += 1) {
      const r = 9.5 + 47 * Math.pow(rand(), 1.25);
      const a = armAt(j, r);
      const wide = 0.5 + 0.022 * r;
      const kx = r * Math.cos(a) + gauss() * wide;
      const ky = r * Math.sin(a) + gauss() * wide;
      knots.push([kx, ky]);
      // A rose patch on about one knot in three.
      if (rand() < 0.3) put(kx, ky, gauss() * 0.12, size * 2.4, [255, 105, 150], 0.5);
    }
    for (let i = 0; i < 4300; i += 1) {
      let x: number;
      let y: number;
      if (rand() < 0.6) {
        const k = knots[Math.floor(rand() * knots.length)];
        x = k[0] + gauss() * 0.55;
        y = k[1] + gauss() * 0.55;
      } else {
        const r = 9.5 + 47 * Math.pow(rand(), 1.25);
        const a = armAt(j, r);
        const wide = 0.9 + 0.035 * r;
        x = r * Math.cos(a) + gauss() * wide;
        y = r * Math.sin(a) + gauss() * wide;
      }
      const fade = Math.exp(-Math.hypot(x, y) / 40);
      const c: Rgb = rand() < 0.7 ? [190, 214, 255] : [235, 240, 255];
      put(x, y, gauss() * 0.28, size * (0.8 + rand() * 0.7), c, (0.3 + rand() * 0.35) * (0.45 + fade));
    }
  }
  // The Orion spur: the short arm the Sun is in.
  for (let i = 0; i < 520; i += 1) {
    const a = Math.PI - 0.42 + 0.95 * rand();
    const r = 26.9 * Math.exp(ARM_WIND * (a - Math.PI));
    put(
      r * Math.cos(a) + gauss() * 0.55,
      r * Math.sin(a) + gauss() * 0.55,
      gauss() * 0.22,
      size * (0.8 + rand() * 0.5),
      [200, 220, 255],
      0.25 + rand() * 0.3,
    );
  }
  // The disc between the arms: older, warmer, fainter.
  for (let i = 0; i < 7200; i += 1) {
    const r = Math.min(MILKY_WAY_RADIUS + 3, -9 * Math.log(1 - rand() * 0.9985));
    const a = rand() * 2 * Math.PI;
    put(
      r * Math.cos(a),
      r * Math.sin(a),
      gauss() * 0.45,
      size * (0.8 + rand() * 0.6),
      [255, 236, 208],
      0.14 + rand() * 0.2,
    );
  }
  // The bulge, and the bar through it: its near end is on the side the Sun
  // sees at positive longitude, 27 degrees off the line to the centre.
  for (let i = 0; i < 3400; i += 1) {
    put(gauss() * 3.3, gauss() * 3.3, gauss() * 2.1, size * (0.9 + rand() * 0.7), [255, 222, 160], 0.2 + rand() * 0.14);
  }
  const barC = -Math.cos(27 * DEG);
  const barS = Math.sin(27 * DEG);
  for (let i = 0; i < 1900; i += 1) {
    const along = gauss() * 6.4;
    const across = gauss() * 1.6;
    put(
      along * barC - across * barS,
      along * barS + across * barC,
      gauss() * 0.9,
      size * (0.9 + rand() * 0.6),
      [255, 228, 172],
      0.2 + rand() * 0.14,
    );
  }
  // The light of all the stars too faint to be points: wide, soft and dim.
  for (let i = 0; i < 760; i += 1) {
    if (rand() < 0.28) {
      put(gauss() * 3.4, gauss() * 3.4, gauss() * 1.6, 5.5, [255, 214, 150], 0.05);
    } else {
      const j = Math.floor(rand() * 4);
      const r = 10 + 42 * Math.pow(rand(), 1.2);
      const a = armAt(j, r) + gauss() * 0.16;
      put(r * Math.cos(a), r * Math.sin(a), gauss() * 0.3, 4.6, [170, 196, 255], 0.03 + 0.03 * Math.exp(-r / 30));
    }
  }
  // The halo: about 150 globular clusters, each a point.
  for (let i = 0; i < 150; i += 1) {
    const r = 4 + 90 * Math.pow(rand(), 2.4);
    const d = dir();
    put(r * d[0], r * d[1], r * d[2] * 0.85, size * 1.6, [255, 232, 190], 0.4);
  }
  // The Magellanic Clouds, where they are (from the Sun, so added direct).
  const cloudlet = (at: Vec3, n: number, spread: Vec3) => {
    for (let i = 0; i < n; i += 1) {
      const c: Rgb = rand() < 0.5 ? [200, 220, 255] : [255, 240, 220];
      b.add(
        at[0] / KLY + gauss() * spread[0],
        at[1] / KLY + gauss() * spread[1],
        at[2] / KLY + gauss() * spread[2],
        size * (0.8 + rand() * 0.6),
        c,
        0.22 + rand() * 0.25,
      );
    }
  };
  cloudlet(galAt(LMC.ra, LMC.dec, LMC.dist), 900, [4.2, 2.6, 2.2]);
  cloudlet(galAt(SMC.ra, SMC.dec, SMC.dist), 420, [2.4, 1.8, 2.4]);
  return b.done();
}

/** A spiral galaxy in a few hundred points, for one seen from far off. */
function spiral(
  b: Builder,
  dice: Dice,
  o: {
    at: Vec3;
    /** Which way its disc faces. */
    facing: Vec3;
    radius: number;
    arms: number;
    /** How tightly they wind, degrees. */
    wind: number;
    points: number;
    size: number;
    bright: number;
  },
) {
  const { rand, gauss } = dice;
  const n = unit3(o.facing);
  const u = unit3(cross3(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross3(n, u);
  const k = Math.tan(o.wind * DEG);
  const first = rand() * 2 * Math.PI;
  for (let i = 0; i < o.points; i += 1) {
    let x: number;
    let y: number;
    let z: number;
    let c: Rgb;
    if (rand() < 0.3) {
      // The bulge.
      x = gauss() * 0.1 * o.radius;
      y = gauss() * 0.1 * o.radius;
      z = gauss() * 0.06 * o.radius;
      c = [255, 224, 170];
    } else {
      const r = o.radius * (0.14 + 0.86 * Math.pow(rand(), 0.85));
      const arm = Math.floor(rand() * o.arms);
      const a = first + (arm * 2 * Math.PI) / o.arms + Math.log(r / (0.14 * o.radius)) / k + gauss() * 0.28;
      x = r * Math.cos(a);
      y = r * Math.sin(a);
      z = gauss() * 0.015 * o.radius;
      c = rand() < 0.75 ? [196, 216, 255] : [255, 238, 214];
    }
    b.add(
      o.at[0] + x * u[0] + y * v[0] + z * n[0],
      o.at[1] + x * u[1] + y * v[1] + z * n[1],
      o.at[2] + x * u[2] + y * v[2] + z * n[2],
      o.size * (0.8 + rand() * 0.5),
      c,
      o.bright * (0.6 + rand() * 0.7),
    );
  }
}

/** The Milky Way again, small: what stands in its place once the camera is
 *  so far off that its thirty thousand points have run together. Galactic
 *  axes centred on the Sun, million light-years. */
function milkyWayFar(): Cloud {
  const dice = seeded(41);
  const b = new Builder();
  spiral(b, dice, {
    at: [SUN_FROM_CENTRE / KLY, 0, 0],
    facing: [0, 0, 1],
    radius: MILKY_WAY_RADIUS / KLY,
    arms: 4,
    wind: 12.5,
    points: 1300,
    size: 0.009,
    bright: 0.2,
  });
  return b.done();
}

/** Our group of galaxies: Andromeda, the biggest; Triangulum; and the
 *  dwarfs that go round the two big ones. (The Milky Way is its own cloud.)
 *  Galactic axes centred on the Sun, million light-years. */
function localGroup(): Cloud {
  const dice = seeded(42);
  const { rand, dir } = dice;
  const b = new Builder();
  const inMly = (p: Vec3): Vec3 => [p[0] / MLY, p[1] / MLY, p[2] / MLY];
  const m31 = inMly(galAt(ANDROMEDA.ra, ANDROMEDA.dec, ANDROMEDA.dist));
  const m33 = inMly(galAt(TRIANGULUM.ra, TRIANGULUM.dec, TRIANGULUM.dist));
  spiral(b, dice, {
    at: m31,
    facing: discFacing(ANDROMEDA.ra, ANDROMEDA.dec, ANDROMEDA.tilt, ANDROMEDA.turn),
    radius: 0.11,
    arms: 2,
    wind: 9,
    points: 1900,
    size: 0.009,
    bright: 0.2,
  });
  spiral(b, dice, {
    at: m33,
    facing: discFacing(TRIANGULUM.ra, TRIANGULUM.dec, TRIANGULUM.tilt, TRIANGULUM.turn),
    radius: 0.032,
    arms: 3,
    wind: 22,
    points: 520,
    size: 0.008,
    bright: 0.17,
  });
  // The dwarfs: a swarm round each big galaxy, and a few on their own.
  const home: Vec3 = [SUN_FROM_CENTRE / KLY, 0, 0];
  for (let i = 0; i < 72; i += 1) {
    const u = rand();
    const round = u < 0.42 ? home : u < 0.86 ? m31 : [(home[0] + m31[0]) / 2, m31[1] / 2, m31[2] / 2];
    const reach = u < 0.86 ? 0.12 + 0.75 * rand() : 0.6 + 1.9 * rand();
    const d = dir();
    b.add(
      round[0] + d[0] * reach,
      round[1] + d[1] * reach,
      round[2] + d[2] * reach,
      0.014,
      [255, 236, 206],
      0.3 + rand() * 0.3,
    );
  }
  return b.done();
}

/**
 * Galaxies as the universe arranges them: gathered into clusters, the
 * clusters joined by threads of galaxies, with great empty rooms between.
 * `knots` are where the clusters go ([x, y, z, how rich]); each is joined to
 * its nearest few, and points are strewn along the threads and round the
 * knots, with a few left out in the open.
 */
function web(
  b: Builder,
  dice: Dice,
  knots: [number, number, number, number][],
  o: { threads: number; perThread: number; perKnot: number; loose: number; reach: number; size: number },
) {
  const { rand, gauss, dir } = dice;
  const tint = (): Rgb => {
    const u = rand();
    return u < 0.4 ? [255, 232, 200] : u < 0.8 ? [204, 220, 255] : [255, 255, 255];
  };
  const joined = new Set<string>();
  knots.forEach((k, i) => {
    // The knot itself.
    const cell = o.reach * 0.07;
    for (let n = 0; n < o.perKnot * k[3]; n += 1) {
      b.add(
        k[0] + gauss() * cell,
        k[1] + gauss() * cell,
        k[2] + gauss() * cell,
        o.size * (0.8 + rand() * 0.6),
        tint(),
        0.45 + rand() * 0.45,
      );
    }
    // Threads to its nearest neighbours.
    const near = knots
      .map((other, j) => ({ j, d: Math.hypot(other[0] - k[0], other[1] - k[1], other[2] - k[2]) }))
      .filter((x) => x.j !== i)
      .sort((p, q) => p.d - q.d)
      .slice(0, o.threads);
    for (const { j, d } of near) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (joined.has(key)) continue;
      joined.add(key);
      const other = knots[j];
      // A thread sags a little to one side; none is a ruled line.
      const bow = dir();
      const sag = d * 0.12 * gauss();
      const thick = d * 0.035;
      const count = Math.round(o.perThread * Math.sqrt(k[3] * other[3]) * Math.min(1.6, d / o.reach + 0.4));
      for (let n = 0; n < count; n += 1) {
        const t = rand();
        const bend = 4 * t * (1 - t) * sag;
        b.add(
          k[0] + (other[0] - k[0]) * t + bow[0] * bend + gauss() * thick,
          k[1] + (other[1] - k[1]) * t + bow[1] * bend + gauss() * thick,
          k[2] + (other[2] - k[2]) * t + bow[2] * bend + gauss() * thick,
          o.size * (0.7 + rand() * 0.5),
          tint(),
          0.3 + rand() * 0.4,
        );
      }
    }
  });
  for (let n = 0; n < o.loose; n += 1) {
    const k = knots[Math.floor(rand() * knots.length)];
    const d = dir();
    const r = o.reach * (0.2 + 0.9 * rand());
    b.add(k[0] + d[0] * r, k[1] + d[1] * r, k[2] + d[2] * r, o.size * 0.7, tint(), 0.2 + rand() * 0.2);
  }
}

/** Knots scattered through a ball, none too near another. */
function scatter(dice: Dice, count: number, radius: number, apart: number, keep: [number, number, number, number][] = []) {
  const { rand, dir } = dice;
  const knots = [...keep];
  let tries = 0;
  while (knots.length < count + keep.length && tries < count * 40) {
    tries += 1;
    const d = dir();
    const r = radius * Math.cbrt(rand());
    const p: [number, number, number, number] = [d[0] * r, d[1] * r, d[2] * r, 0.6 + rand() * 1.2];
    if (knots.every((k) => Math.hypot(k[0] - p[0], k[1] - p[1], k[2] - p[2]) > apart)) knots.push(p);
  }
  return knots;
}

/** The universe near us, out to 1200 million light-years: every point a
 *  galaxy. The named clusters are where they are; our own group is a small
 *  knot at the middle. Galactic axes centred on the Sun, million
 *  light-years. */
function localUniverse(): Cloud {
  const dice = seeded(51);
  const b = new Builder();
  const real = CLUSTERS.map((c): [number, number, number, number] => {
    const p = galAt(c.ra, c.dec, c.dist);
    return [p[0], p[1], p[2], c.rich];
  });
  const knots = scatter(dice, 250, 1200, 150, [[0, 0, 0, 0.5], ...real]);
  web(b, dice, knots, { threads: 3, perThread: 24, perKnot: 12, loose: 900, reach: 300, size: 1.6 });
  return b.done();
}

/** All of it: the web of galaxies filling the ball of space that light has
 *  had time to cross to us. Its rooms are drawn far bigger than the real
 *  ones (which would be finer than the screen can show), so it reads as a
 *  web. Centred on us; thousand million light-years. */
function cosmicWeb(): Cloud {
  const dice = seeded(61);
  const b = new Builder();
  const knots = scatter(dice, 820, UNIVERSE_RADIUS, 4.6);
  web(b, dice, knots, { threads: 3, perThread: 13, perKnot: 5, loose: 2600, reach: 8, size: 0.21 });
  // Nothing past the edge: light from there has not reached us yet.
  const data = new Float32Array(b.count * POINT_FLOATS);
  const all = b.done();
  let kept = 0;
  for (let i = 0; i < all.count; i += 1) {
    const o = i * POINT_FLOATS;
    if (Math.hypot(all.data[o], all.data[o + 1], all.data[o + 2]) > UNIVERSE_RADIUS) continue;
    data.set(all.data.subarray(o, o + POINT_FLOATS), kept * POINT_FLOATS);
    kept += 1;
  }
  return { data: data.slice(0, kept * POINT_FLOATS), count: kept };
}

// ----- All of it, made once -------------------------------------------------

const MAKERS = {
  asteroidBelt,
  kuiperBelt,
  oortCloud,
  nearStars,
  farStars,
  milkyWay,
  milkyWayFar,
  localGroup,
  localUniverse,
  cosmicWeb,
};
export type CloudName = keyof typeof MAKERS;
export const CLOUD_NAMES = Object.keys(MAKERS) as CloudName[];

const made = new Map<CloudName, Cloud>();

export const cachedCloud = (name: CloudName): Cloud | undefined => made.get(name);

/** Points handed back by the flight's preparation worker. */
export function cacheCloud(name: CloudName, ready: Cloud): void {
  if (!made.has(name)) made.set(name, ready);
}

/** A cloud, built the first time it is asked for and kept for the session:
 *  the globe comes and goes many times a day, and the universe need not be
 *  made again for each visit. */
export function cloud(name: CloudName): Cloud {
  let c = made.get(name);
  if (!c) {
    c = MAKERS[name]();
    made.set(name, c);
  }
  return c;
}
