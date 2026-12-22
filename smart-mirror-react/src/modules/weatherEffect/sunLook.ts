/**
 * The sun burst's look through the day (WeatherEffect.tsx): its colour, its
 * strength, the length of its rays and where it stands on the column, all
 * from the sun's height (lib/sunHeight.ts). Low on the screen's edge at
 * sunrise, rosy; golden and at its strongest half way up; high in the
 * column's top corner at noon, a warm pale gold; then down the same way,
 * orange-red, to sunset. Set once a minute as CSS variables on the strip, which
 * styles/modules/weather-effect.css reads, so it costs the Pi a repaint of
 * the sun now and then and nothing more.
 */
import type { CSSProperties } from "react";
import type { SunHeight } from "../../lib/sunHeight";

type Rgb = [number, number, number];

interface SunStop {
  /** The sun's core, from its centre out (the four stops of .we-sun). */
  core: [Rgb, Rgb, Rgb, Rgb];
  /** The soft glow round it (the strip's ::before) and the rays. */
  glow: Rgb;
  ray: Rgb;
  /** Strength, as a share of --we-sun (styles/modules/weather-effect.css). */
  level: number;
  /** The rays' length, times their own: long and low at each end. */
  rays: number;
  /** Where the sun's centre is: % of the column's height from the top, and
   *  % of the strip's width in from the screen's edge. */
  top: number;
  edge: number;
  /** Where the glow's box starts, % from the top, so it centres on the sun. */
  glowTop: number;
}

// Each end of the day has its own colour: dawn rosy, dusk a deeper orange-red.
const LOW = { level: 0.7, rays: 1.35, top: 40, edge: 2, glowTop: 20 };
const DAWN: SunStop = {
  core: [[255, 246, 236], [255, 214, 176], [255, 166, 128], [240, 122, 112]],
  glow: [255, 150, 124],
  ray: [255, 192, 156],
  ...LOW,
};
const DUSK: SunStop = {
  core: [[255, 240, 214], [255, 192, 122], [255, 134, 64], [228, 84, 44]],
  glow: [255, 132, 72],
  ray: [255, 172, 104],
  ...LOW,
  level: 0.8,
};
// Half way up: the golden sun it always was.
const HALF: SunStop = {
  core: [[255, 252, 240], [255, 240, 196], [255, 214, 142], [255, 190, 110]],
  glow: [255, 190, 112],
  ray: [255, 220, 158],
  level: 0.85,
  rays: 1.1,
  top: 22,
  edge: 5,
  glowTop: 2,
};
// Noon: a warm, pale gold, a touch weaker than half way. It was white at
// first, which over the white clock read as glare.
const NOON: SunStop = {
  core: [[255, 248, 228], [255, 234, 188], [255, 214, 150], [255, 196, 122]],
  glow: [255, 208, 140],
  ray: [255, 226, 172],
  level: 0.8,
  rays: 0.75,
  top: 8,
  edge: 12,
  glowTop: -12,
};

/** `?sun=sunrise` (or morning, midday, afternoon, sunset): the sun stands
 *  there whatever the hour, to see the look by night. Pair it with
 *  `?weather=sunny`, as the sun is only drawn under a clear sky. */
const AT: Record<string, SunHeight> = {
  sunrise: { share: 0, rising: true },
  morning: { share: 0.5, rising: true },
  midday: { share: 1, rising: true },
  afternoon: { share: 0.5, rising: false },
  sunset: { share: 0, rising: false },
};
export const FORCED_SUN: SunHeight | null =
  AT[new URLSearchParams(window.location.search).get("sun") ?? ""] ?? null;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number) =>
  a.map((v, i) => Math.round(mix(v, b[i], t))).join(", ");

export interface SunLook {
  /** For the strip: the colours as "r, g, b" (the CSS wraps them in
   *  rgba(var(--sun-…), alpha)), the level and the place. */
  vars: CSSProperties;
  /** The strength alone, for the lens-flare layer, which is not in the
   *  strip and so does not inherit its variables. */
  level: number;
  /** The rays' length factor, applied to their inline heights. */
  rays: number;
}

export function sunLook({ share, rising }: SunHeight): SunLook {
  // From the end of the day to half way, or from half way to noon.
  const [a, b, t] =
    share < 0.5
      ? [rising ? DAWN : DUSK, HALF, share / 0.5]
      : [HALF, NOON, (share - 0.5) / 0.5];
  const level = +mix(a.level, b.level, t).toFixed(3);
  const vars: Record<string, string | number> = {
    "--sun-glow": mixRgb(a.glow, b.glow, t),
    "--sun-ray": mixRgb(a.ray, b.ray, t),
    "--sun-level": level,
    "--sun-top": `${mix(a.top, b.top, t).toFixed(1)}%`,
    "--sun-edge": `${mix(a.edge, b.edge, t).toFixed(1)}%`,
    "--sun-glow-top": `${mix(a.glowTop, b.glowTop, t).toFixed(1)}%`,
  };
  a.core.forEach((c, i) => (vars[`--sun-c${i}`] = mixRgb(c, b.core[i], t)));
  return { vars: vars as CSSProperties, level, rays: mix(a.rays, b.rays, t) };
}
