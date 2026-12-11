import { useEffect, useState } from "react";
import { fetchNowcast, type Nowcast } from "../lib/weather";
import type { PrecipNowcastConfig } from "../types";

interface Props {
  config: PrecipNowcastConfig;
}

const DEFAULTS = {
  /** MET refreshes the radar nowcast every 5 min; faster gains nothing. */
  updateInterval: 5 * 60 * 1000,
  windowMinutes: 90,
};

// Intensity bands (mm/h) and the height each sits at in the plot. The axis is
// compressed across these stops rather than linear, so drizzle doesn't read as
// a flat baseline. `drop` is the droplet width marking the level in the key.
const BANDS = [
  { rate: 0.5, label: "lett", at: 0.34, drop: 5 },
  { rate: 2.5, label: "moderat", at: 0.64, drop: 7 },
  { rate: 7.6, label: "kraftig", at: 0.94, drop: 9 },
];

/** A teardrop, sized to its intensity band. */
function Drop({ size }: { size: number }) {
  return (
    <svg
      className="nowcast-drop"
      width={size}
      height={size * 1.3}
      viewBox="0 0 10 13"
      aria-hidden="true"
    >
      <path d="M5 0.5 C7.4 4.3 9 6.3 9 8.3 A4 4 0 0 1 1 8.3 C1 6.3 2.6 4.3 5 0.5 Z" />
    </svg>
  );
}

/** Intensity (mm/h) → 0–1 height fraction across the band stops. */
function heightFor(rate: number): number {
  if (rate <= 0) return 0;
  const stops = [{ rate: 0, at: 0 }, ...BANDS];
  for (let i = 1; i < stops.length; i += 1) {
    const lo = stops[i - 1];
    const hi = stops[i];
    if (rate <= hi.rate) {
      const t = (rate - lo.rate) / (hi.rate - lo.rate);
      return lo.at + t * (hi.at - lo.at);
    }
  }
  // Headroom above "kraftig" so a downpour doesn't clip flat at the ceiling.
  const top = stops[stops.length - 1];
  return Math.min(1, top.at + (1 - top.at) * Math.min(1, (rate - top.rate) / top.rate));
}

// The plot's own coordinate space, stretched to the module's width by the
// viewBox — only the stroke must stay put (see vector-effect below).
const W = 200;
const H = 70;

/**
 * A smooth path through the samples, as the body of an SVG path (no "M").
 * Monotone cubic (Fritsch–Carlson): a plain spline would overshoot a peak and
 * invent dips below zero.
 */
function smoothPath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n < 2) return pts.map((p) => `${p.x},${p.y}`).join(" L ");

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i];
  }

  // Tangent at each sample: zero where the series turns, so extremes stay.
  const m: number[] = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (slope[i - 1] * slope[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }

  let d = `${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const c1 = { x: pts[i].x + dx[i] / 3, y: pts[i].y + (m[i] * dx[i]) / 3 };
    const c2 = {
      x: pts[i + 1].x - dx[i] / 3,
      y: pts[i + 1].y - (m[i + 1] * dx[i]) / 3,
    };
    d += ` C ${c1.x},${c1.y} ${c2.x},${c2.y} ${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}

// No translation layer in the app: the module carries its own words, picked by
// the `lang` config. Falls back to Norwegian.
const TEXT = {
  nb: {
    now: "Nå",
    axisEnd: (n: number) => `${n} min`,
    unit: "mm/t",
    decimal: ",",
    summary: (n: number, v: string) =>
      `Nedbør neste ${n} minutter, kraftigst ${v} millimeter per time`,
  },
  "zh-cn": {
    now: "现在",
    axisEnd: (n: number) => `${n} 分钟`,
    unit: "毫米/小时",
    decimal: ".",
    summary: (n: number, v: string) =>
      `未来 ${n} 分钟降水，最强 ${v} 毫米/小时`,
  },
} as const;

type Lang = keyof typeof TEXT;
const textFor = (lang?: string) =>
  TEXT[(lang ?? "") as Lang] ?? TEXT.nb;

/** One decimal, in the language's decimal mark. */
const mmH = (v: number, decimal: string) => v.toFixed(1).replace(".", decimal);

/**
 * The next 90 minutes of precipitation as an area chart (MET radar, 5-minute
 * resolution). Renders nothing unless rain is coming.
 */
export default function PrecipNowcast({ config }: Props) {
  const c = { ...DEFAULTS, ...config };
  const t = textFor(c.lang);
  const [data, setData] = useState<Nowcast | null>(null);

  useEffect(() => {
    let running = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await fetchNowcast(c.lat, c.lon, c.windowMinutes);
        if (running) setData(next);
      } catch {
        /* keep whatever is on screen; the next poll may succeed */
      }
      if (running) timer = setTimeout(load, c.updateInterval);
    };
    load();
    return () => {
      running = false;
      if (timer) clearTimeout(timer);
    };
  }, [c.lat, c.lon, c.windowMinutes, c.updateInterval]);

  if (!data) return null;

  // Nothing coming: the whole strip goes and the modules below move up. A dry
  // window and a broken feed look identical.
  if (data.peak <= 0) return null;

  const x = (minutes: number) => (minutes / c.windowMinutes) * W;
  const y = (rate: number) => H - heightFor(rate) * H;
  const plotted = data.points.map((p) => ({ x: x(p.minutes), y: y(p.rate) }));
  const curve = smoothPath(plotted);
  const line = `M ${curve}`;
  // The fill is the same curve, closed down to the baseline at both ends.
  const area = `M ${plotted[0].x},${H} L ${curve} L ${
    plotted[plotted.length - 1].x
  },${H} Z`;

  // The heaviest moment carries the only number on the chart.
  const peakIndex = data.points.reduce(
    (best, p, i) => (p.rate > data.points[best].rate ? i : best),
    0,
  );
  const peak = data.points[peakIndex];
  const peakLeft = (peak.minutes / c.windowMinutes) * 100;
  const peakBottom = heightFor(peak.rate) * 100;
  // Keep the label inside the plot: inward near either end, below the marker
  // when the peak is close to the ceiling.
  const align = peakLeft > 72 ? "end" : peakLeft < 28 ? "start" : "mid";
  const peakClass = [
    "nowcast-peak",
    `nowcast-peak-${align}`,
    peakBottom > 72 && "nowcast-peak-below",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="nowcast">
      {/* Plot and droplet key side by side, so the peak marker's percentages
          stay relative to the plot alone. */}
      <div className="nowcast-plotrow">
      <div
        className="nowcast-chart"
        role="img"
        aria-label={t.summary(c.windowMinutes, mmH(data.peak, t.decimal))}
      >
        <svg
          className="nowcast-svg"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="nowcast-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--nowcast-fill-top)" />
              <stop offset="100%" stopColor="var(--nowcast-fill-bottom)" />
            </linearGradient>
          </defs>
          {/* Band gridlines, under the data. */}
          {BANDS.map((b) => (
            <line
              key={b.label}
              className="nowcast-band-line"
              x1="0"
              x2={W}
              y1={H - b.at * H}
              y2={H - b.at * H}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path className="nowcast-area" d={area} fill="url(#nowcast-fill)" />
          <path
            className="nowcast-line"
            d={line}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {/* Marker as DOM, not SVG text: the stretched plot squashes glyphs. */}
        <div
          className={peakClass}
          style={{ left: `${peakLeft}%`, bottom: `${peakBottom}%` }}
        >
          <span className="nowcast-peak-dot" />
          <span className="nowcast-peak-value xsmall">
            {mmH(peak.rate, t.decimal)} {t.unit}
          </span>
        </div>
      </div>
        {/* The scale, as one drop per band on its own gridline. */}
        <div className="nowcast-levels">
          {BANDS.map((b) => (
            <span key={b.label} style={{ bottom: `${b.at * 100}%` }}>
              <Drop size={b.drop} />
            </span>
          ))}
        </div>
      </div>
      <div className="nowcast-axis xsmall dimmed">
        <span>{t.now}</span>
        <span>30</span>
        <span>60</span>
        <span>{t.axisEnd(c.windowMinutes)}</span>
      </div>
    </div>
  );
}
