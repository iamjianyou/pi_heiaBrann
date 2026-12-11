import type { ModuleDefinition } from "../../types";

// ===== Bergen: forecast and 24-hour table (left column) =====
const norwayWeatherForecast: ModuleDefinition = {
  // Forecast and the 24-hour table share one slot, cross-fading (header
  // included) rather than stacking.
  module: "weather",
  position: "top_left",
  config: {
    lang: "nb",
    lat: 60.3553,
    lon: 5.2178,
    warmTemp: 18, // >18° orange, >20° red (Norway only)
    hotTemp: 20,
    rotateInterval: 12000,
    views: [
      {
        type: "forecast",
        header: "Bergen 🇳🇴",
        maxNumberOfDays: 10, // YR provides ~10 days
      },
      { type: "hourly", header: "Neste 24 timer ⏱️", maxNumberOfHours: 24 },
    ],
  },
};

export default norwayWeatherForecast;
