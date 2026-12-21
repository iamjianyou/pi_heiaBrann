/**
 * When a module in the config is on the mirror: the one-off dates, the
 * yearly window and the weekly hours in its definition (ModuleDefinition).
 * App asks every 30 s. Pure but for "?show=", read once at start.
 */
import type { ModuleDefinition, YearlyWindow } from "../types";
import { inDayWindow } from "./timeOfDay";

/** "?show=halloweenmirror" (repeatable): modules brought up now whatever
 *  their dates say, to try one out ahead of its day. It keeps the mirror
 *  awake too, so it can be tried at any hour. */
export const FORCE_SHOW: readonly string[] = new URLSearchParams(
  window.location.search,
).getAll("show");

/** True if `now` is inside a window that comes round every year: `from`
 *  (inclusive) to `until` (exclusive), "MM-DD" or "MM-DDTHH:mm" local time,
 *  taken in `now`'s year. A window whose `until` comes before its `from`
 *  wraps the new year (say 12-20 to 01-06). */
function inYearlyWindow(now: Date, w: YearlyWindow): boolean {
  const year = now.getFullYear();
  const at = (md: string) => new Date(`${year}-${md.includes("T") ? md : `${md}T00:00`}`);
  const from = at(w.from);
  const until = at(w.until);
  if (from <= until) return now >= from && now < until;
  return now >= from || now < until;
}

/** True while the module stands down for the globe: the globe is up and
 *  `now` is in one of its `hideWithGlobeDaily` windows. Not with "?show=",
 *  which brings the module up whatever. */
export function hiddenWithGlobe(
  m: ModuleDefinition,
  now: Date,
  globeUp: boolean,
): boolean {
  if (!globeUp || FORCE_SHOW.includes(m.module)) return false;
  return m.hideWithGlobeDaily?.some((w) => inDayWindow(now, w)) ?? false;
}

/** True while the module waits for the webcam (`onlyWithWebcam`): the
 *  webcam is not covering the screen. Not with "?show=". */
export function hiddenWithoutWebcam(
  m: ModuleDefinition,
  webcamUp: boolean,
): boolean {
  if (!m.onlyWithWebcam || FORCE_SHOW.includes(m.module)) return false;
  return !webcamUp;
}

/** Whether the module ever stands down for the globe or the webcam: it
 *  then fades out and back (globeClass in components/Module.tsx) rather
 *  than coming and going at once. */
export function canStandDown(m: ModuleDefinition): boolean {
  return Boolean(m.hideWithGlobeDaily?.length) || Boolean(m.onlyWithWebcam);
}

/** The one-off dates: the showFrom/showUntil window (local time,
 *  `showUntil` exclusive), minus the hideFrom/hideUntil gap (same format,
 *  `hideUntil` exclusive). A module's, and also a globe place's or focus's
 *  (types/earthGlobe.ts), so a one-day pin takes itself down the same way. */
export function inOneOffDates(
  d: Pick<ModuleDefinition, "showFrom" | "showUntil" | "hideFrom" | "hideUntil">,
  now: Date,
): boolean {
  if (d.showFrom && now < new Date(d.showFrom)) return false;
  if (d.showUntil && now >= new Date(d.showUntil)) return false;
  if (d.hideFrom || d.hideUntil) {
    const gapOpen = !d.hideFrom || now >= new Date(d.hideFrom);
    const gapNotClosed = !d.hideUntil || now < new Date(d.hideUntil);
    if (gapOpen && gapNotClosed) return false;
  }
  return true;
}

/** The one-off dates (inOneOffDates), then the yearly showYearly window
 *  and the weekly showDaily/hideDaily windows. `disabled` is not looked at
 *  here: a disabled module is never on. */
export function isDue(m: ModuleDefinition, now: Date): boolean {
  if (FORCE_SHOW.includes(m.module)) return true;
  if (!inOneOffDates(m, now)) return false;
  if (m.showYearly && !inYearlyWindow(now, m.showYearly)) return false;
  if (m.showDaily && !m.showDaily.some((w) => inDayWindow(now, w))) return false;
  if (m.hideDaily?.some((w) => inDayWindow(now, w))) return false;
  return true;
}
