/**
 * "It is raining on this side of the mirror."
 *
 * The rain cloud (WeatherEffect) already decides, per side, whether rain or
 * drizzle is falling — the radar nowcast first, the hourly symbol where no
 * nowcast reaches. It publishes that here, and the glass panes of that side's
 * column (components/GlassPane with `rain`, drawn by components/GlassDrops)
 * collect water drops while it holds: Bergen's rain on the left column,
 * Wenzhou's on the right.
 *
 * A module-level store, like the globe's and the webcam's flags: the cloud is
 * in a full-screen region and the panes in the side columns, with nothing but
 * the whole mirror above them both.
 */
import { useSyncExternalStore } from "react";

export type GlassRainLevel = "none" | "drizzle" | "rain";
export type GlassSide = "left" | "right";

export interface GlassRain {
  level: GlassRainLevel;
  /** Quiet hours: the drops stay where they are, nothing animates. */
  still: boolean;
}

const DRY: GlassRain = { level: "none", still: false };
const state: Record<GlassSide, GlassRain> = { left: DRY, right: DRY };
const listeners = new Set<() => void>();

export function setGlassRain(
  side: GlassSide,
  level: GlassRainLevel,
  still = false,
): void {
  const now = state[side];
  if (now.level === level && now.still === still) return;
  state[side] = { level, still };
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The rain on one side, re-rendering the caller when it changes. */
export function useGlassRain(side: GlassSide): GlassRain {
  return useSyncExternalStore(subscribe, () => state[side]);
}
