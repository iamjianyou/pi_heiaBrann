import type { ModuleDefinition } from "../../types";

// ===== Weather effect: Bergen (full-height strip over the left column) =====
// What the sky over Bergen is doing, drawn over the clock and the weather:
// in rain a blue cloud drifts over the clock with the rain streaking down
// from it, and the glass panes collect drops (dry again after); drizzle is
// finer, snow floats down in flakes, and a sunny day has a sun burst whose
// colour and place follow the sun's height. Nothing on a dry grey day. The
// radar nowcast (the same as the 90-minute strip) decides whether it is
// falling now. `?weather=rain` (or drizzle, snow, sunny, partlycloudy,
// thunderstorm) forces a look to try it on a dry day.
// With SHOW "fireplace+webcam" it comes and goes with the clock and the
// weather, over the webcam only (../index.ts); with "weather+webcam" it is
// there the whole time, as they are.
// The rain cloud's look:
//   "cartoon"  the flat blue two-lobe cloud over the clock (current)
//   "soft"     a cotton-like grey-white cloud that passes through the
//              clock: behind the time, in front of the date
// Same module as ../pi_nordboveien, file for file (WeatherEffect.tsx,
// weatherEffect/, lib/sunHeight.ts, styles/modules/weather-effect.css).
const norwayWeatherEffect: ModuleDefinition = {
  module: "weathereffect",
  position: "fullscreen_above",
  config: { lat: 60.3553, lon: 5.2178, side: "left", cloud: "cartoon" }, // Bergen
};

export default norwayWeatherEffect;
