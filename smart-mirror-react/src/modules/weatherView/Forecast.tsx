// The days ahead, one row each — and above them, where the panel has core
// hours (`coreHours` in the config), the core of the day hour by hour.
import moment from "../../lib/moment";
import type { WeatherConfig } from "../../types";
import { weatherIcon, type HourlyHour, type WeatherData } from "../../lib/weather";
import { tempClass, type Translate } from "./format";
import { coreFlags, HourTable } from "./Hourly";

/**
 * The core of the day still to come: today's core hours from the hour we
 * are in, or, once they are over, tomorrow's. Null when the panel has none
 * or the forecast does not reach them.
 */
function nextCore(
  hours: HourlyHour[],
  config: WeatherConfig,
): { hours: HourlyHour[]; today: boolean } | null {
  const flags = coreFlags(hours, config);
  const nowMs = Date.now();
  const start = hours.findIndex(
    (h, i) => flags[i] && new Date(h.time).getTime() + 3_600_000 > nowMs,
  );
  if (start < 0) return null;
  let end = start;
  while (flags[end]) end++;
  // Its date against today's, both in the panel's timezone.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone });
  return {
    hours: hours.slice(start, end),
    today: day.format(new Date(hours[start].time)) === day.format(new Date(nowMs)),
  };
}

export function Forecast({
  data,
  locale,
  t,
  fade,
  fadePoint,
  limit,
  config
}: {
  data: WeatherData;
  locale: string;
  t: Translate;
  fade: boolean;
  fadePoint: number;
  limit: number;
  config: WeatherConfig;
}) {
  const { tempUnit } = data;
  const forecast = data.forecast.slice(0, limit);
  // The ten days leave room in the pane, which is held at the 24-hour
  // table's height (styles/glass/columns.css), so the core of the day goes
  // above them in the same pane: the day's main hours, at a glance,
  // without waiting for the 24-hour table's turn.
  const core = config.coreHours ? nextCore(data.hourly, config) : null;
  const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

  // Progressive fade of the later rows, as in MagicMirror²: full opacity until
  // `fadePoint` of the way down, then linear toward 0.
  const startingPoint = forecast.length * fadePoint;
  const steps = forecast.length - startingPoint;
  const opacityFor = (index: number) => {
    if (!fade || index < startingPoint || steps <= 0) return 1;
    return 1 - (index - startingPoint) / steps;
  };

  return (
    <>
      {core && config.coreHours && (
        <div className="weather-core">
          <header className="weather-core-head">
            {t(core.today ? "CORE_TODAY" : "CORE_TOMORROW", {
              from: clock(config.coreHours[0]),
              to: clock(config.coreHours[1]),
            })}
          </header>
          <HourTable
            hours={core.hours}
            locale={locale}
            config={config}
            tempUnit={tempUnit}
          />
        </div>
      )}
      {/* With the core of the day above them, the days get a heading of
          their own; alone, the pane's heading is theirs. */}
      {core && (
        <header className="weather-days-head">
          {t("DAYS_AHEAD", { days: forecast.length })}
        </header>
      )}
      <table className="weather forecast small">
        <tbody>
          {forecast.map((day, index) => (
            <tr key={day.date} style={{ opacity: opacityFor(index) }}>
              <td className="day normal">{moment(day.date).locale(locale).format("ddd")}</td>
              <td className="forecast-icon">
                <span className={`wi ${weatherIcon(day.weatherCode, true)}`} />
              </td>
              <td className={`temp-max bright ${tempClass(day.tempMax, config)}`}>
                {day.tempMax}
                {tempUnit}
              </td>
              <td className={`temp-min dimmed ${tempClass(day.tempMin, config)}`}>
                {day.tempMin}
                {tempUnit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
