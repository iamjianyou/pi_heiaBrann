import type { DayWindow, TimeWindow } from "../types";

/**
 * Times of day as the config writes them — "HH:MM", 24-hour, the mirror's
 * own local time — and the window checks every schedule is built from: the
 * night sleep, the quiet hours, the globe's photo windows, the slideshow's
 * night pace. Pure: no config, no clock of its own.
 */

/** "21:00" → minutes since midnight ("7:5" and "07:05" alike: 425). */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** `now` as minutes since midnight, whole minutes. */
export function minuteOfDay(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** `now` as minutes since midnight with the seconds in ("07:05:30" → 425.5),
 *  for schedules counted to the second. */
export function minuteOfDayExact(now: Date): number {
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

/** True if `now` falls inside a daily window: `start` inclusive, `end`
 *  exclusive, a window that ends before it starts wrapping past midnight.
 *  One with `start` equal to `end` is empty. */
export function inWindow(now: Date, w: TimeWindow): boolean {
  const mins = minuteOfDay(now);
  const start = toMinutes(w.start);
  const end = toMinutes(w.end);
  if (start <= end) return mins >= start && mins < end;
  return mins >= start || mins < end; // wraps past midnight
}

/** True when `now` falls on one of a window's weekdays and inside its hours.
 *  The weekday is `now`'s own, either side of midnight (see DayWindow). */
export function inDayWindow(now: Date, w: DayWindow): boolean {
  return w.days.includes(now.getDay()) && inWindow(now, w);
}

/** `now`'s local calendar date as "YYYY-MM-DD" (the `skipDates` format). */
export function localDate(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
