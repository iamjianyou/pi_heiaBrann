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
    // Above the days: today's 08:00–16:00, hour by hour ("I dag 08:00 –
    // 16:00"; after 16:00 tomorrow's), and the 24-hour table picks those
    // hours out as one band.
    coreHours: [8, 16],
  },
};

export default norwayWeatherForecast;
