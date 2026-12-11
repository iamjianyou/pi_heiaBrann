// Rain in the hourly table: what counts as an hour of rain, how much of it
// there is, and the colour that says so.
import type { WeatherData } from "../../lib/weather";

/** An hour counts as rain from this probability (%)... */
const RAIN_PROBABILITY = 40;
/** ...or this much expected over the hour (mm), whichever comes first. */
const RAIN_MM = 0.3;
/** Amounts below this are left out: a trace that wets nothing. */
const MM_SHOWN = 0.1;
/** From this much in an hour (mm), the umbrella is at full strength: a
 *  downpour. Below it, a rain hour's umbrella is a shade quieter. */
export const HEAVY_MM = 2;
/** The floor an hour of rain fades to, however far down the table. */
export const RAIN_MIN_OPACITY = 0.75;

export type Hour = WeatherData["hourly"][number];

export const isRainHour = (h: Hour) =>
  (h.precipitation ?? 0) >= RAIN_PROBABILITY || h.amount >= RAIN_MM;

/** Snow and sleet (YR's snow and sleet symbols all come through as 71): an
 *  hour of it is marked with a snowflake rather than an umbrella, and the
 *  line under the header says it snows. */
export const isSnowCode = (code: number) =>
  (code >= 71 && code <= 77) || code === 85 || code === 86;

/** How much rain there is to an hour, 0..1: nothing below a one-in-four
 *  chance, rising with the probability, and lifted by a real amount. With
 *  no probability to go on (outside the Nordic area) the amount alone sets
 *  it. It tints the hour's weather icon — see rainTone. */
export function rainBand(h: Hour): number {
  const wet = Math.min(1, h.amount / 3);
  if (h.precipitation == null) {
    return h.amount < MM_SHOWN ? 0 : Math.min(1, 0.3 + wet * 0.7);
  }
  const chance = Math.max(0, (h.precipitation - 25) / 75);
  if (chance === 0 && h.amount < MM_SHOWN) return 0;
  return Math.min(1, 0.25 + chance * 0.6 + wet * 0.3);
}

/** The icon's colour for an hour of rain: from the table's white toward the
 *  rain blue of the nowcast chart, as far as `band` says — a hint of blue for
 *  a small chance, full blue for a downpour. No fills, no boxes: the rain is
 *  told by the icons and the figures alone. */
export function rainTone(band: number): string {
  const t = Math.min(1, Math.max(0, band));
  const from = [255, 255, 255];
  const to = [110, 180, 255];
  const [r, g, b] = from.map((c, i) => Math.round(c + (to[i] - c) * t));
  return `rgb(${r}, ${g}, ${b})`;
}
