// The arrival note beside a flight on the globe: how long to go, and the
// local time it lands.
import type { TrackedFlight } from "../../lib/flights";
import type { EarthFlights } from "../../types";

// One clock per time zone, made as needed.
const etaClocks = new Map<string, Intl.DateTimeFormat>();
function etaClock(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? "";
  let fmt = etaClocks.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("nb-NO", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    });
    etaClocks.set(key, fmt);
  }
  return fmt;
}

/** The arrival, short: how long to go and the local time it lands —
 *  "2t 40m · 06:05", "35m · 14:10", or "lander" in the last minute. The
 *  clock is the destination's own when its airport names a time zone. */
export function etaText(f: TrackedFlight, now: Date, cfg: EarthFlights): string {
  const left = f.etaMs - now.getTime();
  const clock = etaClock(cfg.airports[f.to]?.timeZone).format(new Date(f.etaMs));
  if (left < 60_000) return "lander";
  // Whole minutes first, so 2h 59.6m reads 3t 00m and never 2t 60m.
  const mins = Math.round(left / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const span = h > 0 ? `${h}t ${String(m).padStart(2, "0")}m` : `${m}m`;
  return `${span} · ${clock}`;
}
