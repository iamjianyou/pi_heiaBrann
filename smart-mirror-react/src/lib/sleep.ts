import config from "../config";
import { inDayWindow } from "./timeOfDay";

/**
 * True if the mirror is asleep at `now`: inside one of the sleep windows in
 * config.settings.sleep (switches.ts) — or, on a night with no football to
 * follow (`footballGame` false; null = not known yet), inside one of the
 * earlier `noFootballWindows`.
 *
 * App goes dark by this; the "På skjermen" list asks it about the minutes
 * ahead, so it does not promise what the night will not show.
 */
export function isSleeping(now: Date, footballGame: boolean | null): boolean {
  const s = config.settings.sleep;
  if (!s?.enabled) return false;
  if (
    footballGame === false &&
    s.noFootballWindows?.some((w) => inDayWindow(now, w))
  ) {
    return true;
  }
  return s.windows.some((w) => inDayWindow(now, w));
}
