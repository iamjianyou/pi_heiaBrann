import type { ModuleDefinition } from "../../types";

// ===== The fire (peis), full screen =====
// Only on the mirror with `SHOW: "fireplace"` in ../switches.ts: then it is
// the whole screen, playing without sound, round and round.
// The clip is "A fireplace lit at Christmas time" from Mixkit
// (mixkit.co/free-stock-video/a-fireplace-lit-at-christmas-time-2707/),
// free to use under the Mixkit License. 720p, 11 s, 3.5 MB: fetched once,
// then it loops from memory.
// Other fires from Mixkit, same address with another number (and -360,
// -720 or -1080 for the size; keep to 720 on the Pi 3):
//   2709   close-up of logs in a fireplace, 14 s
//   25027  embers and low flames on black, 12 s
//   22834  logs burning in a pit, on black (like a campfire), 50 s,
//          17.6 MB at 720p
// (YouTube does not work here: its embedded player asks the mirror to sign
// in to prove it is not a bot, and never plays.)
const fireplace: ModuleDefinition = {
  module: "fireplace",
  position: "fullscreen_below",
  config: {
    src: "https://assets.mixkit.co/videos/2707/2707-720.mp4",
  },
};

export default fireplace;
