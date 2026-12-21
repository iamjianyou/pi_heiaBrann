import type { ModuleDefinition } from "../../types";

// ===== The fire (peis), full screen =====
// Only on the mirror with `SHOW: "fireplace"` in ../switches.ts: then it is
// the whole screen, playing without sound, round and round. With
// `SHOW: "fireplace+webcam"` the Fløyen webcam takes the screen from it for
// 5 minutes in every 10 (./liveCam.ts), and the fire pauses underneath.
//
// `sources` are tried in order, and the first that plays stays:
//   1. "Fireplace Evenings of Calm: Burning Logs, Crackling Sounds…" by
//      Fireplace 4K on YouTube (youtube.com/watch?v=mSX3OyW9Rao). YouTube
//      picks the stream by the player's size, and this video has only two
//      steps that suit the Pi 3:
//        quality: 360  480p at 30 fps (VP9): light, but soft on a 1080p
//                      screen.
//        quality: 480  720p at 60 fps (VP9): sharp, but a lot for the Pi 3
//                      to decode. If it stutters, YouTube itself drops to
//                      a lower quality, which looks worse than 360 — go
//                      back to 360 then.
//      YouTube may put an ad in now and then, and
//      on some networks it refuses an embedded player altogether (it asks
//      it to sign in to prove it is not a bot).
//   2. If YouTube has not started within 90 s: "A fireplace lit at
//      Christmas time" from Mixkit (mixkit.co/free-stock-video/
//      a-fireplace-lit-at-christmas-time-2707/), free to use. 720p, 11 s,
//      3.5 MB, fetched once and looping from memory.
// Another YouTube fire is `{ youtube: "<the v= in its address>" }`; its
// owner has to allow it to be played outside YouTube. Other Mixkit fires
// are the same address with another number (keep to -720 on the Pi 3):
// 2709 close-up of logs, 25027 embers on black, 22834 logs burning in a
// pit (like a campfire, 50 s).
const fireplace: ModuleDefinition = {
  module: "fireplace",
  position: "fullscreen_below",
  config: {
    sources: [
      { youtube: "mSX3OyW9Rao" },
      "https://assets.mixkit.co/videos/2707/2707-720.mp4",
    ],
    // Streamed, not a copy on the Pi: a 1080p copy in public/fire/ (13
    // December 2026) froze every 2–3 s on the Pi 3, which decodes video in
    // software, and this repo is public, so a copy of the video would be
    // anyone's to download.
    // 2160 asks for 4K: more than the Pi 3 can decode, so YouTube steps the
    // stream down itself. 1440 gets 1440p; on the 1080p screen they look a little
    // cleaner than 1080 (YouTube gives them more data), at far more work.
    // If it stutters, 1080, 480 (720p) or 360 (480p) — see above.
    quality: 2160,
  },
};

export default fireplace;
