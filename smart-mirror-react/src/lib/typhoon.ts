// Tropical cyclones from the JMA (RSMC Tokyo), the warning centre for the
// western North Pacific. Via the Vite `/api-jma` proxy; no API key.
//
//   active storms:  /bosai/typhoon/data/targetTc.json
//   one storm:      /bosai/typhoon/data/<id>/specifications.json  (intensity, position)
//                   /bosai/typhoon/data/<id>/forecast.json        (12/24/48 h centres)
//
// Positions are [lat, lon] in degrees; distances are great-circle from the
// watched location, taken from the forecast track.

import { createKeyedStore, createStore } from "./store";

const BASE = "/api-jma/bosai/typhoon/data";

/** JMA intensity classes, strongest first. */
export type TyphoonCategory = "TY" | "STS" | "TS" | "TD";

export interface TyphoonPoint {
  /** Hours ahead of the analysis: 0 = now, then 12 / 24 / 48. */
  hours: number;
  lat: number;
  lon: number;
  /** Great-circle distance from the watched location, km. */
  distanceKm: number;
  /** JMA 70% probability-circle radius at this forecast hour, metres. */
  radiusM?: number;
}

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Typhoon {
  id: string;
  /** Romanised international name, e.g. "Dolphin". */
  name: string;
  category: TyphoonCategory;
  lat: number;
  lon: number;
  /** Distance from the watched location right now, km. */
  distanceKm: number;
  /** Compass sector the storm lies in, seen from the location ("SE" …). */
  bearing: string;
  /** Compass sector the storm is travelling towards, from its forecast track. */
  heading: string | null;
  /** Sustained wind near the centre, m/s, and the gust figure. */
  windMs: number | null;
  gustMs: number | null;
  /** Central pressure, hPa. */
  pressureHpa: number | null;
  /** Forward speed, km/h. */
  speedKmh: number | null;
  /** Now plus the forecast centres, each with its distance. */
  track: TyphoonPoint[];
  /** Observed centres up to now (JMA `track.preTyphoon` + `track.typhoon`),
   *  thinned for map drawing. */
  pastTrack: LatLon[];
  /** The nearest the track comes to the location, and when. */
  closest: TyphoonPoint;
}

// ---- Nearby-storm flag ----
// Coordinate-keyed store, so the weather module can react to JMA results
// without a second set of requests.
const nearby = createKeyedStore<boolean>(false);
const locationKey = (lat: number, lon: number) => `${lat.toFixed(4)},${lon.toFixed(4)}`;

export function hasNearbyTyphoon(lat: number, lon: number): boolean {
  return nearby.get(locationKey(lat, lon));
}

export function setNearbyTyphoon(lat: number, lon: number, active: boolean): void {
  nearby.set(locationKey(lat, lon), active);
}

export function subscribeNearbyTyphoon(
  lat: number,
  lon: number,
  listener: () => void,
): () => void {
  return nearby.subscribe(locationKey(lat, lon), listener);
}

// ---- Local wind ----
// Published by the weather module (MET), not JMA's storm-centre wind, so the
// typhoon feature can require actual local impact without a duplicate fetch.
const localWind = createKeyedStore<number | null>(null);

export function getLocalWindMs(lat: number, lon: number): number | null {
  return localWind.get(locationKey(lat, lon));
}

export function setLocalWindMs(
  lat: number,
  lon: number,
  windMs: number | null,
): void {
  localWind.set(locationKey(lat, lon), windMs);
}

export function subscribeLocalWind(
  lat: number,
  lon: number,
  listener: () => void,
): () => void {
  return localWind.subscribe(locationKey(lat, lon), listener);
}

// ---- Storm backdrop ----
// Full-screen wind backdrop while a storm affects the watched place; the photo
// slideshow and the column map both watch this flag.
const backdrop = createStore(false);

export function isTyphoonBackdropActive(): boolean {
  return backdrop.get();
}

export function setTyphoonBackdrop(active: boolean): void {
  backdrop.set(active);
}

export function subscribeTyphoonBackdrop(listener: () => void): () => void {
  return backdrop.subscribe(listener);
}

const EARTH_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance between two coordinates, km. */
export function distanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Initial bearing from one point to another, as an 8-point compass sector. */
export function bearingSector(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): string {
  const dLon = rad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(rad(lat2));
  const x =
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
    Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(dLon);
  const brg = (deg(Math.atan2(y, x)) + 360) % 360;
  return COMPASS[Math.round(brg / 45) % 8];
}

// ---- Feed shapes (only the fields used) ----

interface TargetTc {
  tropicalCyclone?: string;
  category?: string;
}
interface SpecPart {
  part?: string | { en?: string };
  name?: { en?: string };
  category?: { en?: string };
  maximumWind?: {
    sustained?: Record<string, string>;
    gust?: Record<string, string>;
  };
  position?: { deg?: number[] };
  speed?: Record<string, string>;
  pressure?: string;
}
interface ForecastPart {
  part?: string | { en?: string };
  name?: { en?: string };
  advancedHours?: number;
  center?: number[];
  track?: {
    preTyphoon?: number[][];
    typhoon?: number[][];
  };
  probabilityCircle?: { radius?: number };
}

/** Thin a track to ~maxPoints (every Nth sample, ends always kept). */
function thinTrack(points: LatLon[], maxPoints = 48): LatLon[] {
  if (points.length <= maxPoints) return points;
  const step = Math.ceil(points.length / maxPoints);
  const out: LatLon[] = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i]);
  const last = points[points.length - 1];
  const end = out[out.length - 1];
  if (!end || end.lat !== last.lat || end.lon !== last.lon) out.push(last);
  return out;
}

function asLatLon(pair: number[] | undefined): LatLon | null {
  if (!pair || pair.length < 2) return null;
  const lat = pair[0];
  const lon = pair[1];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

/** JMA reports numbers as strings; anything unparsable becomes null. */
const num = (v: string | undefined): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const isCategory = (v: string): v is TyphoonCategory =>
  v === "TY" || v === "STS" || v === "TS" || v === "TD";

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`JMA HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Fraction of `withinKm` that counts as a threat, per JMA intensity class:
 * a typhoon drags gales hundreds of km out, a depression barely past its own
 * centre. `withinKm` is the radius for the strongest class.
 */
const THREAT_SCALE: Record<TyphoonCategory, number> = {
  TY: 1, // typhoon
  STS: 0.8, // severe tropical storm
  TS: 0.65, // tropical storm
  TD: 0.4, // tropical depression
};

/**
 * Whether a storm is likely to affect the watched place: its track comes
 * within the threat radius for its intensity (THREAT_SCALE), or the place sits
 * inside a JMA 70% probability circle. Only now and the forecast count.
 */
export function stormAffectsLocation(
  storm: Typhoon,
  withinKm: number,
): boolean {
  const threatKm = withinKm * THREAT_SCALE[storm.category];
  if (storm.closest.distanceKm <= threatKm) return true;
  return storm.track.some(
    (p) =>
      p.radiusM != null &&
      p.radiusM > 0 &&
      p.distanceKm * 1000 <= p.radiusM,
  );
}

/**
 * Every active cyclone within `withinKm` of the location — now or on its
 * 48-hour forecast track — nearest first. Empty is the normal answer.
 */
export async function fetchTyphoons(
  lat: number,
  lon: number,
  withinKm = 1500,
): Promise<Typhoon[]> {
  const active = await getJSON<TargetTc[]>(`${BASE}/targetTc.json`);
  const storms = await Promise.all(
    active.map(async (tc): Promise<Typhoon | null> => {
      const id = tc.tropicalCyclone;
      if (!id) return null;
      try {
        const [spec, forecast] = await Promise.all([
          getJSON<SpecPart[]>(`${BASE}/${id}/specifications.json`),
          getJSON<ForecastPart[]>(`${BASE}/${id}/forecast.json`),
        ]);
        const title =
          forecast.find((p) => p.part === "title") ??
          spec.find((p) => p.part === "title");
        const analysis = spec.find(
          (p) => typeof p.part === "object" && p.part?.en === "Analysis",
        );
        const fcAnalysis = forecast.find(
          (p) =>
            p.advancedHours === 0 ||
            (typeof p.part === "object" && p.part?.en === "Analysis"),
        );
        // Prefer the forecast feed's analysis centre (same file as the path).
        const here =
          asLatLon(fcAnalysis?.center) ??
          asLatLon(analysis?.position?.deg ?? undefined);
        if (!here) return null;

        const rawPast: LatLon[] = [];
        for (const pair of fcAnalysis?.track?.preTyphoon ?? []) {
          const p = asLatLon(pair);
          if (p) rawPast.push(p);
        }
        for (const pair of fcAnalysis?.track?.typhoon ?? []) {
          const p = asLatLon(pair);
          if (p) rawPast.push(p);
        }
        // "now" must be the last past point so the line meets the eye.
        const lastPast = rawPast[rawPast.length - 1];
        if (
          !lastPast ||
          lastPast.lat !== here.lat ||
          lastPast.lon !== here.lon
        ) {
          rawPast.push(here);
        }
        const pastTrack = thinTrack(rawPast);

        const track: TyphoonPoint[] = [
          {
            hours: 0,
            lat: here.lat,
            lon: here.lon,
            distanceKm: distanceKm(lat, lon, here.lat, here.lon),
          },
        ];
        for (const part of forecast) {
          const c = asLatLon(part.center);
          if (!c || !part.advancedHours) continue;
          track.push({
            hours: part.advancedHours,
            lat: c.lat,
            lon: c.lon,
            distanceKm: distanceKm(lat, lon, c.lat, c.lon),
            radiusM: part.probabilityCircle?.radius,
          });
        }
        track.sort((a, b) => a.hours - b.hours);

        const closest = track.reduce((best, p) =>
          p.distanceKm < best.distanceKm ? p : best,
        );
        if (closest.distanceKm > withinKm) return null;

        const cat = tc.category ?? analysis?.category?.en ?? "TD";
        // Heading from the track itself, not the feed's Japanese course word.
        const next = track.find((p) => p.hours > 0);
        return {
          id,
          name: title?.name?.en ?? id,
          category: isCategory(cat) ? cat : "TD",
          lat: here.lat,
          lon: here.lon,
          distanceKm: track[0].distanceKm,
          bearing: bearingSector(lat, lon, here.lat, here.lon),
          heading: next
            ? bearingSector(here.lat, here.lon, next.lat, next.lon)
            : null,
          windMs: num(analysis?.maximumWind?.sustained?.["m/s"]),
          gustMs: num(analysis?.maximumWind?.gust?.["m/s"]),
          pressureHpa: num(analysis?.pressure),
          speedKmh: num(analysis?.speed?.["km/h"]),
          track,
          pastTrack,
          closest,
        };
      } catch {
        return null; // one unreadable storm must not hide the others
      }
    }),
  );

  return storms
    .filter((s): s is Typhoon => s !== null)
    .sort((a, b) => a.closest.distanceKm - b.closest.distanceKm);
}
