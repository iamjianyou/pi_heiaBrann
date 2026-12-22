// The mirror itself: its layout, the module list, and the schedules and
// settings in config/switches.ts.

// Region names mirror MagicMirror²'s layout regions.
export type Position =
  | "top_bar"
  | "top_left"
  | "top_center"
  | "top_right"
  | "upper_third"
  | "middle_center"
  | "lower_third"
  | "bottom_left"
  | "bottom_center"
  | "bottom_right"
  | "bottom_bar"
  | "fullscreen_above"
  | "fullscreen_below";

export type ModuleName =
  | "clock"
  | "weather"
  | "precipnowcast"
  | "worldcupmatches"
  | "systeminfo"
  | "livecam"
  | "fireplace"
  | "photos"
  | "christmas"
  | "weathereffect"
  | "earthglobe";

export interface ModuleDefinition {
  module: ModuleName;
  position: Position;
  /** Optional header rendered above the module. */
  header?: string;
  /** Kept in the config but not rendered. */
  disabled?: boolean;
  /** On a pane of liquid glass (components/GlassPane) or not. Omit for the
   *  mirror's own layout (lib/glassLayout.ts): the clock, weather, rain strip
   *  and typhoon map in the side columns, and the feet of the columns. */
  glass?: boolean;
  /** One-off appearance window, local wall-clock ISO with no zone
   *  ("2026-08-11T15:00"). `showFrom` is inclusive, `showUntil` exclusive;
   *  either may stand alone. Checked every 30 s. */
  showFrom?: string;
  showUntil?: string;
  /** One-off gap, the inverse of the pair above: hidden from `hideFrom`
   *  (inclusive) until `hideUntil` (exclusive), same local wall-clock format.
   *  Either may stand alone. Applied on top of showFrom/showUntil. */
  hideFrom?: string;
  hideUntil?: string;
  /** Recurring yearly window: shown from `from` (inclusive) until `until`
   *  (exclusive) every year, so a seasonal module — the Halloween mirror —
   *  stays in the config all year, switches itself off after its dates and
   *  comes back by itself the next. Applied on top of the pairs above. */
  showYearly?: YearlyWindow;
  /** Recurring weekly windows: shown only inside one of `showDaily`, and
   *  hidden inside any of `hideDaily`. Applied on top of the pairs above. */
  showDaily?: DayWindow[];
  hideDaily?: DayWindow[];
  /** Weekly windows in which the module stands down while the globe is on
   *  screen, so the globe has the middle to itself: faded out with the
   *  globe and back when it goes, but kept running underneath (App.tsx),
   *  so it has its data when it comes back. */
  hideWithGlobeDaily?: DayWindow[];
  /** Shown only while the webcam (LiveCam) covers the screen: faded in once
   *  it is up and out as it goes, but kept running in between, so it has
   *  its data when it comes back. Set by SHOW "fireplace+webcam"
   *  (config/index.ts) on the clock and the weather. */
  onlyWithWebcam?: boolean;
  config?: Record<string, unknown>;
}

/** A window on the calendar that comes round every year. */
export interface YearlyWindow {
  /** Inclusive start: "MM-DD", or "MM-DDTHH:mm" for a time of day (local
   *  time), e.g. "10-25". */
  from: string;
  /** Exclusive end, same format, e.g. "11-01" for through all of 31 Oct. A
   *  window may wrap the new year ("12-20" to "01-06"). */
  until: string;
}

/** A daily time window, given as 24h "HH:MM" strings. */
export interface TimeWindow {
  /** Inclusive start, e.g. "09:00". */
  start: string;
  /** Exclusive end, e.g. "15:30". */
  end: string;
}

/** A time window that only applies on certain weekdays. days: 0=Sun … 6=Sat. */
export interface DayWindow extends TimeWindow {
  days: number[];
}

/** A quiet window, optionally cancelled on specific calendar dates. */
export interface LowActivityWindow extends DayWindow {
  /** Local dates ("YYYY-MM-DD") on which this window doesn't apply. */
  skipDates?: string[];
  /** One-off window: applies ONLY on these local dates (still also needs a
   *  matching weekday in `days`). Omit for every week. */
  onlyDates?: string[];
}

/** Reduced polling during quiet hours; see lib/lowActivity.ts. */
export interface LowActivitySettings {
  /** Master switch — set false to always poll at normal cadence. */
  enabled: boolean;
  /** How many spaced-out updates to run during a low-activity period. */
  updatesPerPeriod: number;
  /** Quiet windows; each applies only on its own weekdays. */
  windows: LowActivityWindow[];
}

/** Overnight blackout: every module unmounted, so all timers stop. Pair with
 *  scripts/mirror-sleep.sh to power the display off too. */
export interface SleepSettings {
  /** Master switch. */
  enabled: boolean;
  /** When to sleep, per weekday. Each window is read on the day it ENDS. */
  windows: DayWindow[];
  /** Earlier sleep windows used only when no football game is scheduled. */
  noFootballWindows?: DayWindow[];
}

/** Global settings (module-specific config lives on each module). */
export interface AppSettings {
  lowActivity: LowActivitySettings;
  /** Optional overnight blackout/sleep window. */
  sleep?: SleepSettings;
}

export interface AppConfig {
  /** Global locale used unless a module overrides it with its own `lang`. */
  language: string;
  locale: string;
  timeFormat: 12 | 24;
  units: "metric" | "imperial";
  logLevel: string[];
  settings: AppSettings;
  modules: ModuleDefinition[];
}
