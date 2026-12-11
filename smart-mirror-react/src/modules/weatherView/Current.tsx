// The weather now: what the temperature is and what it feels like, the icon,
// what to put on, the wind, the humidity and the day's sun times.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WeatherConfig } from "../../types";
import { weatherIcon, type WeatherData } from "../../lib/weather";
import { hasNearbyTyphoon, subscribeNearbyTyphoon } from "../../lib/typhoon";
import { useFalling } from "../../lib/falling";
import { compassName, feelsClass, tempClass, type Translate } from "./format";
import { windLevel, windNow } from "./wind";

/**
 * The wind as YR draws it: speed inside a ring, triangle pointing downwind. The
 * feed reports the direction the wind comes FROM, hence the extra half-circle.
 */
function WindSymbol({
  speed,
  fromDegrees,
  className = "",
}: {
  speed: number;
  fromDegrees: number | null;
  className?: string;
}) {
  return (
    <span className={`wind-symbol ${className}`.trim()} aria-hidden="true">
      {fromDegrees != null && (
        <span
          className="wind-symbol-arrow"
          style={{ transform: `rotate(${fromDegrees + 180}deg)` }}
        />
      )}
      <span className="wind-symbol-value">{speed}</span>
    </span>
  );
}

export function Current({
  data,
  locale,
  t,
  config,
  side,
}: {
  data: WeatherData;
  locale: string;
  t: Translate;
  config: WeatherConfig;
  /** The side of the screen, for what the rain cloud there says is falling. */
  side: "left" | "right";
}) {
  const { current, tempUnit, windUnit } = data;
  const falling = useFalling(side);
  // Whether the rain or snow word is wanted under this panel's figure.
  const word = config.fallingWord !== false && falling !== "none";
  const [typhoonNearby, setTyphoonNearby] = useState(() =>
    hasNearbyTyphoon(config.lat, config.lon),
  );

  useEffect(() => {
    const sync = () =>
      setTyphoonNearby(hasNearbyTyphoon(config.lat, config.lon));
    sync();
    return subscribeNearbyTyphoon(config.lat, config.lon, sync);
  }, [config.lat, config.lon]);

  // The wind against this panel's limits (`windWarning` in its config):
  // none, careful or danger.
  const wind = windNow(current);
  const level = windLevel(wind, config.windWarning);
  const windSpeed = wind.speed;
  const windDirection = current.windDirection;
  const windClass = level === "none" ? "" : `wind-${level}`;

  // The two figures take the room the sky leaves in the row, at full size
  // when it is enough. A long figure ("-12°") or the typhoon
  // beside the cloud would push them out of the pane, so then they shrink
  // together to fit (--temps-fit in styles/modules/weather.css), no
  // smaller than 0.6. Measured in the layout's own pixels: offsetWidth is
  // not touched by the column's scale(0.8). Measured again once the fonts
  // are in, as the first pass may run on the fallback font.
  const degree = tempUnit.replace(/[A-Z]$/, "");
  const mainRef = useRef<HTMLDivElement>(null);
  const tempsRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const main = mainRef.current;
    const temps = tempsRef.current;
    if (!main || !temps) return;
    const fit = () => {
      temps.style.setProperty("--temps-fit", "1");
      const row = getComputedStyle(main);
      const gap = parseFloat(row.columnGap) || 0;
      let room = main.clientWidth - parseFloat(row.paddingLeft) - parseFloat(row.paddingRight);
      for (const child of Array.from(main.children) as HTMLElement[]) {
        if (child === temps) continue;
        const style = getComputedStyle(child);
        if (style.position === "absolute") continue;
        room -= child.offsetWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight) + gap;
      }
      const scale = Math.max(0.6, Math.min(1, room / temps.offsetWidth));
      temps.style.setProperty("--temps-fit", scale.toFixed(3));
    };
    fit();
    let live = true;
    document.fonts.ready.then(() => live && fit());
    return () => {
      live = false;
    };
  }, [current.apparentTemperature, current.temperature, degree, typhoonNearby]);

  // The API returns an absolute instant, so format sun times in the location's
  // own timezone rather than the Pi's; undefined timezone = the Pi's own.
  const sunFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: config.timezone,
  });

  return (
    <div className="weather current">
      <div className="current-main bright" ref={mainRef}>
        <span className={`wi ${weatherIcon(current.weatherCode, current.isDay)} weather-icon`} />
        {typhoonNearby && (
          <span
            className="current-typhoon-icon"
            role="img"
            aria-label="Typhoon may affect this area"
          >
            🌀
          </span>
        )}
        {/* Two figures, each named underneath: the air's, smaller and
            dimmer, then the feels-like one, biggest, so the row reads "it
            is 2°, but it feels like −3°". Bergen's damp wind takes 4–6° off
            the air's figure, and that is what you meet outside, so it is
            the one that has to catch the eye: blue once it is below zero
            (feelsClass in ./format). Only the degree sign on
            them: "°C" twice does not fit the pane, and the forecast under
            it gives the unit. The wind is not in this row: it has its own
            line under it. */}
        <span className="current-temps" ref={tempsRef}>
          <span className={`current-temp current-air light ${tempClass(current.temperature, config)}`}>
            <span className="current-figure">
              {current.temperature}
              {degree}
            </span>
            <span className="current-temp-label">{t("AIR_LABEL")}</span>
          </span>
          <span className={`current-temp current-feels light ${feelsClass(current.apparentTemperature, config)}`}>
            <span className="current-figure">
              {current.apparentTemperature}
              {degree}
            </span>
            <span className="current-temp-label">{t("FEELS_LABEL")}</span>
          </span>
          {/* Hung under the figures, taking no room of its own: a big
              rain or snow word while it rains or snows here — 雨 / 雪 on
              Wenzhou's side, in its language; none on Bergen's
              (`fallingWord` in config/modules/norwayWeatherNow.ts). */}
          {word && (
            <span className="current-hang">
              <span className={`current-falling current-falling-${falling}`}>
                {t(falling === "snow" ? "FALLING_SNOW" : "FALLING_RAIN")}
              </span>
            </span>
          )}
        </span>
        {/* The place, quietly, on the line of the figures' names but at the
            pane's outer edge, under the sky (`label` in the weather config:
            "Bergen"). */}
        {config.label && <span className="current-label">{config.label}</span>}
      </div>
      <div className="current-meta normal small">
        <div className="current-wind">
          <WindSymbol
            speed={windSpeed}
            fromDegrees={windDirection}
            className={windClass}
          />
          {level !== "none" && wind.gust != null ? (
            // A strong wind: the gusts take the unit's place on the line,
            // as they are what the ring's figure leaves out.
            <span>
              {windDirection != null
                ? t("WIND_FROM", {
                    dir: t("FROM", { dir: compassName(windDirection, t) }),
                  })
                : t("WIND")}
              {" · "}
              <span className={`wind-gust ${windClass}`}>
                {t("WIND_GUST", { gust: wind.gust, unit: windUnit })}
              </span>
            </span>
          ) : (
            <span>
              {windDirection != null
                ? t("WIND_LINE", {
                    dir: t("FROM", {
                      dir: compassName(windDirection, t),
                    }),
                    unit: windUnit,
                  })
                : // No reported direction: name the wind and its unit only.
                  `${t("WIND")} (${windUnit})`}
            </span>
          )}
        </div>
        <div>
          <span className="wi wi-humidity label-icon" /> {t("HUMIDITY")} {current.humidity}%
        </div>
        {current.sunrise && current.sunset && (
          <div className="sun">
            <span className="wi wi-sunrise label-icon" /> {sunFmt.format(new Date(current.sunrise))}
            {"  "}
            <span className="wi wi-sunset label-icon" /> {sunFmt.format(new Date(current.sunset))}
          </div>
        )}
      </div>
    </div>
  );
}
