import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { WeatherConfig, WeatherView } from "../types";
import { fetchWeather, type WeatherData } from "../lib/weather";
import { setLocalWindMs } from "../lib/typhoon";
import { translateKey } from "../translations";
import { Current } from "./weatherView/Current";
import { Forecast } from "./weatherView/Forecast";
import type { Translate } from "./weatherView/format";
import { Hourly } from "./weatherView/Hourly";

interface Props {
  config: WeatherConfig;
  language: string;
  units: "metric" | "imperial";
  /** The side of the screen the module is on: Bergen's column on the left,
   *  Wenzhou's on the right. The weather now hangs a big rain or snow word
   *  under its place while the rain cloud on its side says so
   *  (lib/falling.ts). */
  side?: "left" | "right";
}

/** Cross-fade duration when rotating between views (ms). */
const FADE_SPEED = 1500;

/**
 * Where the column has to stop (viewport px): the top of the first module
 * below `top` in the bottom regions that stands across the pane's width —
 * "På skjermen", the Pi box, the Dagens vits card — or else the foot of the
 * screen. A module stretched across the whole bottom bar counts by what it
 * holds instead, which is in the middle, not under the columns.
 */
function floorBelow(pane: Element, top: number): number {
  const { left, right } = pane.getBoundingClientRect();
  let floor = window.innerHeight;
  document.querySelectorAll(".region.bottom .module").forEach((module) => {
    const wide =
      module.getBoundingClientRect().width >= window.innerWidth * 0.9;
    const parts = wide
      ? Array.from(
          module.querySelectorAll(":scope > .module-content > *, :scope > header"),
        )
      : [module];
    parts.forEach((node) => {
      const r = node.getBoundingClientRect();
      if (r.height === 0 || r.width === 0 || r.top <= top) return;
      if (r.right <= left || r.left >= right) return;
      floor = Math.min(floor, r.top);
    });
  });
  return floor;
}

/**
 * Current conditions, a multi-day forecast, or an hourly table (via `type`), as
 * in the MagicMirror² weather module, with per-instance `lang`. With `views`,
 * several render modes share one slot and cross-fade between each other.
 */
export default function Weather({
  config,
  language,
  units,
  side = "left",
}: Props) {
  const [data, setData] = useState<WeatherData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const locale = (config.lang || language).toLowerCase();
  const resolvedUnits = config.units ?? units;
  const updateInterval = config.updateInterval ?? 10 * 60 * 1000;
  const t: Translate = (key, vars) => translateKey(locale, key, vars);

  // Normalize to a list of views; a single view is a one-entry list.
  const views: WeatherView[] = config.views ?? [{ type: config.type ?? "current" }];
  const rotateInterval = config.rotateInterval ?? 12000;

  // Fetch enough data for every view (the largest day/hour counts asked for).
  const days = Math.max(
    1,
    ...views.map((v) => v.maxNumberOfDays ?? config.maxNumberOfDays ?? 5)
  );
  const hours = Math.max(
    1,
    ...views.map((v) => v.maxNumberOfHours ?? config.maxNumberOfHours ?? 24)
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await fetchWeather({
          lat: config.lat,
          lon: config.lon,
          units: resolvedUnits,
          forecastDays: days,
          forecastHours: hours,
          timezone: config.timezone
        });
        if (active) {
          setData(result);
          setError(null);
          // Share the local wind with the typhoon watcher, always in m/s.
          const windMs =
            result.windUnit === "m/s"
              ? result.current.windSpeed
              : result.current.windSpeed / 2.236936;
          setLocalWindMs(config.lat, config.lon, windMs);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : String(err));
      }
    };

    load();
    const timer = setInterval(load, updateInterval);
    return () => {
      active = false;
      clearInterval(timer);
      setLocalWindMs(config.lat, config.lon, null);
    };
  }, [config.lat, config.lon, resolvedUnits, days, hours, updateInterval, config.timezone]);

  // Rotate through the views: `prev` fades out while `index` fades in.
  const [{ index, prev }, setRotation] = useState<{ index: number; prev: number | null }>({
    index: 0,
    prev: null
  });

  useEffect(() => {
    if (views.length <= 1) return;
    let clear: ReturnType<typeof setTimeout>;
    const timer = setInterval(() => {
      setRotation((s) => ({ index: (s.index + 1) % views.length, prev: s.index }));
      // Drop the outgoing layer once its fade-out has finished.
      clear = setTimeout(() => setRotation((s) => ({ ...s, prev: null })), FADE_SPEED);
    }, rotateInterval);
    return () => {
      clearInterval(timer);
      clearTimeout(clear);
    };
  }, [views.length, rotateInterval]);

  // The rotating slot is as tall as the view coming in — handed to the
  // stylesheet as a number (--weather-layer-h). Where nothing more is styled
  // it is exactly the height the content had anyway; the glass columns
  // override it with one fixed height, so their forecast pane holds still.
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [layerHeight, setLayerHeight] = useState<number | null>(null);
  const loaded = data !== null;
  useLayoutEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    const measure = () => setLayerHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [index, loaded]);

  // The room the column has left below the rotating slot, in the column's
  // own (unscaled) px — handed to the stylesheet as --weather-room, which
  // caps the slot there. A rain strip or a typhoon map turning up above then
  // shortens the forecast instead of pushing it down into what stands below
  // ("På skjermen" under Bergen's column, Dagens vits under Wenzhou's).
  // Re-measured whenever the column or anything below changes size, and
  // every half minute for a module that turns up in a region of its own.
  const rotatorRef = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = rotatorRef.current;
    if (!el) return;
    const pane = el.closest(".module") ?? el;
    const measure = () => {
      const box = el.getBoundingClientRect();
      // The columns are scaled (0.8); offsetWidth is unscaled.
      const scale = el.offsetWidth > 0 ? box.width / el.offsetWidth : 1;
      setRoom(Math.floor((floorBelow(pane, box.top) - box.top) / scale));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el.closest(".region") ?? document.body);
    document
      .querySelectorAll(".region.bottom > .container")
      .forEach((c) => observer.observe(c));
    const timer = setInterval(measure, 30_000);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [loaded]);

  if (error) return <div className="weather dimmed small">{error}</div>;
  if (!data) return <div className="weather dimmed small">{t("LOADING")}</div>;

  const view = views[index] ?? views[0];

  // Single view: the wrapper supplies the header unless the view has one.
  if (views.length <= 1) {
    if (!view.header) return renderView(view, data, locale, t, config, side);
    return (
      <div className="weather-rotator">
        <header>{view.header}</header>
        {renderView(view, data, locale, t, config, side)}
      </div>
    );
  }

  // Crossfade: the incoming layer sits in normal flow, the outgoing one is
  // absolutely positioned on top. `key` remounts restart each animation.
  const prevView = prev != null ? views[prev] : null;
  // Drive the CSS fade animation off the JS constant so the two never drift.
  const fadeStyle = {
    "--weather-fade-speed": `${FADE_SPEED}ms`,
    // The incoming view's height, for the stylesheet to size the slot by.
    ...(layerHeight != null && { "--weather-layer-h": `${layerHeight}px` }),
    // And the room below it, for the stylesheet to cap it at.
    ...(room != null && { "--weather-room": `${room}px` }),
  } as CSSProperties;
  return (
    <div
      className="weather-rotator crossfade"
      style={fadeStyle}
      ref={rotatorRef}
    >
      {prevView && (
        <div className="weather-layer outgoing" key={`out-${prev}`}>
          {prevView.header && <header>{prevView.header}</header>}
          {renderView(prevView, data, locale, t, config, side)}
        </div>
      )}
      <div
        className="weather-layer incoming"
        key={`in-${index}`}
        ref={layerRef}
      >
        {view.header && <header>{view.header}</header>}
        {renderView(view, data, locale, t, config, side)}
      </div>
    </div>
  );
}

function renderView(
  view: WeatherView,
  data: WeatherData,
  locale: string,
  t: Translate,
  config: WeatherConfig,
  side: "left" | "right",
) {
  const fade = config.fade ?? true;
  const fadePoint = config.fadePoint ?? 0.25;
  if (view.type === "forecast") {
    const limit = view.maxNumberOfDays ?? config.maxNumberOfDays ?? data.forecast.length;
    return <Forecast data={data} locale={locale} t={t} fade={fade} fadePoint={fadePoint} limit={limit} config={config} />;
  }
  if (view.type === "hourly") {
    const limit = view.maxNumberOfHours ?? config.maxNumberOfHours ?? data.hourly.length;
    return <Hourly data={data} locale={locale} fade={fade} fadePoint={fadePoint} limit={limit} config={config} />;
  }
  return (
    <Current data={data} locale={locale} t={t} config={config} side={side} />
  );
}
