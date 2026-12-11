/**
 * The globe's timetable: when it is up and when it steps aside.
 *
 * The globe (EarthGlobe) lives by this; the webcam takes the first part of
 * each gap it leaves and the photos the rest. Kept apart from the globe so
 * that anything else can ask the same question about any moment — the
 * "På skjermen" list (ScreenProgram) reads it forward to say what is coming.
 */
import { inWindow } from "./timeOfDay";
import type { TimeWindow } from "../types";

/** What a timetable is made of (see EarthGlobeConfig for each). */
export interface EarthTimetable {
  /** Windows in which the globe stays up the whole time. */
  steady: TimeWindow[];
  /** One visit plus one gap, ms. */
  cycleMs: number;
  /** A visit, ms. */
  visibleMs: number;
  /** A gap, ms. 0: the globe never steps aside. */
  hiddenMs: number;
}

/**
 * Time the globe has actually been on screen by `nowMs` — whole visits behind
 * us, plus however far into the current one we are.
 *
 * The turn is driven by THIS rather than by the wall clock, so the world only
 * moves while someone can see it and each visit opens exactly where the last
 * one closed. Reading the clock directly looks equivalent but is not: it works
 * only while the cycle and the spin are incommensurable, and the obvious
 * settings are not — 60s on, 5 min off and a 120s turn puts the cycle at three
 * whole turns, landing every visit on the same meridian and hiding half the
 * world forever. This has no such trap.
 */
export function shownMs(nowMs: number, cycleMs: number, visibleMs: number): number {
  const cycles = Math.floor(nowMs / cycleMs);
  const intoCycle = nowMs % cycleMs;
  return cycles * visibleMs + Math.min(intoCycle, visibleMs);
}

/** The latest local `hh:mm` at or before `nowMs`, as epoch ms. */
function lastAt(nowMs: number, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(nowMs);
  d.setHours(h, m || 0, 0, 0);
  if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

/** The next local `hh:mm` after `nowMs`, as epoch ms. */
function nextAt(nowMs: number, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(nowMs);
  d.setHours(h, m || 0, 0, 0);
  if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/**
 * Whether the globe is up at `nowMs`, and where its turn has got to.
 *
 * Inside a steady window it stays up the whole time and turns with the wall
 * clock. Outside, it visits and steps aside in the cycle. With no steady
 * windows the cycle runs off the epoch, as it always did; with them it starts
 * again at each window's end, photos first — so the switch at, say, 06:55 is
 * always a full gap of photos, never a few seconds of them before a visit
 * the clock happened to have due, and the morning keeps the same timetable
 * every day.
 */
export function visitAt(
  nowMs: number,
  steady: TimeWindow[],
  cycleMs: number,
  visibleMs: number,
  hiddenMs: number,
): { on: boolean; spinMs: number; untilSwitch: number; sinceSwitch: number } {
  // A window opening ends whatever the cycle was doing, so it bounds every
  // wait below.
  const untilOpen = Math.min(
    Infinity,
    ...steady.map((w) => nextAt(nowMs, w.start) - nowMs),
  );
  const open = steady.find((w) => inWindow(new Date(nowMs), w));
  if (open) {
    return {
      on: true,
      spinMs: nowMs,
      untilSwitch: nextAt(nowMs, open.end) - nowMs,
      sinceSwitch: nowMs - lastAt(nowMs, open.start),
    };
  }
  const anchor = steady.length
    ? Math.max(...steady.map((w) => lastAt(nowMs, w.end)))
    : 0;
  // From a window's end: the gap first, then the visits. One cycle is added
  // so the count never goes negative.
  const x = steady.length ? nowMs - anchor - hiddenMs + cycleMs : nowMs;
  const phase = x % cycleMs;
  const on = phase < visibleMs;
  return {
    on,
    spinMs: shownMs(x, cycleMs, visibleMs),
    untilSwitch: Math.min(
      untilOpen,
      on ? visibleMs - phase : cycleMs - phase,
    ),
    sinceSwitch: on ? phase : phase - visibleMs,
  };
}
