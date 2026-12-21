// The constellations round the Earth: the best-known ones and the twelve of
// the zodiac, drawn as faint lines between their stars, which twinkle, each
// as big and as bright as it really is, and named in Norwegian, with the
// Chinese and the English under it as the planets are (skyCanvas.ts). The stars are at their catalogue places (J2000, the frame
// NASA's star map behind the globe is drawn in), turned to today's sky so
// each line meets the map's own stars, and laid out by the same lens the
// shader lays the stars out by (skyLens.ts).
//
// The ordinary view looks out level with the sky's equator, so the zodiac,
// Orion and the summer triangle cross the open space either side of the
// Earth; the Big Dipper, Cassiopeia and the Southern Cross lie far north
// and south of it and come into view only where the sky opens wider. The
// Big Dipper's front stars point the way on to the North Star, at the sky's
// pole, nearly always above the top of the screen: a gold arrow shows it.
import { precessToJ2000 } from "../../lib/sky";
import { nameBlockHeight, subLine, subPx, type Named } from "./skyCanvas";
import { projectSky, type SkyLens } from "./skyLens";
import { flightNames } from "./spaceFlight";
import { dot3, type Vec3 } from "./vec";

/** A star's right ascension and declination, J2000, and how bright it is
 *  (visual magnitude: the smaller, the brighter), with "w" after it for the
 *  warm, orange and red stars: "hh:mm:ss ±dd:mm:ss mag [w]". */
type At = string;

interface Figure extends Named {
  stars: Record<string, At>;
  /** Each line runs through the stars it names, in order. None for a
   *  cluster, which is only named. */
  lines: string[][];
}

/** A figure whose lines are checked against its own stars. */
const figure = <K extends string>(
  f: Named & { stars: Record<K, At>; lines: K[][] },
): Figure => f;

/** In the order their names are given room: the famous ones first. */
const FIGURES: Figure[] = [
  figure({
    name: "Orion", zh: "猎户座", en: "Orion",
    stars: {
      betelgeuse: "05:55:10.3 +07:24:25 0.5 w", bellatrix: "05:25:07.9 +06:20:59 1.6",
      meissa: "05:35:08.3 +09:56:03 3.3", alnitak: "05:40:45.5 -01:56:34 1.8",
      alnilam: "05:36:12.8 -01:12:07 1.7", mintaka: "05:32:00.4 -00:17:57 2.2",
      saiph: "05:47:45.4 -09:40:11 2.1", rigel: "05:14:32.3 -08:12:06 0.1",
    },
    lines: [
      ["bellatrix", "meissa", "betelgeuse", "bellatrix", "mintaka", "rigel", "saiph", "alnitak", "betelgeuse"],
      ["alnitak", "alnilam", "mintaka"],
    ],
  }),
  figure({
    name: "Karlsvogna", zh: "北斗七星", en: "Big Dipper",
    stars: {
      dubhe: "11:03:43.7 +61:45:03 1.8 w", merak: "11:01:50.5 +56:22:57 2.4",
      phecda: "11:53:49.8 +53:41:41 2.4", megrez: "12:15:25.6 +57:01:57 3.3",
      alioth: "12:54:01.7 +55:57:35 1.8", mizar: "13:23:55.5 +54:55:31 2.2",
      alkaid: "13:47:32.4 +49:18:48 1.9",
    },
    lines: [["alkaid", "mizar", "alioth", "megrez", "dubhe", "merak", "phecda", "megrez"]],
  }),
  figure({
    name: "Kassiopeia", zh: "仙后座", en: "Cassiopeia",
    stars: {
      caph: "00:09:10.7 +59:08:59 2.3", schedar: "00:40:30.4 +56:32:14 2.2 w",
      navi: "00:56:42.5 +60:43:00 2.5", ruchbah: "01:25:49.0 +60:14:07 2.7",
      segin: "01:54:23.7 +63:40:12 3.4",
    },
    lines: [["caph", "schedar", "navi", "ruchbah", "segin"]],
  }),
  figure({
    name: "Svanen", zh: "天鹅座", en: "Cygnus",
    stars: {
      deneb: "20:41:25.9 +45:16:49 1.3", sadr: "20:22:13.7 +40:15:24 2.2",
      albireo: "19:30:43.3 +27:57:35 3.1 w", gienah: "20:46:12.7 +33:58:13 2.5",
      fawaris: "19:44:58.5 +45:07:51 2.9",
    },
    lines: [["deneb", "sadr", "albireo"], ["fawaris", "sadr", "gienah"]],
  }),
  figure({
    name: "Lyren", zh: "天琴座", en: "Lyra",
    stars: {
      vega: "18:36:56.3 +38:47:01 0.0", epsilon: "18:44:20.3 +39:40:12 4.7",
      zeta: "18:44:46.3 +37:36:18 4.4", sheliak: "18:50:04.8 +33:21:46 3.5",
      sulafat: "18:58:56.6 +32:41:22 3.3", delta: "18:54:30.3 +36:53:55 4.3 w",
    },
    lines: [["epsilon", "vega", "zeta", "sheliak", "sulafat", "delta", "zeta"]],
  }),
  figure({
    name: "Ørnen", zh: "天鹰座", en: "Aquila",
    stars: {
      altair: "19:50:47.0 +08:52:06 0.8", tarazed: "19:46:15.6 +10:36:48 2.7 w",
      alshain: "19:55:18.8 +06:24:24 3.7", delta: "19:25:29.9 +03:06:53 3.4",
      zeta: "19:05:24.6 +13:51:48 3.0", theta: "20:11:18.3 -00:49:17 3.3",
      lambda: "19:06:14.9 -04:52:57 3.4",
    },
    lines: [["zeta", "tarazed", "altair", "alshain", "theta"], ["altair", "delta", "lambda"]],
  }),
  figure({
    name: "Sørkorset", zh: "南十字座", en: "Southern Cross",
    stars: {
      acrux: "12:26:35.9 -63:05:57 0.8", mimosa: "12:47:43.3 -59:41:19 1.3",
      gacrux: "12:31:10.0 -57:06:48 1.6 w", imai: "12:15:08.7 -58:44:56 2.8",
    },
    lines: [["gacrux", "acrux"], ["imai", "mimosa"]],
  }),
  // The zodiac, along the Sun's path round the sky.
  figure({
    name: "Tyren", zh: "金牛座", en: "Taurus",
    stars: {
      aldebaran: "04:35:55.2 +16:30:33 0.9 w", elnath: "05:26:17.5 +28:36:27 1.7",
      zeta: "05:37:38.7 +21:08:33 3.0", gamma: "04:19:47.6 +15:37:39 3.7 w",
      delta: "04:22:56.1 +17:32:33 3.8 w", epsilon: "04:28:37.0 +19:10:49 3.5 w",
      lambda: "04:00:40.8 +12:29:25 3.5",
    },
    lines: [["zeta", "aldebaran", "gamma", "lambda"], ["gamma", "delta", "epsilon", "elnath"]],
  }),
  figure({
    name: "Syvstjernen", zh: "昴星团", en: "Pleiades",
    // The six brightest of the cluster, round Alcyone.
    stars: {
      alcyone: "03:47:29.1 +24:06:18 2.9", atlas: "03:49:09.7 +24:03:12 3.6",
      electra: "03:44:52.5 +24:06:48 3.7", maia: "03:45:49.6 +24:22:04 3.9",
      merope: "03:46:19.6 +23:56:54 4.2", taygeta: "03:45:12.5 +24:28:02 4.3",
    },
    lines: [],
  }),
  figure({
    name: "Tvillingene", zh: "双子座", en: "Gemini",
    stars: {
      castor: "07:34:36.0 +31:53:18 1.6", pollux: "07:45:18.9 +28:01:34 1.1 w",
      tau: "07:11:08.4 +30:14:43 4.4 w", iota: "07:25:43.6 +27:47:53 3.8 w",
      epsilon: "06:43:55.9 +25:07:52 3.0 w", mu: "06:22:57.6 +22:30:49 2.9 w",
      eta: "06:14:52.7 +22:30:24 3.3 w", delta: "07:20:07.4 +21:58:56 3.5",
      zeta: "07:04:06.5 +20:34:13 3.9", alhena: "06:37:42.7 +16:23:57 1.9",
    },
    lines: [
      ["castor", "tau", "epsilon", "mu", "eta"],
      ["pollux", "delta", "zeta", "alhena"],
      ["tau", "iota", "pollux"],
    ],
  }),
  figure({
    name: "Løven", zh: "狮子座", en: "Leo",
    stars: {
      regulus: "10:08:22.3 +11:58:02 1.4", eta: "10:07:20.0 +16:45:45 3.5",
      algieba: "10:19:58.4 +19:50:29 2.0 w", adhafera: "10:16:41.4 +23:25:02 3.4",
      rasalas: "09:52:45.8 +26:00:25 3.9 w", epsilon: "09:45:51.1 +23:46:27 3.0",
      zosma: "11:14:06.5 +20:31:25 2.6", chertan: "11:14:14.4 +15:25:46 3.3",
      denebola: "11:49:03.6 +14:34:19 2.1",
    },
    lines: [
      ["epsilon", "rasalas", "adhafera", "algieba", "eta", "regulus", "chertan", "denebola", "zosma", "algieba"],
      ["zosma", "chertan"],
    ],
  }),
  figure({
    name: "Skorpionen", zh: "天蝎座", en: "Scorpius",
    stars: {
      acrab: "16:05:26.2 -19:48:20 2.6", dschubba: "16:00:20.0 -22:37:18 2.3",
      pi: "15:58:51.1 -26:06:51 2.9", sigma: "16:21:11.3 -25:35:34 2.9",
      antares: "16:29:24.5 -26:25:55 1.1 w", tau: "16:35:53.0 -28:12:58 2.8",
      epsilon: "16:50:09.8 -34:17:36 2.3 w", mu: "16:51:52.2 -38:02:51 3.0",
      zeta: "16:54:35.0 -42:21:41 3.6 w", eta: "17:12:09.2 -43:14:21 3.3",
      sargas: "17:37:19.1 -42:59:52 1.9", iota: "17:47:35.1 -40:07:37 3.0",
      kappa: "17:42:29.3 -39:01:48 2.4", shaula: "17:33:36.5 -37:06:14 1.6",
      lesath: "17:30:45.8 -37:17:45 2.7",
    },
    lines: [
      ["acrab", "dschubba", "pi"],
      ["dschubba", "sigma", "antares", "tau", "epsilon", "mu", "zeta", "eta", "sargas", "iota", "kappa", "shaula", "lesath"],
    ],
  }),
  figure({
    name: "Væren", zh: "白羊座", en: "Aries",
    stars: {
      mesarthim: "01:53:31.8 +19:17:38 3.9", sheratan: "01:54:38.4 +20:48:29 2.6",
      hamal: "02:07:10.4 +23:27:45 2.0 w", bharani: "02:49:59.0 +27:15:38 3.6",
    },
    lines: [["mesarthim", "sheratan", "hamal", "bharani"]],
  }),
  figure({
    name: "Krepsen", zh: "巨蟹座", en: "Cancer",
    stars: {
      acubens: "08:58:29.2 +11:51:28 4.3", altarf: "08:16:30.9 +09:11:08 3.5 w",
      delta: "08:44:41.1 +18:09:15 3.9 w", gamma: "08:43:17.1 +21:28:07 4.7",
      iota: "08:46:41.8 +28:45:36 4.0 w",
    },
    lines: [["altarf", "delta", "acubens"], ["delta", "gamma", "iota"]],
  }),
  figure({
    name: "Jomfruen", zh: "处女座", en: "Virgo",
    stars: {
      zavijava: "11:50:41.7 +01:45:53 3.6", zaniah: "12:19:54.4 -00:40:00 3.9",
      porrima: "12:41:39.6 -01:26:58 2.7", delta: "12:55:36.2 +03:23:51 3.4 w",
      vindemiatrix: "13:02:10.6 +10:57:33 2.8", spica: "13:25:11.6 -11:09:41 1.0",
      heze: "13:34:41.6 -00:35:45 3.4", iota: "14:16:00.9 -06:00:02 4.1",
      mu: "14:43:03.6 -05:39:30 3.9",
    },
    lines: [
      ["zavijava", "zaniah", "porrima", "delta", "vindemiatrix"],
      ["porrima", "spica", "heze", "delta"],
      ["heze", "iota", "mu"],
    ],
  }),
  figure({
    name: "Vekten", zh: "天秤座", en: "Libra",
    stars: {
      alpha: "14:50:52.7 -16:02:30 2.8", beta: "15:17:00.4 -09:22:59 2.6",
      gamma: "15:35:31.6 -14:47:22 3.9 w", sigma: "15:04:04.2 -25:16:55 3.3 w",
      upsilon: "15:37:01.4 -28:08:06 3.6 w", tau: "15:38:39.4 -29:46:40 3.7",
    },
    lines: [["sigma", "alpha", "beta", "gamma", "alpha"], ["gamma", "upsilon", "tau"]],
  }),
  figure({
    name: "Skytten", zh: "射手座", en: "Sagittarius",
    stars: {
      alnasl: "18:05:48.5 -30:25:27 3.0 w", media: "18:20:59.6 -29:49:41 2.7 w",
      australis: "18:24:10.3 -34:23:05 1.9", borealis: "18:27:58.2 -25:25:18 2.8 w",
      phi: "18:45:39.4 -26:59:27 3.2", nunki: "18:55:15.9 -26:17:48 2.1",
      tau: "19:06:56.4 -27:40:14 3.3 w", ascella: "19:02:36.7 -29:52:49 2.6",
    },
    // The teapot: spout, lid, pot and handle.
    lines: [
      ["alnasl", "media", "australis", "alnasl"],
      ["media", "borealis", "phi", "media"],
      ["australis", "ascella", "phi", "nunki", "tau", "ascella"],
    ],
  }),
  figure({
    name: "Steinbukken", zh: "摩羯座", en: "Capricorn",
    stars: {
      algedi: "20:18:03.3 -12:32:41 3.6 w", dabih: "20:21:00.7 -14:46:53 3.1 w",
      psi: "20:46:05.7 -25:16:15 4.1", omega: "20:51:49.3 -26:55:09 4.1 w",
      zeta: "21:26:40.0 -22:24:41 3.7 w", deneb: "21:47:02.4 -16:07:38 2.9",
      nashira: "21:40:05.5 -16:39:44 3.7", theta: "21:05:56.8 -17:13:58 4.1",
    },
    lines: [["algedi", "dabih", "psi", "omega", "zeta", "deneb", "nashira", "theta", "dabih"]],
  }),
  figure({
    name: "Vannmannen", zh: "水瓶座", en: "Aquarius",
    stars: {
      albali: "20:47:40.6 -09:29:45 3.8", sadalsuud: "21:31:33.5 -05:34:16 2.9 w",
      sadalmelik: "22:05:47.0 -00:19:11 3.0 w", sadachbia: "22:21:39.4 -01:23:14 3.8",
      zeta: "22:28:49.9 -00:01:12 3.7", eta: "22:35:21.4 -00:07:03 4.0",
      pi: "22:25:16.6 +01:22:39 4.7", theta: "22:16:50.0 -07:46:60 4.2 w",
      lambda: "22:52:36.9 -07:34:47 3.7 w", skat: "22:54:39.0 -15:49:15 3.3",
    },
    lines: [
      ["albali", "sadalsuud", "sadalmelik", "sadachbia", "zeta", "eta"],
      ["zeta", "pi"],
      ["sadalmelik", "theta", "lambda", "skat"],
    ],
  }),
  figure({
    name: "Fiskene", zh: "双鱼座", en: "Pisces",
    stars: {
      gamma: "23:17:09.9 +03:16:56 3.7 w", theta: "23:27:58.1 +06:22:44 4.3 w",
      iota: "23:39:57.0 +05:37:35 4.1", lambda: "23:42:02.8 +01:46:49 4.5",
      kappa: "23:26:55.9 +01:15:20 4.9", omega: "23:59:18.7 +06:51:48 4.0",
      delta: "00:48:40.9 +07:35:06 4.4 w", epsilon: "01:02:56.6 +07:53:24 4.3 w",
      mu: "01:30:11.1 +06:08:38 4.8 w", nu: "01:41:25.9 +05:29:15 4.4 w",
      alrescha: "02:02:02.8 +02:45:50 3.8", omicron: "01:45:23.6 +09:09:28 4.3 w",
      eta: "01:31:29.0 +15:20:45 3.6 w", phi: "01:13:44.9 +24:35:01 4.7 w",
      upsilon: "01:19:27.8 +27:15:51 4.8", tau: "01:11:39.6 +30:05:23 4.5 w",
    },
    // The western fish's ring of stars, the cord to the knot at Alrescha,
    // and up to the northern fish.
    lines: [
      ["gamma", "theta", "iota", "lambda", "kappa", "gamma"],
      ["iota", "omega", "delta", "epsilon", "mu", "nu", "alrescha"],
      ["alrescha", "omicron", "eta", "phi", "upsilon", "tau"],
    ],
  }),
];

const DEG = Math.PI / 180;

/** "hh:mm:ss ±dd:mm:ss" as a unit vector in J2000 equatorial axes. */
function parse(at: At): Vec3 {
  const [ra, dec] = at.split(" ");
  const [h, m, s] = ra.split(":").map(Number);
  const [d, dm, ds] = dec.split(":").map(Number);
  const sign = dec.startsWith("-") ? -1 : 1;
  const a = (h + m / 60 + s / 3600) * 15 * DEG;
  const b = sign * (Math.abs(d) + dm / 60 + ds / 3600) * DEG;
  return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
}

const J2000: Record<string, Vec3>[] = FIGURES.map((f) =>
  Object.fromEntries(Object.entries(f.stars).map(([k, at]) => [k, parse(at)])),
);

/** How a star looks: its size and brightness from its magnitude, its tint,
 *  and its own place in the twinkle (0 to 1), fixed for each star so that
 *  no two keep the same rhythm. */
interface Look {
  mag: number;
  warm: boolean;
  seed: number;
}

const LOOKS: Record<string, Look>[] = FIGURES.map((f, i) =>
  Object.fromEntries(
    Object.entries(f.stars).map(([k, at], j) => {
      const [, , mag, tint] = at.split(" ");
      const hash = Math.sin((i + 1) * 12.9898 + (j + 1) * 78.233) * 43758.5453;
      return [k, { mag: Number(mag), warm: tint === "w", seed: hash - Math.floor(hash) }];
    }),
  ),
);

/** A star's twinkle at `t` seconds, 0 to 1: slow, and the product of two
 *  waves at rates of its own, so it only now and then peaks at full. */
function twinkle(t: number, seed: number): number {
  const a = Math.sin(t * (1.2 + seed * 1.6) + seed * 40);
  const b = Math.sin(t * (3.1 + seed * 2.3) + seed * 90);
  return 0.5 + 0.5 * a * (0.55 + 0.45 * b);
}

/** When the stars were last drawn. Drawn only about once a second (in a
 *  quiet window, EarthGlobe), they hold still rather than jump from one
 *  brightness to the next. */
let drawnAt = 0;

/** A star's glow, drawn once and stamped at every star: a white core in a
 *  tinted halo, cool white or, for the orange and red stars, warm. And the
 *  small cross the brightest flash as they peak. */
let sprites: { cool: HTMLCanvasElement; warm: HTMLCanvasElement; cross: HTMLCanvasElement } | null = null;

function glowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const px = 64;
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d")!;
  const glow = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  glow.addColorStop(0, "rgba(255, 255, 255, 1)");
  glow.addColorStop(0.12, "rgba(255, 255, 255, 0.92)");
  glow.addColorStop(0.25, `rgba(${r}, ${g}, ${b}, 0.5)`);
  glow.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.16)`);
  glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, px, px);
  return c;
}

function crossSprite(): HTMLCanvasElement {
  const px = 128;
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d")!;
  for (const across of [true, false]) {
    const ray = across
      ? ctx.createLinearGradient(0, 0, px, 0)
      : ctx.createLinearGradient(0, 0, 0, px);
    ray.addColorStop(0, "rgba(255, 255, 255, 0)");
    ray.addColorStop(0.2, "rgba(255, 255, 255, 0.1)");
    ray.addColorStop(0.42, "rgba(255, 255, 255, 0.5)");
    ray.addColorStop(0.5, "rgba(255, 255, 255, 1)");
    ray.addColorStop(0.58, "rgba(255, 255, 255, 0.5)");
    ray.addColorStop(0.8, "rgba(255, 255, 255, 0.1)");
    ray.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = ray;
    if (across) ctx.fillRect(0, px / 2 - 2, px, 4);
    else ctx.fillRect(px / 2 - 2, 0, 4, px);
  }
  return c;
}

/** The North Star (Nordstjernen), at the sky's north pole. Merak and Dubhe,
 *  the Plough's front stars, point to it: the old way to find north. */
const NORTH_STAR: Named = { name: "Nordstjernen", zh: "北极星", en: "North Star" };
const NORTH_STAR_J2000 = parse("02:31:49.1 +89:15:51");
const NORTH_STAR_LOOK: Look = { mag: 2.0, warm: false, seed: 0.37 };
/** The Plough in FIGURES: the way to the North Star starts at its Dubhe. */
const PLOUGH = FIGURES.findIndex((f) => f.en === "Big Dipper");

type Pt = { x: number; y: number };

/** The line along `path` short of `head` px at its start and `tail` at its
 *  end; null if it is not that long. */
function trimPath(path: Pt[], head: number, tail: number): Pt[] | null {
  const cut = (pts: Pt[], by: number): Pt[] | null => {
    let left = by;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len >= left) {
        const k = len > 0 ? left / len : 0;
        return [{ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, ...pts.slice(i)];
      }
      left -= len;
    }
    return null;
  };
  const front = cut(path, head);
  const both = front && cut([...front].reverse(), tail);
  return both && both.length >= 2 ? both.reverse() : null;
}

/** The stars in today's equatorial axes. Precession moves them about a
 *  degree in seventy years, so once a day is far more than enough. */
let today: Record<string, Vec3>[] = [];
let northStar: Vec3 = NORTH_STAR_J2000;
let todayAt = -Infinity;

function starsOfDate(now: number) {
  if (Math.abs(now - todayAt) < 86_400_000) return today;
  // precessToJ2000 turns today's axes into J2000's; its transpose (the
  // turn's inverse) brings the catalogue back the other way.
  const toJ2000 = precessToJ2000(new Date(now));
  const c0 = toJ2000([1, 0, 0]);
  const c1 = toJ2000([0, 1, 0]);
  const c2 = toJ2000([0, 0, 1]);
  today = J2000.map((stars) =>
    Object.fromEntries(
      Object.entries(stars).map(([k, u]) => [k, [dot3(c0, u), dot3(c1, u), dot3(c2, u)] as Vec3]),
    ),
  );
  const u = NORTH_STAR_J2000;
  northStar = [dot3(c0, u), dot3(c1, u), dot3(c2, u)];
  todayAt = now;
  return today;
}

/** A screen box: left, top, right, bottom in CSS px. */
export type Box = [number, number, number, number];

/** The glass panes, and the corner the webcam and the small globe take
 *  (corner-view.css): names under them would be blurred away. Read from
 *  the page every few seconds, as panes come and go only with modules. */
let panes: Box[] = [];
let panesAt = -Infinity;

function paneBoxes(now: number): Box[] {
  if (now - panesAt < 3000) return panes;
  panesAt = now;
  panes = [];
  for (const el of document.querySelectorAll(".glass-pane, .corner-view-slot")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) panes.push([r.left, r.top, r.right, r.bottom]);
  }
  return panes;
}

export interface ConstellationView {
  cx: number;
  cy: number;
  /** The Earth's radius: nothing behind its disc is drawn. 0 when the
   *  flight has taken the Earth out of the middle. */
  R: number;
  sc: number;
  w: number;
  h: number;
  /** The sky camera (EarthGlobe's skyEast, skyNorth and skyFwd). */
  east: Vec3;
  north: Vec3;
  fwd: Vec3;
  lens: SkyLens;
  /** Greenwich sidereal time, radians: from the sky's axes to the Earth's. */
  gmst: number;
  /** The Sun, the Moon and the planets in the same Earth-fixed axes: the
   *  names keep clear of theirs. */
  bodies: Vec3[];
  /** The bottom of the open sky, y in CSS px: the top of the photo strip,
   *  or the foot of the screen. */
  floor: number;
  /** More places the names keep off, such as the distance ruler. */
  avoid: Box[];
}

const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Every constellation that is in view: its lines, broken off just short of
 * each star so the star itself stays clear, and hidden where the Earth is
 * in front; and its name under the part of it in view, or over it, where
 * that is open sky clear of the panes, the Earth, the planets and the other
 * names. A figure more out of view or behind the Earth than in it keeps
 * its lines but is not named.
 */
export function drawConstellations(ctx: CanvasRenderingContext2D, v: ConstellationView) {
  const now = Date.now();
  const stars = starsOfDate(now);
  const cg = Math.cos(v.gmst);
  const sg = Math.sin(v.gmst);
  const back: Vec3 = [-v.fwd[0], -v.fwd[1], -v.fwd[2]];
  /** From today's sky axes to the Earth's, as drawSky turns the planets. */
  const fixed = (a: Vec3): Vec3 => [cg * a[0] + sg * a[1], -sg * a[0] + cg * a[1], a[2]];
  /** Where an Earth-fixed direction lands on the screen, or null. */
  const place = (d: Vec3) => {
    const lon = Math.atan2(dot3(d, v.east), dot3(d, back));
    const lat = Math.asin(Math.max(-1, Math.min(1, dot3(d, v.north))));
    const p = projectSky(lon, lat, v.lens);
    return p ? { x: v.cx + p.x, y: v.cy - p.y } : null;
  };
  const hidden = (x: number, y: number) =>
    v.R > 0 && (x - v.cx) ** 2 + (y - v.cy) ** 2 < v.R * v.R;
  const onScreen = (x: number, y: number) => x >= 0 && x <= v.w && y >= 0 && y <= v.h;
  // The ordinary lens keeps straight lines straight. Opened wider it bends
  // them, so each line is then followed in a few steps.
  const steps = v.lens.n > 1.02 || v.lens.panorama > 0 ? 6 : 1;
  // The break each line leaves at a star, less on a short line so that
  // a small figure, far off in the wider view, keeps its shape.
  const gap = 4.5 * v.sc;

  ctx.save();
  if (v.R > 0) {
    ctx.beginPath();
    ctx.rect(0, 0, v.w, v.h);
    ctx.arc(v.cx, v.cy, v.R, 0, Math.PI * 2);
    ctx.clip("evenodd");
  }
  ctx.beginPath();
  /** Each figure in view, with the stars of it that can be seen. */
  const shown: { f: Figure; seen: { x: number; y: number; look: Look }[] }[] = [];
  FIGURES.forEach((f, i) => {
    const today = stars[i];
    const seen: { x: number; y: number; look: Look }[] = [];
    for (const k of Object.keys(f.stars)) {
      const p = place(fixed(today[k]));
      if (p && onScreen(p.x, p.y) && !hidden(p.x, p.y)) seen.push({ ...p, look: LOOKS[i][k] });
    }
    if (seen.length === 0) return;
    shown.push({ f, seen });
    for (const line of f.lines) {
      for (let j = 1; j < line.length; j++) {
        const a = today[line[j - 1]];
        const b = today[line[j]];
        const path: { x: number; y: number }[] = [];
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const m: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          const k = 1 / Math.hypot(m[0], m[1], m[2]);
          const p = place(fixed([m[0] * k, m[1] * k, m[2] * k]));
          if (!p) break;
          path.push(p);
        }
        if (path.length !== steps + 1) continue;
        // Short of each star by the gap, at both ends.
        const trim = (from: { x: number; y: number }, to: { x: number; y: number }) => {
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy);
          const cut = Math.min(gap, len * 0.2);
          return len > 1.5 * v.sc ? { x: from.x + (dx / len) * cut, y: from.y + (dy / len) * cut } : null;
        };
        const start = trim(path[0], path[1]);
        const end = trim(path[steps], path[steps - 1]);
        if (!start || !end) continue;
        ctx.moveTo(start.x, start.y);
        for (let s = 1; s < steps; s++) ctx.lineTo(path[s].x, path[s].y);
        ctx.lineTo(end.x, end.y);
      }
    }
  });
  ctx.lineWidth = 0.75 * v.sc;
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(150, 180, 255, 0.36)";
  ctx.stroke();
  ctx.restore();

  // The way to the North Star: on from Dubhe along the sky, a step at a
  // time, as far as the star itself or until the line leaves the screen,
  // goes behind the Earth, or leaps where the lens stretches the sky's pole
  // across the top. Merak, the other front star, lies on the same line
  // behind Dubhe, so it need not be in view.
  let pointer: { line: Pt[]; star: Pt | null } | null = null;
  const dubhe = PLOUGH >= 0 ? stars[PLOUGH].dubhe : undefined;
  const from = dubhe && place(fixed(dubhe));
  if (dubhe && from && onScreen(from.x, from.y) && !hidden(from.x, from.y)) {
    const edge = 14 * v.sc;
    const path: Pt[] = [from];
    let star: Pt | null = null;
    const steps = 48;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const m: Vec3 = [
        dubhe[0] + (northStar[0] - dubhe[0]) * t,
        dubhe[1] + (northStar[1] - dubhe[1]) * t,
        dubhe[2] + (northStar[2] - dubhe[2]) * t,
      ];
      const k = 1 / Math.hypot(m[0], m[1], m[2]);
      const p = place(fixed([m[0] * k, m[1] * k, m[2] * k]));
      const last = path[path.length - 1];
      if (
        !p || p.x < edge || p.x > v.w - edge || p.y < edge || p.y > v.floor - edge ||
        hidden(p.x, p.y) || Math.hypot(p.x - last.x, p.y - last.y) > v.w * 0.2
      ) break;
      path.push(p);
      if (s === steps) star = p;
    }
    // Clear of Dubhe at its start, and of the North Star's glow at its end.
    const line = trimPath(path, 7 * v.sc, star ? 11 * v.sc : 0);
    const end = line?.[line.length - 1];
    if (line && end && Math.hypot(end.x - line[0].x, end.y - line[0].y) > 40 * v.sc) {
      pointer = { line, star };
      ctx.save();
      const gold = (a: number) => `rgba(255, 214, 130, ${a})`;
      const dash = 5 * v.sc;
      ctx.lineWidth = 1.3 * v.sc;
      ctx.lineCap = "round";
      ctx.strokeStyle = gold(0.6);
      ctx.setLineDash([dash, dash * 1.2]);
      // Drifting on toward the North Star, a dash and a gap a second, so
      // that drawn once a second in a quiet window it simply holds still,
      // as the planets' distance lines do (skyCanvas.ts).
      ctx.lineDashOffset = -((now / 1000) % 1) * dash * 2.2;
      ctx.beginPath();
      ctx.moveTo(line[0].x, line[0].y);
      for (const p of line.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      // The arrowhead, along the last stretch of the line.
      const back = line[Math.max(0, line.length - 4)];
      const len = Math.hypot(end.x - back.x, end.y - back.y) || 1;
      const ux = (end.x - back.x) / len;
      const uy = (end.y - back.y) / len;
      const head = 9 * v.sc;
      ctx.setLineDash([]);
      ctx.fillStyle = gold(0.85);
      ctx.beginPath();
      ctx.moveTo(end.x + ux * head * 0.3, end.y + uy * head * 0.3);
      ctx.lineTo(end.x - ux * head + uy * head * 0.45, end.y - uy * head - ux * head * 0.45);
      ctx.lineTo(end.x - ux * head - uy * head * 0.45, end.y - uy * head + ux * head * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // The stars themselves, in the breaks the lines leave: each a glow as big
  // and as bright as the star is, twinkling slowly in its own rhythm, the
  // brightest flashing a small cross as they peak.
  sprites ??= { cool: glowSprite(205, 222, 255), warm: glowSprite(255, 200, 150), cross: crossSprite() };
  const glows = sprites;
  const still = now - drawnAt > 400;
  drawnAt = now;
  const t = now / 1000;
  const alpha = ctx.globalAlpha;
  const drawStar = ({ x, y, look }: Pt & { look: Look }) => {
    const tw = still ? 0.5 : twinkle(t, look.seed);
    const bright = Math.min(1, Math.max(0.4, 1.1 - 0.16 * look.mag));
    const size = Math.min(34, Math.max(9, 34 - 5.5 * look.mag)) * v.sc * (0.85 + 0.3 * tw);
    ctx.globalAlpha = alpha * bright * (0.5 + 0.5 * tw);
    ctx.drawImage(look.warm ? glows.warm : glows.cool, x - size / 2, y - size / 2, size, size);
    const glint = look.mag < 3 ? (tw - 0.4) / 0.6 : 0;
    if (glint > 0.02) {
      const reach = (34 - 8 * look.mag) * v.sc * (0.45 + 0.55 * glint);
      ctx.globalAlpha = alpha * glint * Math.min(1, 1.25 - 0.25 * look.mag);
      ctx.drawImage(glows.cross, x - reach, y - reach, reach * 2, reach * 2);
    }
  };
  for (const { seen } of shown) for (const s of seen) drawStar(s);
  if (pointer?.star) drawStar({ ...pointer.star, look: NORTH_STAR_LOOK });
  ctx.globalAlpha = alpha;

  // The names, smaller and fainter than the planets' and a cooler white,
  // so the eye reads the planets first.
  const px = 13 * v.sc;
  const sp = subPx(px, v.sc);
  const blockH = nameBlockHeight(px, sp);
  const spacing = 0.18 * px;
  const font = `700 ${px}px Nunito, sans-serif`;
  const subFont = `600 ${sp}px Nunito, sans-serif`;
  const margin = 10 * v.sc;
  const taken: Box[] = [...paneBoxes(now), ...v.avoid];
  // On the flight out, the names it writes itself (the Moon, the Sun, the
  // Oort cloud …), as it wrote them a frame ago, with a little room round.
  if (now - flightNames.at < 1000) {
    const pad = 8 * v.sc;
    for (const b of flightNames.boxes) taken.push([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]);
  }
  for (const d of v.bodies) {
    const p = place(d);
    if (p) taken.push([p.x - 130 * v.sc, p.y - 75 * v.sc, p.x + 130 * v.sc, p.y + 75 * v.sc]);
  }
  /** Whether a box is open sky: on screen, above the floor, off the Earth
   *  and its glow, and clear of everything taken. */
  const open = (b: Box) => {
    if (b[0] < margin || b[2] > v.w - margin || b[1] < margin || b[3] > v.floor - margin) return false;
    if (v.R > 0) {
      const nx = Math.max(b[0], Math.min(v.cx, b[2]));
      const ny = Math.max(b[1], Math.min(v.cy, b[3]));
      if ((nx - v.cx) ** 2 + (ny - v.cy) ** 2 < (v.R + 24 * v.sc) ** 2) return false;
    }
    return !taken.some((t) => overlaps(t, b));
  };

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
  ctx.shadowBlur = 5 * v.sc;
  for (const { f, seen: pts } of shown) {
    if (pts.length < Object.keys(f.stars).length * 0.5) continue;
    const title = f.name.toLocaleUpperCase("nb");
    const sub = subLine(f);
    ctx.font = font;
    ctx.letterSpacing = `${spacing}px`;
    let width = ctx.measureText(title).width;
    ctx.font = subFont;
    ctx.letterSpacing = "0px";
    if (sub) width = Math.max(width, ctx.measureText(sub).width);
    const x0 = Math.min(...pts.map((p) => p.x));
    const x1 = Math.max(...pts.map((p) => p.x));
    const y0 = Math.min(...pts.map((p) => p.y));
    const y1 = Math.max(...pts.map((p) => p.y));
    const mid = (x0 + x1) / 2;
    const below = y1 + (f.lines.length ? 10 : 8) * v.sc;
    const above = y0 - (f.lines.length ? 10 : 8) * v.sc - blockH;
    // Under the figure or over it, in the middle; failing that slid toward
    // the middle of the screen, or away, out from behind a column, but
    // never past the figure's own ends.
    const toward = mid < v.cx ? 1 : -1;
    let x = mid;
    let top: number | undefined;
    for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const at = mid + toward * step * 45 * v.sc;
      if (at < x0 - 30 * v.sc || at > x1 + 30 * v.sc) continue;
      top = [below, above].find((t) => open([at - width / 2, t, at + width / 2, t + blockH]));
      if (top !== undefined) {
        x = at;
        break;
      }
    }
    if (top === undefined) continue;
    taken.push([x - width / 2 - 6 * v.sc, top - 4 * v.sc, x + width / 2 + 6 * v.sc, top + blockH + 4 * v.sc]);
    ctx.font = font;
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillStyle = "rgba(190, 208, 255, 0.7)";
    // Letter spacing is added after the last letter too: half of it back.
    ctx.fillText(title, x + spacing / 2, top + px / 2);
    if (sub) {
      ctx.font = subFont;
      ctx.letterSpacing = "0px";
      ctx.fillStyle = "rgba(190, 208, 255, 0.44)";
      ctx.fillText(sub, x, top + px + (sp * 1.25) / 2);
    }
  }

  // The North Star's name, in the arrow's gold: beside the star, or by the
  // arrowhead where the line leaves the screen (beside it, or just under it
  // when that is at the top edge); failing that, a little way back along
  // the line. Never across the line itself.
  if (pointer) {
    const title = NORTH_STAR.name.toLocaleUpperCase("nb");
    const sub = subLine(NORTH_STAR);
    ctx.font = font;
    ctx.letterSpacing = `${spacing}px`;
    let width = ctx.measureText(title).width;
    ctx.font = subFont;
    ctx.letterSpacing = "0px";
    if (sub) width = Math.max(width, ctx.measureText(sub).width);
    const off = 14 * v.sc;
    const { line, star } = pointer;
    const along = [star ?? line[line.length - 1]];
    for (let i = line.length - 4; i >= line.length / 2; i -= 3) along.push(line[i]);
    const pad = 4 * v.sc;
    const clearOfLine = (b: Box) =>
      !line.some((q) => q.x > b[0] - pad && q.x < b[2] + pad && q.y > b[1] - pad && q.y < b[3] + pad);
    let box: Box | undefined;
    for (const p of along) {
      box = ([
        [p.x + off, p.y - blockH / 2, p.x + off + width, p.y + blockH / 2],
        [p.x - off - width, p.y - blockH / 2, p.x - off, p.y + blockH / 2],
        [p.x + off, p.y + pad, p.x + off + width, p.y + pad + blockH],
        [p.x - off - width, p.y + pad, p.x - off, p.y + pad + blockH],
        [p.x - width / 2, p.y + off, p.x + width / 2, p.y + off + blockH],
        [p.x - width / 2, p.y - off - blockH, p.x + width / 2, p.y - off],
      ] as Box[]).find((b) => open(b) && clearOfLine(b));
      if (box) break;
    }
    if (box) {
      taken.push(box);
      const x = (box[0] + box[2]) / 2;
      ctx.font = font;
      ctx.letterSpacing = `${spacing}px`;
      ctx.fillStyle = "rgba(255, 222, 150, 0.85)";
      ctx.fillText(title, x + spacing / 2, box[1] + px / 2);
      if (sub) {
        ctx.font = subFont;
        ctx.letterSpacing = "0px";
        ctx.fillStyle = "rgba(255, 222, 150, 0.5)";
        ctx.fillText(sub, x, box[1] + px + (sp * 1.25) / 2);
      }
    }
  }
  ctx.restore();
}
