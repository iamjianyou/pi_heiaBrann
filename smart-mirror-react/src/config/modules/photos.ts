import type { ModuleDefinition } from "../../types";

// ===== The photos, full screen =====
// Only on the mirror with `SHOW: "photos"` in ../switches.ts: then the
// pictures of one album fill the screen one at a time, each fading into the
// next. An album is a folder in src/assets/photos.
//
// Add or remove a picture by putting it in the album's folder or taking it
// out: .jpg, .png, .webp or .gif, any size. Each is shown whole, never
// cropped; a picture not as wide as the screen gets a dim blur of its own
// colours either side. Big files are fine but slow to load on the Pi 3: under
// about 2000 px wide and 1 MB is plenty for the 1920×1080 screen.
const photos: ModuleDefinition = {
  module: "photos",
  position: "fullscreen_below",
  config: {
    // The album: a folder in src/assets/photos. Several with commas
    // ("xMasTeam,summer"); "*" = every picture there.
    album: "xMasTeam",
    // How long each photo stays once it has faded in, in ms.
    holdMs: 20 * 1000,
    // How long one takes to fade into the next, in ms.
    fadeMs: 3 * 1000,
    // A new random order every round; false = by file name, A to Z.
    shuffle: true,
  },
};

export default photos;
