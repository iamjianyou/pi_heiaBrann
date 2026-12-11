// The strong-wind warning on the weather now (Current.tsx): how the wind
// stands against the panel's limits (`windWarning` in its config).
import type { CurrentWeather } from "../../lib/weather";
import type { WindLimit, WindWarningConfig } from "../../types";

export type WindLevel = "none" | "careful" | "danger";

interface Wind {
  speed: number;
  gust: number | null;
}

export interface WindNow extends Wind {
  /** `speed` and `gust` are the wind now: the figure in the ring, and the
   *  gust note on the wind line. The peak is the strongest of each through
   *  the next two hours (lib/weather.ts), which is what the level is judged
   *  on. */
  peak: Wind;
}

/** `?wind=11,22` (the wind, then the gusts; `?wind=7` for the wind alone):
 *  the panel reads that wind whatever it really is, to see the warning on a
 *  calm day. */
const FORCED: Wind | null = (() => {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("wind")) return null;
  const [speed, gust] = (params.get("wind") ?? "").split(",").map(Number);
  return Number.isFinite(speed)
    ? { speed, gust: Number.isFinite(gust) ? gust : null }
    : null;
})();

export function windNow(current: CurrentWeather): WindNow {
  return {
    speed: FORCED?.speed ?? current.windSpeed,
    gust: FORCED ? FORCED.gust : current.windGust,
    peak: FORCED ?? current.windPeak,
  };
}

const reached = (limit: WindLimit | undefined, wind: Wind) =>
  !!limit &&
  (wind.speed >= limit.wind ||
    (limit.gust != null && wind.gust != null && wind.gust >= limit.gust));

export function windLevel(wind: WindNow, config?: WindWarningConfig): WindLevel {
  if (!config) return "none";
  if (reached(config.danger, wind.peak)) return "danger";
  return reached(config.careful, wind.peak) ? "careful" : "none";
}
