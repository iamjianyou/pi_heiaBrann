// Weather via YR / MET Norway (api.met.no) — free, but requires a descriptive
// User-Agent, added server-side by the /api-met proxy (browsers can't set it).

/** The wind in one coming hour, in the wind unit. */
export interface WindHour {
  time: string; // ISO datetime, the start of the hour
  speed: number;
  /** Null where the forecast gives no gusts (see `windGust`). */
  gust: number | null;
}

export interface CurrentWeather {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  /**
   * Where the wind blows FROM, degrees clockwise from north (0 = northerly) —
   * the feed's meteorological convention, so arrows must point the other way.
   */
  windDirection: number | null;
  /** The gusts now, in the wind unit, where the forecast gives them — MET
   *  Norway only does for the Nordic area, so for Wenzhou it is null. */
  windGust: number | null;
  /** The strongest wind and gusts from now through the next
   *  WIND_AHEAD_HOURS hours, in the wind unit: what someone setting out now
   *  will meet on the way (the wind warning, weatherView/wind.ts). */
  windPeak: { speed: number; gust: number | null };
  /** The wind hour by hour from now, WIND_HOURS on: for the warning ahead
   *  of a wind that is still to come (weatherView/wind.ts). */
  windHours: WindHour[];
  weatherCode: number;
  isDay: boolean;
  sunrise: string;
  sunset: string;
  /** Current precipitation in mm (rain + showers + snow water-equivalent). */
  precipitation: number;
}

export interface ForecastDay {
  date: string; // ISO date (YYYY-MM-DD)
  weatherCode: number;
  tempMax: number;
  tempMin: number;
}

export interface HourlyHour {
  time: string; // ISO datetime (YYYY-MM-DDTHH:mm)
  temperature: number;
  weatherCode: number;
  isDay: boolean;
  /** Probability of precipitation, 0–100. Null where the forecast does not
   *  give one — MET Norway only does for the Nordic area, so for Wenzhou it
   *  is null, and the amount is all there is. */
  precipitation: number | null;
  /** Expected precipitation over the hour, mm. */
  amount: number;
}

export interface WeatherData {
  current: CurrentWeather;
  forecast: ForecastDay[];
  hourly: HourlyHour[];
  tempUnit: string; // "°C" | "°F"
  windUnit: string; // "m/s" | "mph"
}

interface FetchParams {
  lat: number;
  lon: number;
  units: "metric" | "imperial";
  forecastDays: number;
  /** Number of upcoming hours to include in `hourly`. */
  forecastHours: number;
  /** IANA timezone for grouping local days/hours; default = browser local. */
  timezone?: string;
}

/** How far ahead `windPeak` looks: a ride out and the ride home. */
const WIND_AHEAD_HOURS = 2;
/** How many hours `windHours` carries: a day, more than any warning looks. */
const WIND_HOURS = 24;

// Australian apparent-temperature ("feels like") — YR's compact/complete feed
// has no feels-like field, so derive it from temp, humidity and wind.
function apparentTemp(tC: number, rh: number, wsMs: number): number {
  const e = (rh / 100) * 6.105 * Math.exp((17.27 * tC) / (237.7 + tC));
  return tC + 0.33 * e - 0.7 * wsMs - 4.0;
}

/** Local YYYY-MM-DD and hour-of-day for a UTC ISO time, in the given timezone. */
function localParts(iso: string, timeZone?: string): { date: string; hour: number } {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-CA", { timeZone }); // YYYY-MM-DD
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(d)
  );
  return { date, hour: Number.isNaN(hour) ? 0 : hour };
}

export async function fetchWeather({
  lat,
  lon,
  units,
  forecastDays,
  forecastHours,
  timezone
}: FetchParams): Promise<WeatherData> {
  const metric = units === "metric";
  const cToUnit = (c: number) => (metric ? c : (c * 9) / 5 + 32);
  const wToUnit = (ms: number) => (metric ? ms : ms * 2.236936);

  const fc = await fetch(
    `/api-met/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`
  );
  if (!fc.ok) throw new Error(`MET Norway HTTP ${fc.status}`);
  const json = await fc.json();
  const series: WeatherTimeseries[] = json?.properties?.timeseries ?? [];
  if (series.length === 0) throw new Error("MET Norway: empty forecast");

  // ---- sunrise / sunset (best-effort second call) ----
  let sunrise = "";
  let sunset = "";
  try {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
    const sr = await fetch(
      `/api-met/weatherapi/sunrise/3.0/sun?lat=${lat}&lon=${lon}&date=${today}`
    );
    if (sr.ok) {
      const sj = await sr.json();
      sunrise = sj?.properties?.sunrise?.time ?? "";
      sunset = sj?.properties?.sunset?.time ?? "";
    }
  } catch {
    /* leave blank — the UI hides the sun line when unavailable */
  }

  // ---- current ----
  const t0 = series[0];
  const inst = t0.data.instant.details;
  const sym0 = t0.data.next_1_hours?.summary?.symbol_code ?? "";
  const now = Date.now();
  // The wind at its strongest from now to WIND_AHEAD_HOURS on.
  const aheadUntil = new Date(t0.time).getTime() + WIND_AHEAD_HOURS * 3_600_000;
  let peakSpeed = inst.wind_speed;
  let peakGust = inst.wind_speed_of_gust ?? null;
  for (const ts of series) {
    if (new Date(ts.time).getTime() > aheadUntil) break;
    const d = ts.data.instant.details;
    peakSpeed = Math.max(peakSpeed, d.wind_speed);
    if (typeof d.wind_speed_of_gust === "number") {
      peakGust = Math.max(peakGust ?? 0, d.wind_speed_of_gust);
    }
  }
  // And hour by hour through the day to come.
  const hoursUntil = new Date(t0.time).getTime() + WIND_HOURS * 3_600_000;
  const windHours: WindHour[] = [];
  for (const ts of series) {
    if (new Date(ts.time).getTime() > hoursUntil) break;
    const d = ts.data.instant.details;
    windHours.push({
      time: ts.time,
      speed: Math.round(wToUnit(d.wind_speed)),
      gust:
        typeof d.wind_speed_of_gust === "number"
          ? Math.round(wToUnit(d.wind_speed_of_gust))
          : null,
    });
  }
  const isDayNow =
    sunrise && sunset
      ? now >= new Date(sunrise).getTime() && now < new Date(sunset).getTime()
      : !sym0.endsWith("_night");

  const current: CurrentWeather = {
    temperature: Math.round(cToUnit(inst.air_temperature)),
    apparentTemperature: Math.round(
      cToUnit(apparentTemp(inst.air_temperature, inst.relative_humidity, inst.wind_speed))
    ),
    humidity: Math.round(inst.relative_humidity),
    windSpeed: Math.round(wToUnit(inst.wind_speed)),
    windDirection:
      typeof inst.wind_from_direction === "number"
        ? inst.wind_from_direction
        : null,
    windGust:
      typeof inst.wind_speed_of_gust === "number"
        ? Math.round(wToUnit(inst.wind_speed_of_gust))
        : null,
    windPeak: {
      speed: Math.round(wToUnit(peakSpeed)),
      gust: peakGust == null ? null : Math.round(wToUnit(peakGust)),
    },
    windHours,
    weatherCode: yrSymbolToCode(sym0),
    isDay: isDayNow,
    sunrise,
    sunset,
    precipitation: t0.data.next_1_hours?.details?.precipitation_amount ?? 0
  };

  // ---- hourly (entries that carry next_1_hours, i.e. hourly resolution) ----
  const srHour = sunrise ? localParts(sunrise, timezone).hour : 6;
  const ssHour = sunset ? localParts(sunset, timezone).hour : 21;
  const hourly: HourlyHour[] = [];
  for (const ts of series) {
    if (hourly.length >= forecastHours) break;
    const h1 = ts.data.next_1_hours;
    if (!h1) continue;
    const sym = h1.summary?.symbol_code ?? "";
    const { hour } = localParts(ts.time, timezone);
    const isDay = sym.endsWith("_day")
      ? true
      : sym.endsWith("_night")
        ? false
        : hour >= srHour && hour < ssHour;
    hourly.push({
      time: ts.time,
      temperature: Math.round(cToUnit(ts.data.instant.details.air_temperature)),
      weatherCode: yrSymbolToCode(sym),
      isDay,
      precipitation:
        typeof h1.details?.probability_of_precipitation === "number"
          ? Math.round(h1.details.probability_of_precipitation)
          : null,
      amount: h1.details?.precipitation_amount ?? 0
    });
  }

  // ---- daily forecast: aggregate timeseries by local date ----
  const todayLocal = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
  const byDate = new Map<string, { min: number; max: number; sym?: string; noonDiff: number }>();
  for (const ts of series) {
    const { date, hour } = localParts(ts.time, timezone);
    const temp = ts.data.instant.details.air_temperature;
    const sym = ts.data.next_6_hours?.summary?.symbol_code ?? ts.data.next_1_hours?.summary?.symbol_code;
    const e = byDate.get(date) ?? { min: Infinity, max: -Infinity, noonDiff: 99 };
    e.min = Math.min(e.min, temp);
    e.max = Math.max(e.max, temp);
    const diff = Math.abs(hour - 12);
    if (sym && diff < e.noonDiff) {
      e.sym = sym;
      e.noonDiff = diff;
    }
    byDate.set(date, e);
  }
  const forecast: ForecastDay[] = [];
  for (const [date, e] of byDate) {
    if (date <= todayLocal) continue; // upcoming days only
    if (forecast.length >= forecastDays) break;
    forecast.push({
      date,
      weatherCode: yrSymbolToCode(e.sym ?? ""),
      tempMax: Math.round(cToUnit(e.max)),
      tempMin: Math.round(cToUnit(e.min))
    });
  }

  return {
    current,
    forecast,
    hourly,
    tempUnit: metric ? "°C" : "°F",
    windUnit: metric ? "m/s" : "mph"
  };
}

// Minimal shape of the YR timeseries entries we read.
interface WeatherTimeseries {
  time: string;
  data: {
    instant: {
      details: {
        air_temperature: number;
        relative_humidity: number;
        wind_speed: number;
        /** Nordic area only. */
        wind_speed_of_gust?: number;
        wind_from_direction?: number;
      };
    };
    next_1_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number; probability_of_precipitation?: number };
    };
    next_6_hours?: {
      summary?: { symbol_code?: string };
    };
  };
}

// ---- YR / MET Norway (api.met.no) — used for the live weather effect ----
// Returns a precipitation amount plus a human "symbol_code", mapped back to
// WMO codes so the rest of the app is unchanged. Via the /api-met proxy.

export interface YrNow {
  /** WMO-equivalent code, so codeToEffect/weatherIcon keep working. */
  weatherCode: number;
  /** Expected precipitation for the next hour, mm. */
  precipitation: number;
  isDay: boolean;
}

/** Map a YR symbol_code (e.g. "lightrainshowers_day") to a WMO code. */
function yrSymbolToCode(symbol: string): number {
  if (symbol.includes("thunder")) return 95;
  if (symbol.includes("snow") || symbol.includes("sleet")) return 71;
  if (symbol.includes("lightrain") || symbol.includes("drizzle")) return 51; // light → drizzle
  if (symbol.includes("rain")) return 63; // rain / heavyrain / showers
  if (symbol.includes("fog")) return 45;
  if (symbol.includes("partlycloudy")) return 2; // sunny with clouds
  if (symbol.includes("clearsky") || symbol.includes("fair")) return 0;
  return 3; // cloudy / unknown → no effect
}

export async function fetchYrNow(lat: number, lon: number): Promise<YrNow> {
  const res = await fetch(
    `/api-met/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`
  );
  if (!res.ok) throw new Error(`MET Norway HTTP ${res.status}`);
  const json = await res.json();
  const t0 = json?.properties?.timeseries?.[0];
  const next1 = t0?.data?.next_1_hours;
  const symbol: string = next1?.summary?.symbol_code ?? "";
  return {
    weatherCode: yrSymbolToCode(symbol),
    precipitation: next1?.details?.precipitation_amount ?? 0,
    // YR clearsky/fair/partlycloudy symbols carry a _day/_night suffix.
    isDay: !symbol.endsWith("_night")
  };
}

// ---- Nowcast: the next 90 minutes of precipitation (YR's "nedbørsvarsel") ----
// MET's nowcast/2.0 is radar-derived, Nordics only (see `radar_coverage`).
// Points arrive every 5 minutes as an mm/h intensity, not an accumulation.

export interface NowcastPoint {
  /** Minutes from the first point ("Nå"), i.e. 0, 5, 10, … */
  minutes: number;
  /** Precipitation intensity, mm/h. */
  rate: number;
}

export interface Nowcast {
  points: NowcastPoint[];
  /** Highest intensity in the window, mm/h — 0 when it stays dry throughout. */
  peak: number;
  /** Where the series begins, so the caller can show its age if a poll is late. */
  start: string;
}

/**
 * Precipitation for roughly the next 90 minutes: MET's radar nowcast where it
 * reaches, else Open-Meteo's global 15-minute data. Null when neither answers.
 * Cached per location so the strip and the rain effect can't disagree.
 */
export async function fetchNowcast(
  lat: number,
  lon: number,
  windowMinutes = 90,
): Promise<Nowcast | null> {
  const key = `${lat},${lon},${windowMinutes}`;
  const hit = nowcastCache.get(key);
  if (hit && Date.now() - hit.at < NOWCAST_TTL) return hit.value;

  const value = loadNowcast(lat, lon, windowMinutes);
  nowcastCache.set(key, { at: Date.now(), value });
  // Don't cache a rejection, or callers replay it until the TTL runs out.
  value.catch(() => {
    if (nowcastCache.get(key)?.value === value) nowcastCache.delete(key);
  });
  return value;
}

/** Just under the 5-minute cadence both callers poll at, so neither is served stale. */
const NOWCAST_TTL = 4.5 * 60 * 1000;
const nowcastCache = new Map<
  string,
  { at: number; value: Promise<Nowcast | null> }
>();

async function loadNowcast(
  lat: number,
  lon: number,
  windowMinutes: number,
): Promise<Nowcast | null> {
  try {
    const radar = await fetchMetNowcast(lat, lon, windowMinutes);
    if (radar) return radar;
  } catch {
    // Outside the Nordics MET answers 422 rather than a coverage flag, so a
    // failure here is the normal path, not an error worth raising.
  }
  return fetchGlobalNowcast(lat, lon, windowMinutes);
}

/**
 * MET's radar nowcast: 5-minute resolution, Nordics only; null without radar
 * coverage. `minutes` counts from the feed's first point (the last radar
 * scan), so it is "now" to within five minutes.
 */
async function fetchMetNowcast(
  lat: number,
  lon: number,
  windowMinutes: number,
): Promise<Nowcast | null> {
  const res = await fetch(
    `/api-met/weatherapi/nowcast/2.0/complete?lat=${lat}&lon=${lon}`
  );
  if (!res.ok) throw new Error(`MET nowcast HTTP ${res.status}`);
  const json = await res.json();
  if (json?.properties?.meta?.radar_coverage !== "ok") return null;

  const series: unknown[] = json?.properties?.timeseries ?? [];
  if (series.length === 0) return null;
  const first = series[0] as { time?: string };
  const t0 = Date.parse(first.time ?? "");
  if (!Number.isFinite(t0)) return null;

  const points: NowcastPoint[] = [];
  for (const entry of series as {
    time?: string;
    data?: { instant?: { details?: { precipitation_rate?: number } } };
  }[]) {
    const t = Date.parse(entry.time ?? "");
    const rate = entry.data?.instant?.details?.precipitation_rate;
    if (!Number.isFinite(t) || typeof rate !== "number") continue;
    const minutes = Math.round((t - t0) / 60000);
    // The feed runs past 90 minutes; keep only the window we draw.
    if (minutes < 0 || minutes > windowMinutes) continue;
    points.push({ minutes, rate: Math.max(0, rate) });
  }
  if (points.length < 2) return null;

  return {
    points,
    peak: points.reduce((max, p) => Math.max(max, p.rate), 0),
    start: first.time ?? "",
  };
}

/**
 * Open-Meteo's 15-minute precipitation — global, key-free and CORS-open, so
 * no proxy hop. Coarser than radar (0.1 mm/quarter-hour steps), hence the
 * MET-first order. Values are mm per quarter-hour, so ×4 gives mm/h.
 */
async function fetchGlobalNowcast(
  lat: number,
  lon: number,
  windowMinutes: number,
): Promise<Nowcast | null> {
  const steps = Math.ceil(windowMinutes / 15) + 2; // a couple spare for the part-elapsed one
  const res = await fetch(
    "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${lat}&longitude=${lon}` +
      `&minutely_15=precipitation&forecast_minutely_15=${steps}&timezone=UTC`
  );
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();
  const times: string[] = json?.minutely_15?.time ?? [];
  const values: (number | null)[] = json?.minutely_15?.precipitation ?? [];
  if (times.length === 0) return null;

  const now = Date.now();
  const QUARTER = 15 * 60000;
  const points: NowcastPoint[] = [];
  for (let i = 0; i < times.length; i += 1) {
    // Open-Meteo omits the zone designator even for UTC; without the "Z"
    // these parse as local time and the series slides by hours.
    const t = Date.parse(`${times[i]}Z`);
    const mm = values[i];
    if (!Number.isFinite(t) || typeof mm !== "number") continue;
    if (t + QUARTER <= now) continue; // quarter-hour already over
    const minutes = Math.max(0, Math.round((t - now) / 60000));
    if (minutes > windowMinutes) break;
    points.push({ minutes, rate: Math.max(0, mm * 4) });
  }
  if (points.length < 2) return null;

  return {
    points,
    peak: points.reduce((max, p) => Math.max(max, p.rate), 0),
    start: new Date(now).toISOString(),
  };
}

/** Map a WMO code to a weather-icons class, day/night variant where useful. */
export function weatherIcon(code: number, isDay: boolean): string {
  const dayNight = (day: string, night: string) => (isDay ? day : night);
  switch (code) {
    case 0:
      return dayNight("wi-day-sunny", "wi-night-clear");
    case 1:
      return dayNight("wi-day-sunny-overcast", "wi-night-partly-cloudy");
    case 2:
      return dayNight("wi-day-cloudy", "wi-night-alt-cloudy");
    case 3:
      return "wi-cloudy";
    case 45:
    case 48:
      return "wi-fog";
    case 51:
    case 53:
    case 55:
      return "wi-sprinkle";
    case 56:
    case 57:
      return "wi-sleet";
    case 61:
    case 63:
    case 65:
      return "wi-rain";
    case 66:
    case 67:
      return "wi-rain-mix";
    case 71:
    case 73:
    case 75:
    case 77:
      return "wi-snow";
    case 80:
    case 81:
    case 82:
      return "wi-showers";
    case 85:
    case 86:
      return "wi-snow";
    case 95:
      return "wi-thunderstorm";
    case 96:
    case 99:
      return "wi-storm-showers";
    default:
      return "wi-na";
  }
}

/**
 * The air temperature at one spot right now, °C, unrounded: MET's nowcast —
 * what yr shows as "now", corrected by the stations around it and fresh
 * every five minutes — taken at `altitude` metres when given, since a
 * mountain top is colder than the model's smoothed ground beneath it (at
 * Ulriken that ground is 40 m too low). Falls back to the forecast's first
 * hour if the nowcast fails or the spot is outside its Nordic area.
 */
export async function fetchAirTemp(
  lat: number,
  lon: number,
  altitude?: number,
): Promise<number> {
  const query =
    `lat=${lat}&lon=${lon}` +
    (altitude != null ? `&altitude=${Math.round(altitude)}` : "");
  for (const product of ["nowcast/2.0/complete", "locationforecast/2.0/compact"]) {
    try {
      // A stalled request gives up after 10 s and falls through to the next
      // product, rather than hanging the camera's label for its whole turn.
      const res = await fetch(`/api-met/weatherapi/${product}?${query}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const series: WeatherTimeseries[] = json?.properties?.timeseries ?? [];
      // The step nearest now: the nowcast's first is a few minutes back, and
      // only some of its steps carry a temperature.
      const now = Date.now();
      let best: number | null = null;
      let bestGap = Infinity;
      for (const ts of series) {
        const t = ts?.data?.instant?.details?.air_temperature;
        if (typeof t !== "number") continue;
        const gap = Math.abs(Date.parse(ts.time) - now);
        if (gap < bestGap) {
          bestGap = gap;
          best = t;
        }
      }
      if (best !== null) return best;
    } catch {
      /* try the next product */
    }
  }
  throw new Error("MET Norway: no air temperature");
}
