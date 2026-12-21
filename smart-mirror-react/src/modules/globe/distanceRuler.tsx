import { useSyncExternalStore, type CSSProperties, type Ref } from "react";
import { getPhotoStripTop, subscribePhotoStripTop } from "../../lib/photoStrip";
import { AU_KM, LY_KM } from "./flightPath";

// The ruler's size at 1080p, px; it scales with the screen's height (`--u`
// in styles/modules/earth-globe.css, where its layout is). Keep HEIGHT in
// step with `.earth-distance-ruler`'s height there: the flight's names keep
// clear of this box (distanceRulerBox).
const WIDTH = 720;
const HEIGHT = 138;
const WIDTH_VW = 86;
// The track under the distance: a shallow arc that echoes the planets'
// orbits, a chord across its box bowed up by SAG, its top at ARC_TOP. In
// the units of the track's own box, TRACK_W × TRACK_H (px at 1080p; the
// same shape as `.earth-distance-track` in earth-globe.css). Each part's
// name sits NAME_BELOW under the middle of its stretch, and GAP (a share
// of the arc) is left clear at each end of a stretch.
const TRACK_W = WIDTH;
const TRACK_H = 64;
const CHORD = TRACK_W - 20;
const SAG = 22;
const ARC_TOP = 14;
const RADIUS = (CHORD ** 2 / 4 + SAG ** 2) / (2 * SAG);
const HALF_ANGLE = Math.asin(CHORD / 2 / RADIUS);
const NAME_BELOW = 22;
const GAP = 0.006;
// From the foot of the screen, %; and the clear space, px, between the
// photo strip's top edge and the ruler while the strip runs along the foot.
const BOTTOM = 6;
const ABOVE_STRIP = 14;
const LOG_MIN = Math.log10(6300);
const LOG_MAX = Math.log10(100e9 * LY_KM);

// Each part of the trip gets the same length of the track, however many
// powers of ten it spans. The borders fall in the stretches the flight
// hurries through, between the lingers in OUT in flightPath.ts, so no linger
// straddles two.
const ZONES = [
  { name: "Jorda", from: LOG_MIN, color: "#66cfff" },
  { name: "Solsystemet", from: 7, color: "#ffe279" },
  { name: "Stjernene", from: 14, color: "#e1e9fa" },
  { name: "Melkeveien", from: 17.3, color: "#c5a5ff" },
  { name: "Galaksene", from: 18.8, color: "#f7a3d8" },
  { name: "Universet", from: 20.7, color: "#6de8b0" },
];

/** A point on the arc, t = 0 at its left end and 1 at its right, with the
 *  arc's outward (upward) normal there. */
function onArc(t: number): [x: number, y: number, nx: number, ny: number] {
  const a = HALF_ANGLE * (2 * t - 1);
  const nx = Math.sin(a);
  const ny = -Math.cos(a);
  return [TRACK_W / 2 + RADIUS * nx, ARC_TOP + RADIUS * (1 + ny), nx, ny];
}

const point = (t: number) =>
  onArc(t)
    .slice(0, 2)
    .map((v) => v.toFixed(1))
    .join(" ");
/** Each part's stretch of the arc, a short gap at either end. */
const STRETCHES = ZONES.map((_, i) => {
  const r = RADIUS.toFixed(1);
  return `M${point(i / ZONES.length + GAP)}A${r} ${r} 0 0 1 ${point((i + 1) / ZONES.length - GAP)}`;
});
/** Where each part's name stands, as shares of the track's box. */
const NAMES = ZONES.map((_, i) => {
  const [x, y, nx, ny] = onArc((i + 0.5) / ZONES.length);
  return { left: (x - nx * NAME_BELOW) / TRACK_W, top: (y - ny * NAME_BELOW) / TRACK_H };
});

/** Which part of the trip `log` (log10 km) is in, and how far through it,
 *  0 to 1. */
function placeOnTrack(log: number): [zone: number, within: number] {
  let zone = 0;
  while (zone < ZONES.length - 1 && log >= ZONES[zone + 1].from) zone += 1;
  const from = ZONES[zone].from;
  const to = zone < ZONES.length - 1 ? ZONES[zone + 1].from : LOG_MAX;
  return [zone, Math.max(0, Math.min(1, (log - from) / (to - from)))];
}

const format = new Intl.NumberFormat("nb-NO", { maximumSignificantDigits: 2 });

/** The number and its unit, apart, so the number can be the big one. */
function counted(count: number, singular: string, plural: string): [string, string] {
  const number = format.format(count);
  return [number, number === "1" ? singular : plural];
}

/** A distance as a number and a unit in words: "2,4" "millioner lysår". */
export function distanceParts(km: number): [number: string, unit: string] {
  const ly = km / LY_KM;
  if (ly >= 1e9) return counted(ly / 1e9, "milliard lysår", "milliarder lysår");
  if (ly >= 1e6) return counted(ly / 1e6, "million lysår", "millioner lysår");
  if (ly >= 1) return [format.format(ly), "lysår"];
  if (km >= AU_KM) return counted(km / AU_KM, "astronomisk enhet", "astronomiske enheter");
  if (km >= 1) return [format.format(km), "km"];
  return [format.format(km * 1000), "m"];
}

/** How far the ruler is lifted above its usual place, px: clear of the
 *  photo strip while that is on screen (`strip` is how far up it reaches,
 *  lib/photoStrip.ts), and not at all once it steps aside for the flight. */
function lift(h: number, strip: number): number {
  return strip > 0 ? Math.max(0, strip + ABOVE_STRIP - h * BOTTOM / 100) : 0;
}

/** Where the ruler is on a `w` × `h` screen, for the flight's names to keep
 *  clear of: [left, top, right, bottom], CSS px. */
export function distanceRulerBox(w: number, h: number): [number, number, number, number] {
  const u = h / 1080;
  const width = Math.min(w * WIDTH_VW / 100, WIDTH * u);
  const bottom = h * (1 - BOTTOM / 100) - lift(h, getPhotoStripTop());
  return [(w - width) / 2, bottom - HEIGHT * u, (w + width) / 2, bottom];
}

/** Moves the ruler along with the frame: the dot along the arc and the
 *  stretch it is in filling up to it, every frame; which stretch that is
 *  only when the dot crosses a border; and the distance at most four times
 *  a second, so its digits can be read during a fast zoom. */
export function updateDistanceRuler(ruler: HTMLElement) {
  const marker = ruler.querySelector<SVGGElement>(".earth-distance-marker");
  // A stretch's arc and its name, one class for both.
  const zones = [
    ...ruler.querySelectorAll<SVGGElement>(".earth-distance-zone"),
    ...ruler.querySelectorAll<HTMLElement>(".earth-distance-name"),
  ];
  const fills = [...ruler.querySelectorAll<SVGPathElement>(".earth-distance-fill")];
  const number = ruler.querySelector(".earth-distance-number");
  const unit = ruler.querySelector(".earth-distance-unit");
  let nextTextAt = -Infinity;
  let markerAt = "";
  let fillAt = "";
  let here = -1;
  return (km: number, at: number) => {
    if (!(km > 0) || !Number.isFinite(km)) return;
    const [zone, within] = placeOnTrack(Math.log10(km));
    if (zone !== here) {
      here = zone;
      zones.forEach((el, i) => {
        const k = i % ZONES.length;
        el.classList.toggle("earth-distance-past", k < zone);
        el.classList.toggle("earth-distance-here", k === zone);
      });
      // Only the stretch the trip is in fills by the frame; the ones behind
      // it are full and the ones ahead empty, by their class.
      fills.forEach((el) => el.style.removeProperty("stroke-dashoffset"));
      fillAt = "";
      marker?.style.setProperty("color", ZONES[zone].color);
    }
    // The fill's path is 1 long (pathLength), its dash 1 long too: moved
    // back by what is still to come, it shows what has been covered.
    const fill = (1 - within).toFixed(4);
    if (fill !== fillAt) {
      fillAt = fill;
      fills[zone]?.style.setProperty("stroke-dashoffset", fill);
    }
    const place = `translate(${point((zone + within) / ZONES.length)})`;
    if (place !== markerAt) {
      markerAt = place;
      marker?.setAttribute("transform", place);
    }
    if (at >= nextTextAt) {
      nextTextAt = at + 250;
      const [n, u] = distanceParts(km);
      if (number && number.textContent !== n) number.textContent = n;
      if (unit && unit.textContent !== u) unit.textContent = u;
    }
  };
}

/**
 * How far out the camera is, through the flight into space: the distance in
 * large figures, and under it the trip's six parts along a shallow arc, from
 * the Earth to the whole universe, each in its own colour and filled as far
 * as the flight has come, with a dot where it is now. The part it is in is
 * named in its colour.
 */
export function DistanceRuler({ rulerRef, on }: { rulerRef: Ref<HTMLDivElement>; on: boolean }) {
  const strip = useSyncExternalStore(subscribePhotoStripTop, getPhotoStripTop);
  return (
    <div
      ref={rulerRef}
      className={`earth-distance-ruler${on ? " earth-distance-ruler-on" : ""}`}
      style={{
        bottom: `${BOTTOM}%`,
        transform: `translate(-50%, ${-lift(window.innerHeight, strip)}px)`,
      }}
      aria-hidden="true"
    >
      <div className="earth-distance-readout">
        <span className="earth-distance-caption">Avstand fra jorda</span>
        <span className="earth-distance-value">
          <span className="earth-distance-approx">≈</span>
          <span className="earth-distance-number" />
          <span className="earth-distance-unit" />
        </span>
      </div>
      <div className="earth-distance-track">
        <svg viewBox={`0 0 ${TRACK_W} ${TRACK_H}`}>
          {ZONES.map((zone, i) => (
            <g
              key={zone.name}
              className="earth-distance-zone"
              style={{ "--zone": zone.color } as CSSProperties}
            >
              <path className="earth-distance-stretch" d={STRETCHES[i]} />
              <path className="earth-distance-fill" d={STRETCHES[i]} pathLength={1} />
            </g>
          ))}
          <g className="earth-distance-marker" transform={`translate(${point(0)})`}>
            <circle className="earth-distance-halo" r={11} />
            <circle className="earth-distance-ring" r={6.5} />
            <circle className="earth-distance-dot" r={4.5} />
          </g>
        </svg>
        {ZONES.map((zone, i) => (
          <div
            key={zone.name}
            className="earth-distance-name"
            style={
              {
                "--zone": zone.color,
                left: `${(NAMES[i].left * 100).toFixed(2)}%`,
                top: `${(NAMES[i].top * 100).toFixed(2)}%`,
              } as CSSProperties
            }
          >
            {zone.name}
          </div>
        ))}
      </div>
    </div>
  );
}
