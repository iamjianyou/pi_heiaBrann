import { useEffect, useRef, useState } from "react";
import { ENDED, PLAYING, youTubeApi, type YouTubePlayer } from "../lib/youtube";
import type { FireplaceConfig } from "../types";

const DEFAULTS = {
  quality: 480,
  zoom: 1.04,
  sound: false,
  volume: 40,
};

/** YouTube draws its title and logo over the picture for a few seconds after
 *  it starts playing, then clears them: the player fades in after that. */
const LEAD_MS = 4500;
/** The picture is checked this often; standing still for two looks in a row
 *  (or never starting) builds the player again. */
const WATCH_MS = 45_000;
/** With YouTube out of reach, the next try after this long. */
const RETRY_MS = 60_000;

/**
 * A fire (peis) over the whole screen: a long YouTube video playing without
 * sound, round and round. `SHOW: "fireplace"` in config/switches.ts puts it
 * on the mirror by itself.
 *
 * The Pi 3 has no hardware video decoding to lean on, so the player is drawn
 * small — `quality` px tall, 480 by default — and scaled up to fill the
 * screen: YouTube picks the stream by the player's own size, so it sends
 * 480p rather than the video's 4K. A fire is soft anyway. `zoom` scales it a
 * little further, so YouTube's edges stay off-screen.
 *
 * It fades in from black once the player runs (the video's own still
 * picture has its title written across it, so none is shown). If YouTube
 * cannot be reached the screen stays black and the player is tried again a
 * minute later; a picture that stops moving brings a fresh player.
 */
export default function Fireplace({ config }: { config: FireplaceConfig }) {
  const { videoId } = config;
  const start = config.start ?? 0;
  const quality = config.quality ?? DEFAULTS.quality;
  const zoom = config.zoom ?? DEFAULTS.zoom;
  const sound = config.sound ?? DEFAULTS.sound;
  const volume = config.volume ?? DEFAULTS.volume;
  const height = quality;
  const width = Math.round((quality * 16) / 9);

  const stageRef = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  // A new player each time this moves on.
  const [attempt, setAttempt] = useState(0);

  // The small player, scaled up to cover the screen.
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () =>
      setScale(
        Math.max(window.innerWidth / width, window.innerHeight / height) * zoom,
      );
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [width, height, zoom]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !videoId) return;
    let gone = false;
    let player: YouTubePlayer | undefined;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const again = (afterMs: number) => {
      if (gone) return;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (!gone) setAttempt((a) => a + 1);
      }, afterMs);
    };

    // Not moving for two looks in a row (or not started): a fresh player.
    let last = Number.NaN;
    const watch = setInterval(() => {
      let t = -1;
      try {
        t = player?.getCurrentTime() ?? -1;
      } catch {
        // Not ready yet: counts as not moving.
      }
      if (t === last) again(0);
      last = t;
    }, WATCH_MS);

    const mount = document.createElement("div");
    stage.replaceChildren(mount);
    youTubeApi().then(
      (api) => {
        if (gone) return;
        player = new api.Player(mount, {
          width: "100%",
          height: "100%",
          videoId,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            rel: 0,
            start,
          },
          events: {
            onReady: () => {
              if (!player) return;
              if (sound) {
                player.unMute();
                player.setVolume(volume);
              } else {
                player.mute();
              }
              player.playVideo();
            },
            onStateChange: ({ data }) => {
              if (data === PLAYING) {
                clearTimeout(showTimer);
                showTimer = setTimeout(() => {
                  if (!gone) setOn(true);
                }, LEAD_MS);
              } else if (data === ENDED) {
                // Round again, from `start`.
                player?.seekTo(start, true);
                player?.playVideo();
              }
            },
            // A video played without sound gets its subtitles switched on.
            // This is the player saying it has fetched them: put away again.
            onApiChange: () => {
              player?.setOption("captions", "track", {});
              player?.unloadModule("captions");
            },
            // Gone, or not to be played outside YouTube: black, and it is
            // tried again later.
            onError: () => {
              setOn(false);
              again(RETRY_MS);
            },
          },
        });
      },
      () => again(RETRY_MS),
    );

    return () => {
      gone = true;
      clearInterval(watch);
      clearTimeout(showTimer);
      clearTimeout(retryTimer);
      setOn(false);
      try {
        player?.destroy();
      } catch {
        // A player that never finished loading has nothing to take down.
      }
      stage.replaceChildren();
    };
  }, [videoId, start, sound, volume, attempt]);

  return (
    <div className="fireplace" aria-hidden="true">
      <div
        ref={stageRef}
        className={`fireplace-stage${on ? " is-on" : ""}`}
        style={{
          width,
          height,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      />
    </div>
  );
}
