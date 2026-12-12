import type { ModuleDefinition } from "../../types";

// ===== The fire (peis), full screen =====
// Only on the mirror with `SHOW: "fireplace"` in ../switches.ts: then it is
// the whole screen, playing without sound, round and round.
// The video is "4K | Crackling Campfire by a Nordic River" (8 hours) by
// Northern calm: youtube.com/watch?v=ZniCw8QcJK0. Another one is just its
// id here (the `v=` in its address); its owner has to allow it to be played
// outside YouTube. YouTube may put an ad before or in it now and then.
// The Pi 3 gets it at 480p (`quality`), scaled up: about 1–1.5 Mbit/s,
// some 15 GB a day if it runs day and night.
const fireplace: ModuleDefinition = {
  module: "fireplace",
  position: "fullscreen_below",
  config: {
    videoId: "ZniCw8QcJK0",
    quality: 480,
    // sound: true,   // the crackle (and the video's music), if the screen
    //                // has speakers
  },
};

export default fireplace;
