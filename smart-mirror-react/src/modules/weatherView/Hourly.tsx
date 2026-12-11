// The next 24 hours, one row each, with the rain and the core of the day
// picked out. The rows (HourTable) are shared with the forecast view, which
// sets the core of the day above its ten days (./Forecast.tsx).
import type { WeatherConfig } from "../../types";
import { weatherIcon, type HourlyHour, type WeatherData } from "../../lib/weather";
import { tempClass } from "./format";
import { HEAVY_MM, isRainHour, isSnowCode, RAIN_MIN_OPACITY, rainBand, rainTone } from "./rain";
import { RainSummary } from "./RainSummary";

/** Hour labels in the location's own timezone, not the Pi's. */
export function hourFormat(locale: string, config: WeatherConfig): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: config.timezone,
  });
}

/**
 * Whether each hour is in the core of the day (`coreHours` in the config,
 * e.g. [8, 16]), by its hour in the panel's timezone. All false when the
 * panel has no core hours.
 */
export function coreFlags(hours: HourlyHour[], config: WeatherConfig): boolean[] {
  const core = config.coreHours;
  const hourOfDay = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: config.timezone,
  });
  return hours.map((h) => {
    if (!core) return false;
    const hour = Number(hourOfDay.format(new Date(h.time)));
    return hour >= core[0] && hour <= core[1];
  });
}

/** The hour we are in: the forecast can still start an hour back when the
 *  latest run is not out yet. */
function isNow(iso: string, nowMs: number): boolean {
  const start = new Date(iso).getTime();
  return start <= nowMs && nowMs < start + 3_600_000;
}

/**
 * One row an hour: the hour, the umbrella or snowflake when it rains or
 * snows, the sky, the temperature and the chance of rain. Where `core` is given, each run of core
 * hours is marked across its rows, told where it starts and ends
 * (styles/glass/columns.css): a 24-hour table that starts in the afternoon
 * has two runs, today's tail and tomorrow's. The forecast view gives none:
 * its rows are all core hours, under their own heading, so nothing needs
 * picking out.
 */
export function HourTable({
  hours,
  locale,
  config,
  tempUnit,
  core,
  opacityFor,
}: {
  hours: HourlyHour[];
  locale: string;
  config: WeatherConfig;
  tempUnit: string;
  core?: boolean[];
  opacityFor?: (index: number) => number;
}) {
  const hourFmt = hourFormat(locale, config);
  const mmFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  // A column of chances only where the forecast gives them (see HourlyHour).
  const hasChance = hours.some((h) => h.precipitation != null);
  const nowMs = Date.now();

  return (
    <table className="weather hourly small">
      <tbody>
        {hours.map((hour, index) => {
          const band = rainBand(hour);
          const rain = isRainHour(hour);
          return (
            <tr
              key={hour.time}
              className={
                [
                  rain && "rain-likely",
                  isNow(hour.time, nowMs) && "hour-now",
                  core?.[index] && "hour-core",
                  core?.[index] && !core[index - 1] && "hour-core-first",
                  core?.[index] && !core[index + 1] && "hour-core-last",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              style={opacityFor ? { opacity: opacityFor(index) } : undefined}
            >
              <td className="hour normal">{hourFmt.format(new Date(hour.time))}</td>
              {/* The umbrella (or snowflake) right after the hour, so the
                  wet hours are picked out where the eye starts the row. */}
              <td className="rain-mark">
                {rain && (
                  <span
                    className={`wi ${isSnowCode(hour.weatherCode) ? "wi-snowflake-cold" : "wi-umbrella"}${hour.amount >= HEAVY_MM ? " heavy" : ""}`}
                    title={`${mmFmt.format(hour.amount)} mm`}
                  />
                )}
              </td>
              <td className="forecast-icon">
                <span
                  className={`wi ${weatherIcon(hour.weatherCode, hour.isDay)}`}
                  style={band > 0 ? { color: rainTone(band) } : undefined}
                />
              </td>
              <td className={`temp bright ${tempClass(hour.temperature, config)}`}>
                {hour.temperature}
                {tempUnit}
              </td>
              {hasChance && (
                <td className={`precip ${rain ? "" : "dimmed"}`}>
                  <span className="wi wi-raindrop label-icon" />
                  {hour.precipitation ?? 0}%
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Hourly({
  data,
  locale,
  fade,
  fadePoint,
  limit,
  config
}: {
  data: WeatherData;
  locale: string;
  fade: boolean;
  fadePoint: number;
  limit: number;
  config: WeatherConfig;
}) {
  const hourly = data.hourly.slice(0, limit);
  const hourFmt = hourFormat(locale, config);

  // Same progressive fade as the daily forecast — except that an hour of rain
  // never fades past RAIN_MIN_OPACITY: the rain is the reason to look, and it
  // is as likely to be tonight as in the next hour.
  const startingPoint = hourly.length * fadePoint;
  const steps = hourly.length - startingPoint;
  const opacityFor = (index: number) => {
    const fadeTo =
      !fade || index < startingPoint || steps <= 0
        ? 1
        : 1 - (index - startingPoint) / steps;
    return isRainHour(hourly[index])
      ? Math.max(fadeTo, RAIN_MIN_OPACITY)
      : fadeTo;
  };

  return (
    <div className="weather-hourly-wrap">
      <RainSummary
        hours={hourly}
        locale={locale}
        hourText={(iso) => hourFmt.format(new Date(iso))}
      />
      <HourTable
        hours={hourly}
        locale={locale}
        config={config}
        tempUnit={data.tempUnit}
        core={coreFlags(hourly, config)}
        opacityFor={opacityFor}
      />
    </div>
  );
}
