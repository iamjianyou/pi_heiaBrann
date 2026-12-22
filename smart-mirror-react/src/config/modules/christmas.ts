import type { ModuleDefinition } from "../../types";
import { SHOW } from "../switches";

// ===== The Christmas greeting, on the right =====
// Two looks (modules/christmas/):
//   "nordic"  "G O D  J U L" in spaced capitals over a tree of thin ivory
//             lines with red baubles and little bulbs going off and on,
//             among sparkling stars, big and small. The one in use, over
//             the fire and the webcam alike.
//   "spiral"  "God Jul" in gold script over a gold ribbon of lights spiralling
//             down, going off and on, with a gold star.
// `look` is the one on screen; `webcamLook: "spiral"` (say) would give the
// webcam a look of its own, fading from one to the other as it comes and
// goes.
// In every SHOW mode (../switches.ts) but "photos" and "globe"
// (../index.ts), over the fire and the webcam too, and on the black of
// "weather+webcam". With the football panel on screen ("all") it is
// small, in the bottom-right corner beside the panel; otherwise big, filling
// the right of the screen from near the top to the foot.
// It comes by itself every year: from 1 December until the end of 26
// December (`until` is the first day it is gone). "01-07" keeps it through
// the new year. Try it out of season with ?show=christmas, and either look
// with ?christmas=spiral or ?christmas=nordic.
const besideFootball = SHOW === "all";

const christmas: ModuleDefinition = {
  module: "christmas",
  position: "bottom_right",
  showYearly: { from: "12-01", until: "12-27" },
  config: {
    greeting: "God Jul",
    look: "nordic",
    scale: besideFootball ? 1 : 1.75,
    fromRight: besideFootball ? undefined : 0.185,
  },
};

export default christmas;
