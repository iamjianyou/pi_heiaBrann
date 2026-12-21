import type { ModuleDefinition } from "../../types";

// ===== The photos, full screen =====
// Only on the mirror with `SHOW: "fireplace+webcam+photos"` or "photos" in
// ../switches.ts: then the pictures of one album fill the screen one at a
// time, each fading into the next. An album is a folder in
// src/assets/photos. With "fireplace+webcam+photos" they come over the fire
// on the timer below, between the webcam's turns; with "photos", non-stop.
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
    // A new random order every round; false = by file name, A to Z. The
    // order runs on from turn to turn, so each turn brings the next ones.
    shuffle: true,
    // Their turns over the fire (SHOW "fireplace+webcam+photos"): `showMs`
    // at the start of every `everyMs` on the clock, `offsetMs` past it —
    // now 2 minutes every half hour, at :07 and :37, in the fire's turns
    // between the webcam's (:00–:05, :10–:15 …, ./liveCam.ts). More often:
    // everyMs 10 min gives one in each of the fire's turns (:07, :17 …);
    // less: 60 min gives :07 only. Keep them clear of the webcam's turns.
    // Ignored with SHOW "photos".
    everyMs: 30 * 60 * 1000,
    showMs: 2 * 60 * 1000,
    offsetMs: 7 * 60 * 1000,
  },
};

export default photos;
