// Each module's own config block, as in config/modules/*.ts: the clock,
// the weather and the rain strip. The football panel's are in ./football.ts.

export interface ClockConfig {
  timeFormat?: 12 | 24;
  displaySeconds?: boolean;
  showPeriod?: boolean;
  showDate?: boolean;
  showTime?: boolean;
  showWeek?: boolean;
  dateFormat?: string;
  /** Moment locale override (e.g. "zh-cn"); undefined uses global language. */
  lang?: string;
  /** IANA timezone (e.g. "Asia/Shanghai"); undefined uses local time. */
  timezone?: string;
  /** Where the clock is, on a line of its own under the date, for a mirror
   *  showing two clocks. A space splits it like the dates: the part before
   *  small, the rest big — "挪威 卑尔根". */
  place?: string;
  /** Lay the clock out as one with a lunar date or a place is, without
   *  either: the weekday beside the time, the date on the line under it. */
  stacked?: boolean;
  /** Append the Chinese lunar calendar date below the Gregorian date. */
  showLunarDate?: boolean;
}

export type WeatherViewType = "current" | "forecast" | "hourly";

/** A single rotating view within a weather module (see WeatherConfig.views). */
export interface WeatherView {
  type: WeatherViewType;
  /** Header shown above this view while it is on screen. */
  header?: string;
  /** Forecast days for type "forecast"; overrides the module default. */
  maxNumberOfDays?: number;
  /** Upcoming hours for type "hourly"; overrides the module default. */
  maxNumberOfHours?: number;
}

export interface WeatherConfig {
  /** Single-view render mode. Ignored when `views` is set. */
  type?: WeatherViewType;
  lat: number;
  lon: number;
  locationName?: string;
  /** The weather now: a quiet line naming the place under the temperature
   *  ("Bergen"). Default none. */
  label?: string;
  /** The weather now: the big word hung under the temperature while the
   *  rain cloud on this side has rain or snow falling (雨 / 雪, or the
   *  panel's own language's word; lib/falling.ts). Default true. */
  fallingWord?: boolean;
  units?: "metric" | "imperial";
  /** Per-instance language override; undefined uses global language. */
  lang?: string;
  /** IANA timezone for grouping daily/hourly buckets; undefined = local. */
  timezone?: string;
  updateInterval?: number;
  /** Number of forecast days for type "forecast". */
  maxNumberOfDays?: number;
  /** Number of upcoming hours for type "hourly" (default 24). */
  maxNumberOfHours?: number;
  /** The hourly table: the core of the day, picked out as one band across
   *  its rows, as the first and last hour, both rows included — [8, 16] is
   *  the 08:00 row to the 16:00 row. In the panel's timezone. Default none. */
  coreHours?: [number, number];
  /** Views to cross-fade through in one slot; overrides `type`. */
  views?: WeatherView[];
  /** How long each view stays on screen (ms, default 12000). */
  rotateInterval?: number;
  /** Fade later forecast rows toward transparent (MM² default: true). */
  fade?: boolean;
  /** Fraction of the list before fading begins (MagicMirror² default: 0.25). */
  fadePoint?: number;
  /** Colour temperatures above this (°, in display units) orange. */
  warmTemp?: number;
  /** Colour temperatures above this (°) red — overrides the warm threshold. */
  hotTemp?: number;
  /** The weather now: mark a strong wind (weatherView/wind.ts). Default
   *  none. */
  windWarning?: WindWarningConfig;
}

/** A wind limit, in the numbers the panel shows (its wind unit): reached
 *  when the wind is at least `wind`, or the gusts at least `gust` where the
 *  forecast has gusts (the Nordic area only). */
export interface WindLimit {
  wind: number;
  gust?: number;
}

/** When the wind ring turns amber (`careful`) and red (`danger`), judged on
 *  the strongest wind from now through the next two hours. */
export interface WindWarningConfig {
  careful?: WindLimit;
  danger: WindLimit;
}

/** The 90-minute precipitation strip: MET's radar nowcast in the Nordics,
 *  Open-Meteo's 15-minute precipitation elsewhere (see fetchNowcast). */
export interface PrecipNowcastConfig {
  lat: number;
  lon: number;
  /** Language for the module's own few words ("nb" | "zh-cn"); default "nb". */
  lang?: string;
  /** Poll cadence, ms. Default 5 min — MET's nowcast updates that often. */
  updateInterval?: number;
  /** Minutes to plot. Default 90; the feed reaches a little beyond that. */
  windowMinutes?: number;
}

/** The Pi box: the Raspberry Pi's CPU temperature and usage, memory and
 *  uptime, read from /api/system (vite/systemStats.ts). */
export interface SystemInfoConfig {
  /** Panel heading. Default "Raspberry Pi". */
  title?: string;
  /** Stats poll interval in ms. Default 5000. */
  updateInterval?: number;
  /** Show the hostname + load-average footer row. Default true. */
  showHost?: boolean;
  /** CPU temperature (°C) at which the reading turns amber. Default 65. */
  warnTempC?: number;
  /** CPU temperature (°C) at which the reading turns red. Default 75. */
  hotTempC?: number;
}

/** One camera for LiveCam: its HLS playlist and the label at the foot. */
export interface LiveCamCamera {
  /** The camera's HLS playlist (.m3u8). */
  url: string;
  /** Its label; falls back to the module's `title`. */
  title?: string;
  /** Where it stands: with `lat` and `lon` the label shows the air
   *  temperature there right now (MET's nowcast). */
  lat?: number;
  lon?: number;
  /** Metres above sea level, so a mountain top gets its own (colder)
   *  temperature rather than the model's smoothed ground. */
  altitude?: number;
}

/** A live webcam over the whole screen, on a timer (LiveCam). */
export interface LiveCamConfig {
  /** Several cameras, taking turns: the next one each turn. Wins over
   *  `url`. */
  cameras?: LiveCamCamera[];
  /** A single camera's HLS playlist (.m3u8), if `cameras` is not given. */
  url?: string;
  /** The label at the foot, after a red "live" dot. None if unset. */
  title?: string;
  /** IANA zone of a clock after the title, e.g. "Europe/Oslo". None if unset. */
  timeZone?: string;
  /** How long it has the screen each turn, ms. Default 120000 (2 min). */
  showMs?: number;
  /** A turn at the start of every `everyMs` (counted from the clock, so
   *  15 min gives :00, :15, :30, :45). Omit to play non-stop. Ignored where
   *  the globe is on the mirror (SHOW "all"): it plays in the globe's gaps
   *  instead (EarthGlobeConfig's `hiddenMs`). */
  everyMs?: number;
  /** Start buffering this long before a turn, ms, so it is ready the moment
   *  it starts. Default 20000. */
  preloadMs?: number;
  /** Keep showing through the low-activity windows. Default false. */
  alwaysOn?: boolean;
}

/** One fire for Fireplace: a plain video file's address (an .mp4, 720p at
 *  most on the Pi 3), or a YouTube video by its id (the `v=` in its
 *  address), started at `start` seconds and going round to it. */
export type FireplaceSource = string | { youtube: string; start?: number };

/** A fire (peis) over the whole screen, without sound, round and round
 *  (Fireplace). */
export interface FireplaceConfig {
  /** Tried in order; the first that plays stays. One that has not started
   *  within 90 s, or fails later, hands over to the next. */
  sources: FireplaceSource[];
  /** A YouTube player's height in px before it is scaled up to the screen:
   *  YouTube sends a stream a step above that size. 360 gets 480p at 30 fps,
   *  right for the Pi 3; 480 gets 720p at 60 fps, too heavy for it.
   *  Default 360. */
  quality?: number;
  /** A YouTube player is scaled this much past the screen's edges, so
   *  YouTube's own edges stay off-screen. Default 1.04. */
  zoom?: number;
}

/** The sky over one side's town drawn over its column: rain, drizzle, snow
 *  or a sun burst (WeatherEffect). */
export interface WeatherEffectConfig {
  /** Location to read YR conditions for (matches the weather module's). */
  lat: number;
  lon: number;
  /** Which side of the screen the effect strip covers, full height. */
  side: "left" | "right";
  /** The rain cloud's look: "cartoon", the flat blue two-lobe cloud over
   *  the clock (default), or "soft", a cotton-like cloud that passes
   *  through the clock — behind the time, in front of the date. */
  cloud?: "cartoon" | "soft";
}

/** The pictures of an album in src/assets/photos over the whole screen, one
 *  at a time, each fading into the next (Photos). */
export interface PhotosConfig {
  /** The album: a folder in src/assets/photos, several with commas
   *  ("xMasTeam,summer"), or "*" for every picture there. Default "*". */
  album?: string;
  /** How long each stays once it has faded in, in ms. Default 20000. */
  holdMs?: number;
  /** How long one takes to fade into the next, in ms. Default 3000. */
  fadeMs?: number;
  /** A new random order every round, or by file name (false). Default true. */
  shuffle?: boolean;
  /** A turn over the fire at the start of every `everyMs`, counted from the
   *  clock (`offsetMs` later). Omit to show them non-stop. */
  everyMs?: number;
  /** How long a turn lasts, ms. Default 120000 (2 min). */
  showMs?: number;
  /** How far past the clock's `everyMs` a turn starts, ms: 7 min with
   *  15 min gives :07, :22, :37, :52, between the webcam's turns. Default 0. */
  offsetMs?: number;
}

/** A look of the Christmas greeting: "spiral", "God Jul" in gold script
 *  over a spiral of lights; "nordic", "G O D  J U L" in spaced capitals
 *  over a tree of thin lines among sparkling stars. */
export type ChristmasLook = "spiral" | "nordic";

/** The Christmas greeting: a tree and a greeting over it (Christmas). */
export interface ChristmasConfig {
  /** The greeting over the tree. Default "God Jul". */
  greeting?: string;
  /** Its look. Default "spiral". */
  look?: ChristmasLook;
  /** Its look while the webcam is up; it fades from one to the other.
   *  Default: `look`. */
  webcamLook?: ChristmasLook;
  /** How big: 1 is the corner size beside the football panel, 264 px wide
   *  on a 1080-high screen. It grows with the screen's height. Default 1. */
  scale?: number;
  /** Where its centre stands, in from the right edge, as a share of the
   *  screen's width (0.185: under a fifth). Omit to sit in the corner. */
  fromRight?: number;
}
