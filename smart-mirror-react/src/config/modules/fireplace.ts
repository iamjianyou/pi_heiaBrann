import type { ModuleDefinition } from "../../types";

// ===== The fire (peis), full screen =====
// Only on the mirror with `SHOW: "fireplace"` in ../switches.ts: then it is
// the whole screen, playing without sound, round and round. Since 13
// December 2026, as on ../pi_nordboveien and ../magicMirror_wenzhou, it is
// played from a copy on the Pi rather than streamed, so it does not depend
// on the Wi-Fi once deployed.
//
// `sources` are tried in order, and the first that plays stays:
//   1. public/fire/fireplace-evenings-of-calm-mSX3OyW9Rao.mp4, served by
//      the mirror's own Vite: one minute of the YouTube fire below, from
//      about 0:29. 1080p at 30 fps, H.264 at 5 Mbit/s, 37.6 MB, its last
//      4 s cross-faded into its first, so the loop has no jump. Made from
//      the 1080p stream with yt-dlp and ffmpeg; the repo is private, so
//      the copy stays in the family. The same file as the other two
//      mirrors' public/fire/. The Pi 3 decodes it in software
//      (electron/main.cjs turns hardware decoding off); if it stutters, a
//      720p copy is the step down.
//   2. "Fireplace Evenings of Calm: Burning Logs, Crackling Sounds…" by
//      Fireplace 4K on YouTube (youtube.com/watch?v=mSX3OyW9Rao), streamed,
//      for if the copy above is ever missing. YouTube picks the stream by
//      the player's size, and this video has only two steps that suit the
//      Pi 3:
//        quality: 360  480p at 30 fps (VP9): light, but soft on a 1080p
//                      screen.
//        quality: 480  720p at 60 fps (VP9): sharp, but a lot for the Pi 3
//                      to decode. If it stutters, YouTube itself drops to
//                      a lower quality, which looks worse than 360 — go
//                      back to 360 then.
//      YouTube may put an ad in now and then, and
//      on some networks it refuses an embedded player altogether (it asks
//      it to sign in to prove it is not a bot).
//   3. If YouTube has not started within 90 s: "A fireplace lit at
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
      "/fire/fireplace-evenings-of-calm-mSX3OyW9Rao.mp4",
      { youtube: "mSX3OyW9Rao" },
      "https://assets.mixkit.co/videos/2707/2707-720.mp4",
    ],
    // For the YouTube fire only (source 2). TESTING 1440p (60 fps) on the
    // Pi 3: likely more than it can decode.
    // 1440 gets 1440p, 2160 gets 4K: on the 1080p screen they look a little
    // cleaner than 1080 (YouTube gives them more data), at far more work.
    // If it stutters, 1080, 480 (720p) or 360 (480p) — see above.
    quality: 2160,
  },
};

export default fireplace;
