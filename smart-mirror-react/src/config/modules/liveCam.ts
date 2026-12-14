import type { ModuleDefinition } from "../../types";

// ===== The live webcams on Fløyen and Ulriken (full screen, on a timer) =====
// Every 15 minutes, on the clock (:00, :15, :30, :45), a live view over
// Bergen fills the screen for 2 minutes behind the clock, the weather and
// the football panel, then fades back to black. The cameras take turns,
// one per slot of the clock: Fløyen at :00 and :30, Ulriken at :15 and :45
// (the slot's number from the epoch picks the camera, so the order below
// sets which is which). Its name, the air temperature up there right now
// and the time sit at the foot of the screen — "● Direkte · Ulriken -4°C
// 13:15". The temperature is MET's nowcast at the camera's `lat`/`lon`,
// taken at its `altitude`, so each top reads its own cold.
// It starts buffering 20 s before each turn, and nothing runs in between:
// the streams are 1080p only (Fløyen about 3.9 Mbit/s, some 60 MB a turn;
// Ulriken about 2.8 Mbit/s, some 40 MB) and the Pi 3 decodes them in
// software, so they get short turns rather than the whole day. Watch the
// Pi box's CPU and temperature while one plays; make `everyMs` longer or
// `showMs` shorter if the Pi struggles. With SHOW "webcam" (switches.ts)
// they play non-stop and swap every `showMs`.
// It keeps out of the football: not while a match is live on the panel,
// nor at half-time. It rests through the low-activity windows too
// (switches.ts) — `alwaysOn: true` keeps it going there.
// The streams are the ones bt.no plays at bt.no/vaer/i/wqBV1/floeyen and
// bt.no/vaer/i/4P4x6/ulriken. If BT ever moves one, the new address is in
// that page's source ("streamUrls"). Add more the same way, or comment one
// out to leave the other alone.
// Same module as ../pi_nordboveien.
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
      {
        url: "https://stream1.vossaskyen.no/bt/Ulriken_3.stream/playlist.m3u8",
        title: "Direkte · Ulriken",
        // The camera's spot (from BT's page), at the summit's 643 m.
        lat: 60.3775,
        lon: 5.3809,
        altitude: 643,
      },
    ],
    timeZone: "Europe/Oslo",
    showMs: 2 * 60 * 1000,
    everyMs: 15 * 60 * 1000,
  },
};

export default liveCam;
