import type { ModuleDefinition } from "../../types";

// ===== Bergen: weather now (left column) =====
const norwayWeatherNow: ModuleDefinition = {
  module: "weather",
  position: "top_left",
  config: {
    type: "current",
    // A quiet line under the temperature saying whose weather it is.
    label: "Bergen",
    // No big "Regn" / "Snø" under the temperature while it rains or snows
    // here; Wenzhou's side keeps its 雨 / 雪.
    fallingWord: false,
    lang: "nb",
    lat: 60.3553,
    lon: 5.2178,
    warmTemp: 18, // >18° orange, >20° red (Norway only)
    hotTemp: 20,
    // Strong wind: the wind ring turns amber from 8 m/s (a fresh breeze) and
    // red from 11 (a strong breeze), as on the Wenzhou mirror. Add `gust`
    // limits beside `wind` to count the gusts on their own too.
    windWarning: {
      careful: { wind: 8 },
      danger: { wind: 11 },
    },
  },
};

export default norwayWeatherNow;
