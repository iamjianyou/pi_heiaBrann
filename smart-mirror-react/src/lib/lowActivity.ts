import config from "../config";
import type {
  LowActivitySettings,
  LowActivityWindow,
  TimeWindow,
} from "../types";
import type {
  WorldCupMatches as MatchesData,
  WorldCupActivity,
} from "./worldcup";
import { involvesClub } from "./teamNames";
import { inDayWindow, localDate, minuteOfDay, toMinutes } from "./timeOfDay";

/**
 * Low-activity mode: reduce polling and pause animations to save Pi power.
 * The schedule is the window list in config.settings.lowActivity. Football is
 * the exception — a match on keeps the match feeds at normal cadence — and
 * `clubs` lets the caller say which sides are worth staying awake for.
 */

const settings = (): LowActivitySettings => config.settings.lowActivity;

/** The quiet window containing `now`, or null. */
function activeWindow(now: Date): LowActivityWindow | null {
  if (!settings().enabled) return null;
  const today = localDate(now);
  return (
    settings().windows.find(
      (w) =>
        !w.skipDates?.includes(today) &&
        (!w.onlyDates || w.onlyDates.includes(today)) &&
        inDayWindow(now, w),
    ) ?? null
  );
}

/** Absolute bounds of a window on the day `now` falls in. */
function windowBounds(now: Date, w: TimeWindow): { start: number; end: number } {
  const [sh, sm] = w.start.split(":").map(Number);
  const [eh, em] = w.end.split(":").map(Number);
  const start = new Date(now);
  start.setHours(sh, sm || 0, 0, 0);
  const end = new Date(now);
  end.setHours(eh, em || 0, 0, 0);
  if (end <= start) end.setDate(end.getDate() + 1); // window runs past midnight
  return { start: start.getTime(), end: end.getTime() };
}

/**
 * True if football is on during the quiet window containing `now`: live now, or
 * kicking off before the window ends. `clubs` narrows it to the followed sides;
 * omit it where every match in the feed already qualifies.
 */
export function hasMatchInWindow(
  now: Date,
  data: MatchesData | null,
  clubs?: string[],
): boolean {
  if (!data) return false;
  const counts = (m: { homeTeam: string; awayTeam: string }) =>
    !clubs || clubs.length === 0 || clubs.some((c) => involvesClub(m, c));
  if (data.live.some(counts)) return true;
  const w = activeWindow(now);
  if (!w) return false;
  const { start, end } = windowBounds(now, w);
  return data.upcoming.some((m) => {
    if (!m.kickoff || !counts(m)) return false;
    const k = new Date(m.kickoff).getTime();
    return k >= start && k < end;
  });
}

/** True when the match feeds should throttle: quiet window, no football on. */
export function isLowActivityActive(
  now: Date,
  data: MatchesData | null,
  clubs?: string[],
): boolean {
  if (!activeWindow(now)) return false;
  return !hasMatchInWindow(now, data, clubs);
}

/** Time-only check, ignoring matches: used for the cosmetic animations. */
export function isLowActivityWindow(now: Date): boolean {
  return activeWindow(now) !== null;
}

/** When the quiet window containing `now` closes (epoch ms); null outside one. */
export function lowActivityEnd(now: Date): number | null {
  const w = activeWindow(now);
  if (!w) return null;
  const [h, m] = w.end.split(":").map(Number);
  const end = new Date(now);
  end.setHours(h, m || 0, 0, 0);
  if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
  return end.getTime();
}

// Minutes before the period ends that the last update lands, so data is
// fresh when normal cadence resumes.
const END_BUFFER_MIN = 5;

/**
 * Delay to the next wake-up in a low-activity period: `updatesPerPeriod`
 * wake-ups spread across it, the last just before the end. Once they are
 * done, sleeps until just past the period's end.
 */
export function calculateLowActivityInterval(now: Date): number {
  const w = activeWindow(now);
  if (!w) return 60 * 1000; // not in a low-activity period
  let periodStart = toMinutes(w.start);
  let periodEnd = toMinutes(w.end);

  // Normalise windows that wrap past midnight onto a single ascending timeline.
  if (periodEnd <= periodStart) periodEnd += 24 * 60;
  let mins = minuteOfDay(now);
  if (mins < periodStart) mins += 24 * 60;

  const count = Math.max(1, settings().updatesPerPeriod);
  const span = periodEnd - periodStart;
  for (let i = 1; i <= count; i++) {
    const wakeAt =
      i === count ? periodEnd - END_BUFFER_MIN : periodStart + (span * i) / count;
    if (mins < wakeAt) return Math.ceil((wakeAt - mins) * 60 * 1000);
  }
  // Past the last wake point: sleep until just after the period ends.
  return Math.max(1, periodEnd + 1 - mins) * 60 * 1000;
}

/**
 * Low-activity poll delay that still wakes in time for the next kickoff: never
 * sleeps past `leadMs` before it, and polls at `liveInterval` once inside.
 */
export function lowActivityPollDelay(
  now: Date,
  activity: WorldCupActivity,
  liveInterval: number,
  leadMs = 0,
): number {
  const base = calculateLowActivityInterval(now);
  if (activity.nextKickoff == null) return base;
  const untilKick = activity.nextKickoff - now.getTime();
  if (untilKick <= leadMs) return liveInterval; // kickoff imminent — poll fast
  return Math.min(base, untilKick - leadMs);
}
