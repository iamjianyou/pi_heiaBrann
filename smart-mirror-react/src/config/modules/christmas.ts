import type { ModuleDefinition } from "../../types";

// ===== The Christmas greeting: "God Jul" over a tree, bottom right =====
// Gold script over a tree of light: a gold ribbon spiralling down, a string
// of twinkling lights along it, and a gold star (modules/Christmas.tsx).
// In every SHOW mode (../switches.ts): beside the football panel, and over
// the fire and the webcam too.
// It comes by itself every year: from 1 December until the end of 26
// December (`until` is the first day it is gone). "01-07" keeps it through
// the new year. Try it out of season with ?show=christmas.
const christmas: ModuleDefinition = {
  module: "christmas",
  position: "bottom_right",
  showYearly: { from: "12-01", until: "12-27" },
  config: {
    greeting: "God Jul",
  },
};

export default christmas;
