// What the weather views share: the translate function's shape, compass
// names and the warm/hot colouring of a temperature.
import type { WeatherConfig } from "../../types";

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

// Compass points in bearing order; index by rounding to an eighth-circle.
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Translated name of the 8-point sector a bearing falls in. */
export function compassName(degrees: number, t: Translate): string {
  const i = Math.round(((degrees % 360) + 360) / 45) % 8;
  return t(`DIR_${COMPASS[i]}`);
}

/** Class for a temperature value when warm/hot thresholds are configured. */
export function tempClass(value: number | null | undefined, config: WeatherConfig): string {
  if (value == null) return "";
  if (config.hotTemp != null && value > config.hotTemp) return "temp-hot";
  if (config.warmTemp != null && value > config.warmTemp) return "temp-warm";
  return "";
}

/**
 * Class for the feels-like figure in the weather now: warm and hot as above,
 * and blue once it feels like frost, a deeper blue past −5°, so the colour
 * alone says "minus" to a child who only glances at it.
 */
export function feelsClass(value: number, config: WeatherConfig): string {
  const warm = tempClass(value, config);
  if (warm) return warm;
  if (value < -5) return "temp-bitter";
  if (value < 0) return "temp-frost";
  return "";
}
