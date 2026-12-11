/**
 * "Rain (or snow) is falling on this side of the mirror."
 *
 * The rain cloud (modules/WeatherEffect.tsx) makes the call per side, the same
 * one that draws its cloud or flakes and wets the glass (lib/glassRain.ts):
 * the radar nowcast decides wet or dry, the hourly symbol decides snow. It
 * publishes it here, and the weather now (modules/weatherView/Current.tsx)
 * writes a big 雨 or 雪 under the place name while it holds, so the word
 * never disagrees with the cloud beside it.
 *
 * Keyed by side, as the glass drops are: Bergen on the left, Wenzhou on the
 * right.
 */
import { useSyncExternalStore } from "react";
import { createKeyedStore } from "./store";
import type { GlassSide } from "./glassRain";

/** Drizzle and thunder count as rain; sleet comes through as snow. */
export type Falling = "rain" | "snow" | "none";

const falling = createKeyedStore<Falling>("none");

/** `?falling=rain` or `?falling=snow` shows it on both sides whatever the
 *  weather, to check the look without waiting for a shower. */
const FORCED: Falling | null = (() => {
  const asked = new URLSearchParams(window.location.search).get("falling");
  return asked === "rain" || asked === "snow" ? asked : null;
})();

export function setFalling(side: GlassSide, value: Falling): void {
  falling.set(side, value);
}

/** What is falling on one side, re-rendering the caller when it changes. */
export function useFalling(side: GlassSide): Falling {
  const value = useSyncExternalStore(
    (listener) => falling.subscribe(side, listener),
    () => falling.get(side),
  );
  return FORCED ?? value;
}
