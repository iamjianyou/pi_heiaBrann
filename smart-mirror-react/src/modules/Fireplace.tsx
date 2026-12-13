import { useEffect, useRef, useState } from "react";
import { ENDED, PLAYING, youTubeApi, type YouTubePlayer } from "../lib/youtube";
import type { FireplaceConfig, FireplaceSource } from "../types";

const DEFAULTS = {
  quality: 360,
  zoom: 1.04,
};

/** YouTube draws its title and logo over the picture for a few seconds after
 *  it starts playing, then clears them: the player fades in after that. */
const LEAD_MS = 4500;
/** A source not playing this long after it was asked for is given up on,
 *  for the next one. Generous: on the Pi 3 YouTube's player alone takes a
 *  while to load. */
const GIVE_UP_MS = 90_000;
/** A playing YouTube video is looked at this often; standing still two
 *  looks in a row counts as failed. */
const WATCH_MS = 45_000;
/** With every source failed, the first is tried again after this long. */
const RETRY_MS = 60_000;

/**
 * A fire (peis) over the whole screen, playing without sound, round and
 * round. `SHOW: "fireplace"` in config/switches.ts puts it on the mirror by
 * itself.
 *
 * `sources` are tried in order, and the first that plays stays: a YouTube
 * video first, a plain video file after it to fall back on. YouTube can
 * refuse an embedded player (it asks it to sign in to prove it is not a
 * bot, on some networks), and then never plays: after GIVE_UP_MS the next
 * source takes over, so the screen is not left black. A source that fails
 * later on hands over the same way; the first is tried again only when
 * every one has failed, or at the next restart.
 *
 * Each fades in from black once it plays — YouTube's a few seconds later,
 * once its title has cleared off the picture.
 */
export default function Fireplace({ config }: { config: FireplaceConfig }) {
  const sources = config.sources;
  const quality = config.quality ?? DEFAULTS.quality;
  const zoom = config.zoom ?? DEFAULTS.zoom;

  const [which, setWhich] = useState(0);
  // A fresh start each time this moves on.
  const [attempt, setAttempt] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(retry.current), []);

  const index = Math.min(which, sources.length - 1);
  const source = sources[index];
  const next = () => {
    if (index + 1 < sources.length) {
      setWhich(index + 1);
      return;
    }
    clearTimeout(retry.current);
    retry.current = setTimeout(() => {
      setWhich(0);
      setAttempt((a) => a + 1);
    }, RETRY_MS);
  };

  if (!source) return null;
  const key = `${index}#${attempt}`;
  return (
    <div className="fireplace" aria-hidden="true">
      {typeof source === "string" ? (
        <FireClip key={key} src={source} onFail={next} />
      ) : (
        <FireYouTube
          key={key}
          source={source}
          quality={quality}
          zoom={zoom}
          onFail={next}
        />
      )}
    </div>
  );
}

/** Calls `onFail` if `on` has not come true within GIVE_UP_MS. */
function useGiveUp(on: boolean, onFail: () => void): void {
  const fail = useRef(onFail);
  fail.current = onFail;
  useEffect(() => {
    if (on) return;
    const t = setTimeout(() => fail.current(), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [on]);
}

/** A plain video file (.mp4), looping. One in public/ comes from the
 *  mirror's own Vite, so it needs no network; keep it to about 1080p at
 *  30 fps and 5 Mbit/s at most, as the Pi 3 decodes it in software
 *  (config/modules/fireplace.ts). */
function FireClip({ src, onFail }: { src: string; onFail: () => void }) {
  const [on, setOn] = useState(false);
  useGiveUp(on, onFail);
  return (
    <video
      className={`fireplace-video${on ? " is-on" : ""}`}
      src={src}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      onPlaying={() => setOn(true)}
      onError={onFail}
    />
  );
}

/**
 * A YouTube video, without sound, going round to `start` when it ends.
 *
 * The Pi 3 has no hardware video decoding to lean on, so the player is drawn
 * small — `quality` px tall — and scaled up to fill the screen: YouTube picks
 * the stream by the player's own size, a step above it. At 360 that is 480p
 * at 30 fps rather than 4K; at 480 it is already 720p at 60 fps, too much
 * for the Pi 3. A fire is soft anyway. `zoom` scales it a little further, so YouTube's edges
 * stay off-screen.
 */
function FireYouTube({
  source,
  quality,
  zoom,
  onFail,
}: {
  source: Exclude<FireplaceSource, string>;
  quality: number;
  zoom: number;
  onFail: () => void;
}) {
  const id = source.youtube;
  const start = source.start ?? 0;
  const height = quality;
  const width = Math.round((quality * 16) / 9);
  const stageRef = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useGiveUp(on, onFail);
  const fail = useRef(onFail);
  fail.current = onFail;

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
    if (!stage) return;
    let gone = false;
    let player: YouTubePlayer | undefined;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    const failed = () => {
      if (!gone) fail.current();
    };

    // Once playing: standing still two looks in a row counts as failed.
    let last = Number.NaN;
    let playing = false;
    const watch = setInterval(() => {
      if (!playing) return;
      let t = -1;
      try {
        t = player?.getCurrentTime() ?? -1;
      } catch {
        // Counts as not moving.
      }
      if (t === last) failed();
      last = t;
    }, WATCH_MS);

    const mount = document.createElement("div");
    stage.replaceChildren(mount);
    youTubeApi().then((api) => {
      if (gone) return;
      player = new api.Player(mount, {
        width: "100%",
        height: "100%",
        videoId: id,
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
            player?.mute();
            player?.playVideo();
          },
          onStateChange: ({ data }) => {
            if (data === PLAYING) {
              playing = true;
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
          // Gone, or not to be played outside YouTube.
          onError: failed,
        },
      });
    }, failed);

    return () => {
      gone = true;
      clearInterval(watch);
      clearTimeout(showTimer);
      try {
        player?.destroy();
      } catch {
        // A player that never finished loading has nothing to take down.
      }
      stage.replaceChildren();
    };
  }, [id, start]);

  return (
    <div
      ref={stageRef}
      className={`fireplace-stage${on ? " is-on" : ""}`}
      style={{
        width,
        height,
        transform: `translate(-50%, -50%) scale(${scale})`,
      }}
    />
  );
}
