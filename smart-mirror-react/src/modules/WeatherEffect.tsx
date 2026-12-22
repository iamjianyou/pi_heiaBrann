import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { fetchNowcast, fetchYrNow, type Nowcast } from "../lib/weather";
import { isLowActivityWindow } from "../lib/lowActivity";
import { setGlassRain } from "../lib/glassRain";
import { setFalling } from "../lib/falling";
import { sunHeight, type SunHeight } from "../lib/sunHeight";
import type { WeatherEffectConfig } from "../types";
import { FORCED_SUN, sunLook } from "./weatherEffect/sunLook";

// Fixed count (rain/snow scale with mm below); kept moderate for Pi heat.
const SUN_RAY_COUNT = 12;

// The window the nowcast strip plots, so both modules read the same series.
const NOWCAST_WINDOW = 90;
/** Poll cadence: MET's radar nowcast updates every 5 min. */
const NOWCAST_INTERVAL = 5 * 60 * 1000;
/** How far into the series counts as falling now, for wet or dry. The
 *  radar's first point is the present five minutes (at 22:29 it is 22:30),
 *  and a series is used for up to five minutes after it is fetched, so
 *  "now" is its first two points; Open-Meteo's first point is the
 *  quarter-hour under way. It was the whole 90 minutes: a shower half an
 *  hour off brought the cloud, the drops on the glass and the big 雨
 *  (lib/falling.ts) while it was still dry. Ten was still too far: rain
 *  due in ten minutes showed as falling. */
const NOW_MINUTES = 5;
/** How far ahead counts as "now" for the drops' density. */
const LEAD_MINUTES = 30;
/** Below this the cloud drizzles (duskregn, 毛毛细雨) rather than rains. It
 *  was 1: a light shower's radar peak hovers either side of that, and the
 *  mirror kept going back to full drops for rain that felt like drizzle. */
const DRIZZLE_MAX_RATE = 1.5; // mm/h

type Effect =
  | "rain"
  | "drizzle"
  | "snow"
  | "sunny"
  | "partlycloudy"
  | "thunderstorm"
  | "none";

/** `?weather=rain` (or drizzle, snow, sunny, partlycloudy, thunderstorm)
 *  draws that on both sides whatever the sky, to check the look on a dry
 *  day. The big 雨 / 雪 follows it (lib/falling.ts). */
const FORCED: Effect | null = (() => {
  const asked = new URLSearchParams(window.location.search).get("weather");
  const known: Effect[] = ["rain", "drizzle", "snow", "sunny", "partlycloudy", "thunderstorm"];
  return known.find((e) => e === asked) ?? null;
})();

function codeToEffect(code: number, isDay: boolean): Effect {
  if ([0, 1].includes(code) && isDay) return "sunny";
  if (code === 2 && isDay) return "partlycloudy"; // sunny with clouds
  if ([51, 53, 55, 56, 57, 80, 81].includes(code)) return "drizzle";
  if ([61, 63, 65, 66, 67, 82].includes(code)) return "rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "thunderstorm";
  return "none";
}

/** One sway of the cloud and back, ms: twice the 8s of `we-cloud-drift` in
 *  weather-effect.css, which runs there and back (`alternate`). */
const DRIFT_ROUND = 16000;

/** Where the back of the cloud goes: a pane, and the box to draw in. */
interface CloudSlot {
  pane: HTMLElement;
  style: CSSProperties;
}

/**
 * The clock's pane on this side, for the back of the rain cloud (RainCloud),
 * with the box that lays the screen's own coordinates over it — so the back,
 * drawn inside the pane, stands exactly behind the front, drawn over the
 * whole screen.
 *
 * Inside the pane because that is the one place between the glass and the
 * time: the pane's own layers (styles/glass/pane.css), where the water drops
 * are too. Under the whole column instead, the pane would frost the cloud
 * away over a portrait photo.
 *
 * If the columns are scaled (they are not here, but are on the Wenzhou
 * mirror, whose copy of this file this is), the box is scaled back by as
 * much. Null while there is no such pane; the cloud is then drawn
 * whole, in front. Looked for again every two seconds, as the clock may be
 * taken down and put back (ErrorBoundary) with a new pane.
 */
function useClockPane(side: "left" | "right", wanted: boolean): CloudSlot | null {
  const [slot, setSlot] = useState<CloudSlot | null>(null);
  useLayoutEffect(() => {
    if (!wanted) {
      setSlot(null);
      return;
    }
    const measure = () => {
      const pane = document.querySelector<HTMLElement>(
        `.region.top.${side} .clock-module.glass-pane`,
      );
      if (!pane || pane.offsetWidth === 0) {
        setSlot(null);
        return;
      }
      const rect = pane.getBoundingClientRect();
      // The column's own scale, read exactly: a ratio of the pane's widths
      // would be out by the rounding of offsetWidth.
      const region = pane.closest(".region");
      const scale =
        (region && new DOMMatrixReadOnly(getComputedStyle(region).transform).a) || 1;
      const left = `${(-rect.left / scale).toFixed(2)}px`;
      const top = `${(-rect.top / scale).toFixed(2)}px`;
      const transform = `scale(${(1 / scale).toFixed(5)})`;
      setSlot((now) =>
        now &&
        now.pane === pane &&
        now.style.left === left &&
        now.style.top === top &&
        now.style.transform === transform
          ? now
          : { pane, style: { left, top, transform } },
      );
    };
    measure();
    const id = setInterval(measure, 2000);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", measure);
    };
  }, [side, wanted]);
  return slot;
}

/** CSS/DOM weather overlay: rain, drizzle, snow or a sun burst on one side. */
export default function WeatherEffect({
  config,
}: {
  config: WeatherEffectConfig;
}) {
  const { lat, lon, side } = config;
  const soft = config.cloud === "soft";
  const [effect, setEffect] = useState<Effect>("none");
  const [isDay, setIsDay] = useState(true);
  const [precip, setPrecip] = useState(0); // current precipitation, mm
  // The symbol has answered (or failed to): until then the nowcast alone
  // could pass snow off as rain.
  const [symbolKnown, setSymbolKnown] = useState(false);
  // undefined until the first answer; null when no feed covers the location.
  const [nowcast, setNowcast] = useState<Nowcast | null | undefined>(undefined);

  // Fetch weather every 10 min.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const n = await fetchYrNow(lat, lon);
        if (!active) return;
        setEffect(codeToEffect(n.weatherCode, n.isDay));
        setIsDay(n.isDay);
        setPrecip(n.precipitation);
      } catch {
        /* keep last */
      }
      if (active) setSymbolKnown(true);
    };
    load();
    const t = setInterval(load, 10 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [lat, lon]);

  // The same nowcast the strip plots. The hourly symbol covers the whole coming
  // hour and lags what is falling, so the radar series wins.
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await fetchNowcast(lat, lon, NOWCAST_WINDOW);
        if (active) setNowcast(next);
      } catch {
        /* keep the last series; the next poll may succeed */
      }
      if (active) timer = setTimeout(load, NOWCAST_INTERVAL);
    };
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [lat, lon]);

  // Freeze the animations during quiet hours to rest the Pi GPU — the effects
  // still show, just static. Re-checked each minute.
  const [isQuiet, setIsQuiet] = useState(() => isLowActivityWindow(new Date()));
  useEffect(() => {
    const id = setInterval(
      () => setIsQuiet(isLowActivityWindow(new Date())),
      60 * 1000,
    );
    return () => clearInterval(id);
  }, []);

  // Intensity over the next half hour; undefined means no series to read.
  const leadRate = useMemo(() => {
    if (!nowcast) return undefined;
    const soon = nowcast.points.filter((p) => p.minutes <= LEAD_MINUTES);
    return (soon.length ? soon : nowcast.points).reduce(
      (max, p) => Math.max(max, p.rate),
      0,
    );
  }, [nowcast]);

  /**
   * What the cloud draws: the radar decides wet/dry (rain in its first
   * NOW_MINUTES), the symbol decides snow/thunder/sun and wins where no
   * nowcast reaches.
   */
  const shown: Effect = (() => {
    if (FORCED) return FORCED;
    if (!nowcast) return effect; // not loaded yet, or no feed here
    const wet = nowcast.points.some((p) => p.minutes <= NOW_MINUTES && p.rate > 0);
    // Snow stays the symbol's call: the feeds report melted water equivalent,
    // which rounds to nothing for light snow.
    if (effect === "snow") return effect;
    if (!wet) {
      // Dry now: nothing falls, whatever the hourly symbol claims.
      return effect === "rain" || effect === "drizzle" || effect === "thunderstorm"
        ? "none"
        : effect;
    }
    if (effect === "thunderstorm") return effect;
    return (leadRate ?? 0) < DRIZZLE_MAX_RATE ? "drizzle" : "rain";
  })();

  // Density scales with intensity: the nowcast rate, else next-hour mm.
  const mm = leadRate ?? precip;
  const clamp = (n: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, n));
  const snowFlakes = clamp(Math.round(18 + mm * 28), 18, 90);
  // Drops are children of the drifting cloud, so they drift with it. Particle
  // budget capped for the Pi. Drizzle (毛毛细雨) has more than light rain,
  // but each is a hairline (below), so it reads as fine and close rather
  // than as a few big drops. Fewer than this, and it looked like nothing
  // much was falling.
  const isRainy =
    shown === "rain" || shown === "drizzle" || shown === "thunderstorm";
  const fine = shown === "drizzle";
  const cloudDrops = fine
    ? clamp(Math.round(46 + mm * 14), 46, 64)
    : clamp(Math.round(26 + mm * 12), 26, 66);
  const isSunny = shown === "sunny" || shown === "partlycloudy";
  const rayCount = shown === "partlycloudy" ? 8 : SUN_RAY_COUNT;

  // Layouts randomised once per (effect, density) and memoised, so re-renders
  // reuse the same positions instead of reshuffling every particle.
  // Snow floats down like feathers: slowly, and never the same way twice.
  // Each flake has its own depth — the near ones bigger, brighter and a
  // little faster, the far ones small, faint and slow — and its own wander:
  // five random stops to the side of its line of fall (each a random step on
  // from the last, so it may drift far one way, hang about, or turn back),
  // a little up or down at each so its pace varies too, and a turn. It moves
  // from stop to stop at a pace unrelated to its fall. The falls start
  // part-way through (negative delay), so the air is full from the first
  // moment.
  const flakes = useMemo(
    () =>
      Array.from({ length: snowFlakes }).map(() => {
        const depth = Math.random(); // 0 far … 1 near
        const fall = 34 - depth * 14 + Math.random() * 8; // s, top to foot
        const wander = 15 + Math.random() * 17; // s, round all the stops
        const reach = 22 + depth * 38; // px, the size of a sideways step
        let x = 0;
        const stops = Array.from({ length: 5 }).map(() => {
          x = Math.max(
            -reach * 1.5,
            Math.min(reach * 1.5, x + (Math.random() * 2 - 1) * reach),
          );
          return {
            x,
            y: (Math.random() * 2 - 1) * 24,
            r: (Math.random() * 2 - 1) * 40,
          };
        });
        return {
          left: Math.random() * 100,
          size: 10 + depth * 17 + Math.random() * 3,
          opacity: 0.4 + depth * 0.5 + Math.random() * 0.1,
          fall,
          fallDelay: -Math.random() * fall,
          wander,
          wanderDelay: -Math.random() * wander,
          drift: -70 + Math.random() * 160, // px over the whole fall
          stops,
        };
      }),
    [snowFlakes],
  );
  // Rain comes down in streaks. Drizzle is the same thing made fine: lines
  // about two thirds as long and as wide (its thinness and its lean on the
  // wind are in weather-effect.css), a little fainter and a little slower. They must
  // stay lines and stay quick: as short dots drifting down slowly they
  // looked like snow.
  const drops = useMemo(
    () =>
      Array.from({ length: cloudDrops }).map(() => {
        const left = 12 + Math.random() * 76;
        const duration = fine
          ? 0.75 + Math.random() * 0.4
          : 0.5 + Math.random() * 0.4;
        return {
          left,
          top: (left >= 46 ? 55 : 68) + Math.random() * 4,
          // Negative delay starts the streaks already mid-air, so rain and
          // drizzle are falling from the first frame instead of waiting at the cloud.
          delay: -Math.random() * duration,
          duration,
          height: fine ? 11 + Math.random() * 9 : 14 + Math.random() * 16,
          opacity: fine ? 0.5 + Math.random() * 0.35 : 0.5 + Math.random() * 0.4,
        };
      }),
    [cloudDrops, fine],
  );
  const hangs = useMemo(
    () =>
      Array.from({ length: 7 }).map(() => {
        const left = 14 + Math.random() * 72;
        return {
          left,
          top: (left >= 46 ? 56 : 69) + Math.random() * 3,
          delay: Math.random() * 3,
          duration: 2.4 + Math.random() * 1.6,
        };
      }),
    [],
  );
  const rays = useMemo(
    () =>
      Array.from({ length: rayCount }).map((_, i) => {
        // Vary length and width per beam so the fan isn't uniform.
        const w = 9 + Math.random() * 14; // px
        return {
          angle: (i * 360) / rayCount,
          width: w,
          marginLeft: -w / 2,
          height: 45 + Math.random() * 55, // vh
        };
      }),
    [rayCount],
  );

  // How high the sun is over this side's town, which sets the sun burst's
  // place, colour and strength (weatherEffect/sunLook.ts). Checked each
  // minute while the sun is out, and kept in steps of 2% of the day's
  // height so the sun is repainted every few minutes, not every minute.
  const [sun, setSun] = useState<SunHeight>(() => FORCED_SUN ?? sunHeight(lat, lon));
  useEffect(() => {
    if (FORCED_SUN || !isSunny) return;
    const check = () => {
      const now = sunHeight(lat, lon);
      const share = Math.round(now.share * 50) / 50;
      setSun((was) =>
        was.share === share && was.rising === now.rising ? was : { share, rising: now.rising },
      );
    };
    check();
    const id = setInterval(check, 60 * 1000);
    return () => clearInterval(id);
  }, [lat, lon, isSunny]);
  const look = useMemo(() => sunLook(sun), [sun]);

  // The same call, handed to this side's glass panes: while rain or drizzle
  // falls they collect drops (components/GlassDrops), and dry off after.
  useEffect(() => {
    // Not before the symbol has answered: the nowcast can land first, and
    // on its own it calls snow rain — drops would be seeded onto the glass
    // for the moment it takes the symbol to say snow.
    const level = !symbolKnown
      ? "none"
      : shown === "drizzle"
        ? "drizzle"
        : isRainy
          ? "rain"
          : "none";
    setGlassRain(side, level, isQuiet);
  }, [side, shown, isRainy, isQuiet, symbolKnown]);
  useEffect(() => () => setGlassRain(side, "none"), [side]);

  // And to the weather now on this side, for its big 雨 / 雪 (lib/falling.ts).
  // The same wait for the symbol, or the first moments of snow would say 雨.
  useEffect(() => {
    setFalling(
      side,
      !symbolKnown ? "none" : shown === "snow" ? "snow" : isRainy ? "rain" : "none",
    );
  }, [side, shown, isRainy, symbolKnown]);
  useEffect(() => () => setFalling(side, "none"), [side]);

  // The soft cloud's back goes in the clock's pane, behind the time; the
  // cartoon cloud is all in front.
  const slot = useClockPane(side, isRainy && soft);
  // Both halves start their sway at the place the wall clock gives it, so
  // they are in step whenever each of them is put up. Set again when the
  // quiet hours end, as the sway starts again then.
  const inStep = useCallback(
    (cloud: HTMLDivElement | null) => {
      if (cloud) cloud.style.animationDelay = `-${Date.now() % DRIFT_ROUND}ms`;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isQuiet],
  );

  if (shown === "none") return null;

  const staticCls = isQuiet ? " we-static" : "";
  return (
    <>
    <div
      className={`weather-effect we-side-${side} we-${shown}${!isDay ? " we-night" : ""}${staticCls}`}
      style={isSunny ? look.vars : undefined}
      aria-hidden="true"
    >
      {shown === "snow" &&
        flakes.map((f, i) => (
          <span
            key={i}
            className="we-flake"
            style={
              {
                left: `${f.left}%`,
                fontSize: `${f.size}px`,
                opacity: f.opacity,
                "--we-fall": `${f.fall}s`,
                "--we-fall-delay": `${f.fallDelay}s`,
                "--we-wander": `${f.wander}s`,
                "--we-wander-delay": `${f.wanderDelay}s`,
                "--we-drift": `${f.drift}px`,
                // The stops of its wander: --wx1…5, --wy1…5, --wr1…5.
                ...Object.fromEntries(
                  f.stops.flatMap((p, k) => [
                    [`--wx${k + 1}`, `${p.x.toFixed(1)}px`],
                    [`--wy${k + 1}`, `${p.y.toFixed(1)}px`],
                    [`--wr${k + 1}`, `${p.r.toFixed(0)}deg`],
                  ]),
                ),
              } as CSSProperties
            }
          >
            ❄
          </span>
        ))}
      {isSunny && (
        // Sun burst: glowing core plus a fan of rays.
        <div className="we-sun-group">
          <div className="we-sun" />
          {rays.map((r, i) => (
            <span
              key={i}
              className="we-ray"
              style={{
                transform: `rotate(${r.angle}deg)`,
                width: `${r.width}px`,
                marginLeft: `${r.marginLeft}px`,
                height: `${(r.height * look.rays).toFixed(1)}vh`,
              }}
            />
          ))}
        </div>
      )}
      {isRainy && (
        <div className="we-cloud" ref={inStep}>
          {/* Rain from the cloud's underside, drawn before the cloud SVG. */}
          {drops.map((d, i) => (
            <span
              key={`c${i}`}
              className="we-cloud-drop"
              style={{
                left: `${d.left}%`,
                top: `${d.top}%`,
                animationDelay: `${d.delay}s`,
                animationDuration: `${d.duration}s`,
                height: `${d.height}px`,
                opacity: d.opacity,
              }}
            />
          ))}
          {/* Fat droplets clinging to the cloud before dripping off. Not in
              drizzle: nothing that heavy forms. */}
          {!fine && hangs.map((h, i) => (
            <span
              key={`h${i}`}
              className="we-cloud-hang"
              style={{
                left: `${h.left}%`,
                top: `${h.top}%`,
                animationDelay: `${h.delay}s`,
                animationDuration: `${h.duration}s`,
              }}
            />
          ))}
          {soft ? (
            <RainCloud side={side} layer={slot ? "front" : "whole"} />
          ) : (
            <CartoonCloud side={side} />
          )}
        </div>
      )}
    </div>
      {/* The back of the cloud, in the clock's pane (useClockPane): the same
          strip again, laid over the screen from in there. */}
      {isRainy &&
        slot &&
        createPortal(
          <div className="we-back-layer" style={slot.style} aria-hidden="true">
            <div
              className={`weather-effect we-back we-side-${side}${!isDay ? " we-night" : ""}${staticCls}`}
            >
              <div className="we-cloud" ref={inStep}>
                <RainCloud side={side} layer="back" />
              </div>
            </div>
          </div>,
          slot.pane,
        )}
      {/* Lens-flare orbs in a separate full-screen layer, not the clipped
          strip, so they can streak toward the centre. */}
      {isSunny && (
        <div
          className={`we-flare-layer we-flare-${side}${staticCls}`}
          style={{ "--sun-level": look.level } as CSSProperties}
          aria-hidden="true"
        >
          <span className="we-flare we-flare-1" />
          <span className="we-flare we-flare-2" />
          <span className="we-flare we-flare-3" />
          <span className="we-flare we-flare-4" />
          <span className="we-flare we-flare-5" />
          <span className="we-flare we-flare-6" />
          <span className="we-flare we-flare-7" />
          <span className="we-flare we-flare-8" />
        </div>
      )}
    </>
  );
}

/**
 * The rain cloud as it first was, and still is by default (`cloud` in
 * config/modules/norwayWeatherEffect.ts and chinaWeatherEffect.ts): two
 * flat blue lobes, a small one at the
 * lower left, over the clock. Inline SVG — no asset needed.
 */
function CartoonCloud({ side }: { side: string }) {
  // Names of their own on each side, as in RainCloud: both sides' clouds
  // share one page, where an id names the first element that has it.
  const id = (part: string) => `we-cartoon-${side}-${part}`;
  return (
    <svg
      className="we-cloud-svg we-cloud-cartoon"
      viewBox="0 0 210 150"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id("fill")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eaf1f9" />
          <stop offset="0.55" stopColor="#a9c6e0" />
          <stop offset="1" stopColor="#6fa5cf" />
        </linearGradient>
        <path
          id={id("lobe")}
          d="M40,78 C22,78 8,65 8,48 C8,34 18,24 32,23 C35,9 51,1 66,7 C75,-5 98,-5 107,8 C129,3 149,18 146,40 C160,45 164,64 151,77 C144,84 133,82 121,82 Z"
        />
      </defs>
      {/* No outline — a CSS blur feathers the edges. */}
      {/* small companion cloud, lower-left */}
      <use
        href={`#${id("lobe")}`}
        transform="translate(2 58) scale(0.62)"
        fill={`url(#${id("fill")})`}
      />
      {/* main cloud */}
      <use
        href={`#${id("lobe")}`}
        transform="translate(46 6)"
        fill={`url(#${id("fill")})`}
      />
    </svg>
  );
}

/** One puff of cloud: its centre and radius, in the drawing's units. */
type Puff = readonly [cx: number, cy: number, r: number];
/** A patch of shade: centre, radii, colour and strength. */
type Shade = readonly [cx: number, cy: number, rx: number, ry: number, fill: string, opacity: number];

// One cloud: a heap of puffs standing on a row of them along a flat base.
// Uneven on purpose — no two the same size, none in a neat row — so that the
// outline has no pattern to it once the noise has pulled it about.
const HEAP: Puff[] = [
  [58, 30, 19],
  [84, 22, 24],
  [108, 31, 20],
  [70, 42, 22],
  [100, 44, 22],
  [126, 48, 15],
  [42, 48, 16],
];
// The base's puffs rise to different heights: level, their white tops made
// one bright stripe across the cloud, in front of the heap's shaded foot.
const BASE: Puff[] = [
  [30, 66, 15],
  [50, 59, 21],
  [77, 64, 17],
  [103, 56, 25],
  [130, 64, 17],
  [146, 69, 12],
];
// Shade in the heap: under and to the right of each billow, away from the
// light, which is what gives the white mass its volume.
const HEAP_SHADE: Shade[] = [
  [100, 51, 24, 6, "#8b9cb0", 0.3],
  [60, 50, 14, 5, "#8b9cb0", 0.26],
  [104, 30, 12, 7, "#a3b1c2", 0.3],
  [76, 36, 10, 6, "#a3b1c2", 0.22],
  [126, 52, 10, 6, "#8b9cb0", 0.35],
];
// The underside: grey-blue along the base, darker towards the middle of it,
// where the rain is.
const BASE_SHADE: Shade[] = [
  [77, 57, 11, 5, "#a3b1c2", 0.3],
  [88, 71, 58, 10, "#8193a8", 0.62],
  [126, 66, 20, 7, "#8b9cb0", 0.4],
  [86, 77, 44, 6, "#566880", 0.5],
];

/**
 * The soft rain cloud (`cloud: "soft"`), drawn to look like one (inline SVG —
 * no asset needed), with a
 * smaller companion at its lower left, in two layers that the clock stands
 * between, so the cloud passes through the time rather than lying on it:
 *   "back"   the main cloud's heap, inside the clock's pane (useClockPane):
 *            on the glass, behind the time;
 *   "front"  the main cloud's base and the whole companion, over the clock,
 *            crossing the date and casting a soft shadow on it.
 * The two are drawn in the same units with the same noise, so the halves
 * meet exactly where they overlap. "whole" is both in one, in front, for a
 * side with no clock pane to put the back in.
 *
 * A cloud is two soft masses, each blurred and then torn by the same noise,
 * as cotton is: the white body, and over it the grey-blue of its shaded
 * sides and its underside. The light is on the cloud as a whole — white
 * above, darker below — not on each puff: shaded one by one, as balls, the
 * puffs made a pattern of bubbles that no cloud has.
 *
 * The filters are inside the SVG and the drawing never changes, so it is
 * rasterised once; the cloud's drift is a transform on the parent and only
 * moves the finished picture (see .we-cloud in weather-effect.css).
 *
 * The clouds stand where the cartoon ones did — the same box, the bases on
 * the same lines — because the drops and the hanging droplets are placed by
 * those lines (`top` in `drops` and `hangs`).
 */
function RainCloud({
  side,
  layer,
}: {
  side: string;
  layer: "back" | "front" | "whole";
}) {
  // Names of their own for each side and layer: all the drawings share one
  // page, where an id names the FIRST element that has it, so with shared
  // names one would be drawn from another's parts — and come out bare
  // whenever that other is not there.
  const id = (part: string) => `we-cloud-${side}-${layer}-${part}`;

  // A soft mass torn by noise: blurred first, so that it is the soft edge
  // that the noise pulls about. The same noise for the body and its shade,
  // which therefore keep to each other.
  const torn = (name: string, blur: number) => (
    <filter
      id={id(name)}
      x="-30%"
      y="-30%"
      width="160%"
      height="190%"
      colorInterpolationFilters="sRGB"
    >
      <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="soft" />
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.032"
        numOctaves="4"
        seed="7"
        result="noise"
      />
      <feDisplacementMap
        in="soft"
        in2="noise"
        scale="16"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
  );

  // One cloud: its white body, then its shade.
  const cloud = (puffs: Puff[], base: boolean, shade: Shade[], at: string) => (
    <g transform={at}>
      <g filter={`url(#${id("body")})`} fill={`url(#${id("white")})`}>
        {base && <rect x="26" y="60" width="124" height="22" rx="11" />}
        {puffs.map(([cx, cy, r]) => (
          <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={r} />
        ))}
      </g>
      <g filter={`url(#${id("shade")})`}>
        {shade.map(([cx, cy, rx, ry, fill, opacity]) => (
          <ellipse
            key={`${cx},${cy}`}
            cx={cx}
            cy={cy}
            rx={rx}
            ry={ry}
            fill={fill}
            opacity={opacity}
          />
        ))}
      </g>
    </g>
  );

  return (
    <svg
      className="we-cloud-svg"
      viewBox="0 0 210 150"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        {/* White, a little less so towards the base, in the cloud's own
            units so that it runs down all of it once. */}
        <linearGradient
          id={id("white")}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2="86"
        >
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#f1f4f8" />
          <stop offset="1" stopColor="#cfd8e1" />
        </linearGradient>
        {torn("body", 1.4)}
        {torn("shade", 2.6)}
        {/* In front, a shadow on what it passes over: the date under it is
            what shows that it is in front. */}
        <filter id={id("cast")} x="-20%" y="-20%" width="140%" height="170%">
          <feDropShadow
            dx="2"
            dy="6"
            stdDeviation="4"
            floodColor="#08121d"
            floodOpacity="0.35"
          />
        </filter>
      </defs>
      {/* The main cloud's heap. */}
      {layer !== "front" && cloud(HEAP, false, HEAP_SHADE, "translate(46 6)")}
      {layer !== "back" && (
        <g filter={`url(#${id("cast")})`}>
          {/* The small companion, lower left, all of it. */}
          {cloud(
            [...HEAP, ...BASE],
            true,
            [...HEAP_SHADE, ...BASE_SHADE],
            "translate(2 58) scale(0.62)",
          )}
          {/* The main cloud's base, over the foot of its heap. */}
          {cloud(BASE, true, BASE_SHADE, "translate(46 6)")}
        </g>
      )}
    </svg>
  );
}
