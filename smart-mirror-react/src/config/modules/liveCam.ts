import type { ModuleDefinition } from "../../types";

// ===== The live webcam on Fløyen (full screen, on a timer) =====
// Every 15 minutes, on the clock (:00, :15, :30, :45), the live view from
// Fløyen over Bergen fills the screen for 2 minutes behind the clock, the
// weather and the football panel, then fades back to black. Its name, the
// air temperature up there right now and the time sit at the foot of the
// screen — "● Direkte · Fløyen -2°C 13:05". The temperature is MET's
// nowcast at the camera's `lat`/`lon`, taken at its `altitude`.
// It starts buffering 20 s before each turn, and nothing runs in between:
// the stream is 1080p only (about 3.9 Mbit/s, some 60 MB a turn) and the
// Pi 3 decodes it in software, so it gets short turns rather than the
// whole day. Watch the Pi box's CPU and temperature while it plays; make
// `everyMs` longer or `showMs` shorter if the Pi struggles.
// It keeps out of the football: not while a match is live on the panel,
// nor at half-time. It rests through the low-activity windows too
// (switches.ts) — `alwaysOn: true` keeps it going there.
// The stream is the one bt.no plays at bt.no/vaer/i/wqBV1/floeyen. If BT
// ever moves it, the new address is in that page's source ("streamUrls").
// Same module as ../pi_nordboveien, where Ulriken takes turns with it.
const liveCam: ModuleDefinition = {
  module: "livecam",
  position: "fullscreen_below",
  config: {
    cameras: [
      {
        url: "https://stream1.vossaskyen.no/bt/Floyen_1.stream/playlist.m3u8",
        title: "Direkte · Fløyen",
        // The camera's spot (from BT's page), by Fløibanen's top at 320 m.
        lat: 60.3947,
        lon: 5.3428,
        altitude: 320,
      },
    ],
    timeZone: "Europe/Oslo",
    showMs: 2 * 60 * 1000,
    everyMs: 15 * 60 * 1000,
  },
};

export default liveCam;
