import type { AppConfig, ModuleName } from "../types";
import christmas from "./modules/christmas";
import earthGlobe from "./modules/earthGlobe";
import eliteserien from "./modules/eliteserien";
import fireplace from "./modules/fireplace";
import liveCam from "./modules/liveCam";
import norwayClock from "./modules/norwayClock";
import norwayWeatherNow from "./modules/norwayWeatherNow";
import norwayRainNowcast from "./modules/norwayRainNowcast";
import norwayWeatherForecast from "./modules/norwayWeatherForecast";
import norwayWeatherEffect from "./modules/norwayWeatherEffect";
import photos from "./modules/photos";
import systemInfo from "./modules/systemInfo";
import { LOW_ACTIVITY, SHOW, SLEEP, WEATHER_FROM } from "./switches";

// The Heia Brann mirror: the football panel in the middle and Bergen's
// clock and weather down the left, with the Pi box at its foot, over the
// Earth globe and the Fløyen webcam by turns. It is a trimmed copy of
// ../pi_nordboveien, so a module from there comes back by copying its
// component, its config file and its stylesheet, then listing it below and in
// MODULES (components/Module.tsx).
//
// The day-to-day switches (the night sleep, the low-activity hours) are in
// ./switches.ts. Each module's own settings live in its file under ./modules.
// Within a region the modules stack in the order of the list below.
const config: AppConfig = {
  // ===== Global settings (overview) =====
  language: "nb",
  locale: "nb-NO",
  timeFormat: 24,
  units: "metric",
  logLevel: ["INFO", "LOG", "WARN", "ERROR"],

  // ===== When the mirror is asleep, and when it idles: ./switches.ts =====
  settings: {
    sleep: SLEEP,
    lowActivity: LOW_ACTIVITY,
  },

  modules: [
    // ===== Background, back to front: each draws over the last =====
    // The Earth globe, about 5 minutes, then 5 minutes away: the Fløyen
    // webcam fills them (Ulriken off; its `showMs`).
    earthGlobe,
    liveCam,
    // ===== Football (top centre) =====
    eliteserien,
    // ===== LEFT: Bergen clock and weather =====
    norwayClock,
    norwayWeatherNow,
    norwayRainNowcast,
    norwayWeatherForecast,
    // Over the column, full height: the rain cloud, snow or sun over Bergen
    // now, and the drops on the glass.
    norwayWeatherEffect,
    // ===== BOTTOM LEFT: the Pi's health, at the foot of the column =====
    systemInfo,
  ],
};

// `SHOW` in ./switches.ts: the whole mirror, or one thing alone.
if (SHOW === "fireplace") {
  // Just the fire: it is in no other mode, so it is not in the list above.
  config.modules = [fireplace];
} else if (SHOW === "globe") {
  // Just the globe: hiddenMs 0 keeps it up, so it never steps aside, and on
  // through the low-activity windows.
  config.modules = config.modules
    .filter((m) => m.module === "earthglobe" && !m.disabled)
    .map((m) => ({ ...m, config: { ...m.config, hiddenMs: 0, alwaysOn: true } }));
} else if (SHOW === "photos") {
  // Just the photos of one album in src/assets/photos (./modules/photos.ts),
  // one fading into the next: no timer (`everyMs`), so non-stop.
  config.modules = [{ ...photos, config: { ...photos.config, everyMs: undefined } }];
} else if (SHOW === "webcam") {
  // Just the webcam: no globe and no timer (`everyMs`), so it plays
  // non-stop, and on through the low-activity windows.
  config.modules = config.modules
    .filter((m) => m.module === "livecam" && !m.disabled)
    .map((m) => ({
      ...m,
      config: { ...m.config, everyMs: undefined, alwaysOn: true },
    }));
} else if (SHOW === "fireplace+webcam" || SHOW === "fireplace+webcam+photos") {
  // The fire, and the webcam over it on its own timer (`everyMs`), on
  // through the low-activity windows. The fire first, so the webcam stacks
  // on top of it; it pauses while the webcam covers it (Fireplace).
  // The clock and the weather down the left, and the rain cloud over them
  // (the weather effect), come with the webcam only (`onlyWithWebcam`):
  // never over the fire. No globe: the webcam keeps its
  // own timer (`everyMs`).
  // With "+photos", the photos come over the fire on their own timer too,
  // between the webcam's turns (./modules/photos.ts), and the fire pauses
  // under them as well.
  const withWebcam: readonly ModuleName[] = ["clock", "weather", "precipnowcast", "weathereffect"];
  config.modules = [
    fireplace,
    ...(SHOW === "fireplace+webcam+photos" ? [photos] : []),
    ...config.modules
      .filter((m) => !m.disabled && (m.module === "livecam" || withWebcam.includes(m.module)))
      .map((m) =>
        m.module === "livecam"
          ? { ...m, config: { ...m.config, alwaysOn: true } }
          : { ...m, onlyWithWebcam: true },
      ),
  ];
} else if (SHOW === "weather+webcam") {
  // Black, with the clock and the weather down the left the whole time and
  // the rain cloud over them (the weather effect) — from `WEATHER_FROM`
  // (./switches.ts) on, off until then — and the webcam behind them on its
  // own timer (`everyMs`), on through the low-activity windows. No fire, no
  // football panel, no Pi box. The Christmas tree comes below.
  const column: readonly ModuleName[] = ["clock", "weather", "precipnowcast", "weathereffect"];
  config.modules = config.modules
    .filter((m) => !m.disabled && (m.module === "livecam" || column.includes(m.module)))
    .map((m) =>
      m.module === "livecam"
        ? { ...m, config: { ...m.config, alwaysOn: true } }
        : WEATHER_FROM
          ? { ...m, showFrom: WEATHER_FROM }
          : m,
    );
}

// The Christmas greeting (bottom right, in December: ./modules/christmas.ts)
// in every mode but "photos" and "globe": beside the football panel (over
// the globe too), over the fire and the webcam, and on the black of
// "weather+webcam". Not over the photos, which
// have their own greetings and trees and people right across them: it fades
// out while they take their turn in "fireplace+webcam+photos"
// (Christmas.tsx). Nor in "globe", which is the Earth by itself.
if (SHOW !== "photos" && SHOW !== "globe") config.modules = [...config.modules, christmas];

export default config;
