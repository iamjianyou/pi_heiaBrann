import { useEffect, useRef, useState } from "react";
import { setPhotosCovering, setPhotosShowing } from "../lib/earthBackdrop";
import type { PhotosConfig } from "../types";

const DEFAULTS = {
  album: "*",
  holdMs: 20_000,
  fadeMs: 3_000,
  shuffle: true,
  showMs: 2 * 60 * 1000,
  offsetMs: 0,
};

/** A little past a fade's end, so it is surely over. */
const FADE_MARGIN_MS = 400;

/** Every picture in src/assets/photos, its subfolders (the albums) too, by
 *  its path there ("xMasTeam/team.png") and its address: the files are not
 *  bundled into the code, only fetched when shown. In order of their paths.
 *  Vite needs the pattern written out (no variables in it). */
const ALL_PHOTOS: readonly { path: string; url: string }[] = Object.entries(
  import.meta.glob<string>(
    "../assets/photos/**/*.{jpg,jpeg,png,webp,avif,gif,JPG,JPEG,PNG,WEBP}",
    { eager: true, query: "?url", import: "default" },
  ),
)
  .map(([key, url]) => ({ path: key.replace("../assets/photos/", ""), url }))
  .sort((a, b) => a.path.localeCompare(b.path));

/** The pictures in `album`: a folder in src/assets/photos, several with
 *  commas ("xMasTeam,summer"), or "*" for every picture there. */
function photosIn(album: string): string[] {
  const names = album.split(",").map((a) => a.trim()).filter(Boolean);
  if (names.includes("*")) return ALL_PHOTOS.map((p) => p.url);
  return ALL_PHOTOS.filter((p) => names.some((a) => p.path.startsWith(`${a}/`))).map(
    (p) => p.url,
  );
}

/** Width in px of the copy each photo's surround is stretched from: so few
 *  pixels, stretched over the screen, come out as a soft blur of its colours
 *  for next to nothing, where a blur filter would cost the Pi 3 dearly. */
const SURROUND_PX = 48;
/** How dark that surround is drawn, 0 to 1, so the photo stands out. */
const SURROUND_DIM = 0.55;

/**
 * The photos of one album (a folder in src/assets/photos) over the whole
 * screen, one at a time, each fading into the next. `SHOW: "photos"` in
 * config/switches.ts puts them on the mirror non-stop; with
 * "fireplace+webcam+photos" they come over the fire on a timer (`everyMs`),
 * for `showMs` a turn.
 *
 * Each photo is drawn once onto one of two canvases the size of the screen,
 * whole (never cropped), on a dim blur of its own colours where it is not as
 * wide as the screen. The new one fades in over the one before, so the
 * screen never dips dark in between; the fade is the only thing that moves.
 * Any size of picture will do: it is decoded, drawn and let go, so only the
 * two canvases stay in memory however big the files are.
 *
 * On a timer, a turn starts by drawing its first photo, then fades the whole
 * slideshow in over the fire; at the end of the turn it fades out, and the
 * canvases are let go until the next. The shuffled order runs on from turn
 * to turn, so each turn brings the next photos. While the photos are up the
 * Christmas greeting steps aside, and once they cover the screen the fire
 * pauses (lib/earthBackdrop.ts), so the Pi 3 is not decoding it unseen.
 */
export default function Photos({ config }: { config: PhotosConfig }) {
  const album = config.album ?? DEFAULTS.album;
  const holdMs = config.holdMs ?? DEFAULTS.holdMs;
  const fadeMs = config.fadeMs ?? DEFAULTS.fadeMs;
  const shuffle = config.shuffle ?? DEFAULTS.shuffle;
  const everyMs = config.everyMs;
  const showMs = config.showMs ?? DEFAULTS.showMs;
  const offsetMs = config.offsetMs ?? DEFAULTS.offsetMs;
  const timed = Boolean(everyMs);
  const first = useRef<HTMLCanvasElement>(null);
  const second = useRef<HTMLCanvasElement>(null);
  // Where the slideshow is, kept from one turn to the next.
  const slides = useRef<{ front: number; queue: string[]; last?: string }>({
    front: -1, // the canvas on top, none before a photo is drawn
    queue: [],
  });

  // Its turn: always without a timer; otherwise looked at every second.
  const [turn, setTurn] = useState(
    () => !everyMs || inTurn(Date.now(), everyMs, showMs, offsetMs),
  );
  useEffect(() => {
    if (!everyMs) {
      setTurn(true);
      return;
    }
    const look = () => setTurn(inTurn(Date.now(), everyMs, showMs, offsetMs));
    look();
    const t = setInterval(look, 1000);
    return () => clearInterval(t);
  }, [everyMs, showMs, offsetMs]);

  // The turn's first photo is drawn: the slideshow may fade in.
  const [drawn, setDrawn] = useState(false);

  // The slideshow itself, through the turn.
  useEffect(() => {
    const layers = [first.current, second.current];
    const photos = photosIn(album);
    if (!turn || !layers[0] || !layers[1] || photos.length === 0) return;
    const s = slides.current;
    s.queue = s.queue.filter((url) => photos.includes(url));
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const nextPhoto = (): string => {
      if (s.queue.length === 0) s.queue = shuffle ? shuffled(photos, s.last) : [...photos];
      s.last = s.queue.shift() ?? photos[0];
      return s.last ?? "";
    };

    const showNext = async (failed: number, firstOfTurn: boolean): Promise<void> => {
      const back = s.front === 0 ? 1 : 0;
      const canvas = layers[back];
      if (stopped || !canvas) return;
      const ok = await paint(canvas, nextPhoto());
      if (stopped) return;
      if (!ok) {
        // Unreadable: on to the next. If none can be read, try again later.
        if (failed + 1 < photos.length) return showNext(failed + 1, firstOfTurn);
        timer = setTimeout(() => void showNext(0, firstOfTurn), holdMs);
        return;
      }
      // Put on top of the one before.
      canvas.style.transition = "none";
      canvas.style.zIndex = "2";
      const below = layers[s.front];
      if (below) below.style.zIndex = "1";
      if (firstOfTurn && timed) {
        // On at once: the whole slideshow fades in over the fire instead.
        canvas.style.opacity = "1";
      } else {
        // From nothing, faded in over the one on screen.
        canvas.style.opacity = "0";
        void canvas.offsetWidth; // the 0 takes effect before the fade starts
        canvas.style.transition = `opacity ${fadeMs}ms ease-in-out`;
        canvas.style.opacity = "1";
      }
      s.front = back;
      if (firstOfTurn) setDrawn(true);
      if (photos.length > 1) timer = setTimeout(() => void showNext(0, false), fadeMs + holdMs);
    };

    void showNext(0, true);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [turn, album, holdMs, fadeMs, shuffle, timed]);

  // Once a turn has ended and faded out: the canvases let go until the next.
  useEffect(() => {
    if (turn) return;
    const t = setTimeout(() => {
      setDrawn(false);
      for (const canvas of [first.current, second.current]) {
        if (!canvas) continue;
        canvas.width = 0;
        canvas.height = 0;
        canvas.style.opacity = "0";
      }
      slides.current.front = -1;
    }, fadeMs + FADE_MARGIN_MS);
    return () => clearTimeout(t);
  }, [turn, fadeMs]);

  // Up for the whole turn: the Christmas greeting steps aside. Covering
  // once faded in, and no longer as the fade-out starts: the fire pauses
  // in between.
  const on = turn && drawn;
  useEffect(() => setPhotosShowing(turn), [turn]);
  useEffect(() => {
    if (!on) {
      setPhotosCovering(false);
      return;
    }
    const t = setTimeout(() => setPhotosCovering(true), fadeMs + FADE_MARGIN_MS);
    return () => clearTimeout(t);
  }, [on, fadeMs]);
  useEffect(
    () => () => {
      setPhotosShowing(false);
      setPhotosCovering(false);
    },
    [],
  );

  if (photosIn(album).length === 0) return null;
  return (
    <div
      className={`photos${timed ? " photos-timed" : ""}${on ? " is-on" : ""}`}
      style={timed ? { transitionDuration: `${fadeMs}ms` } : undefined}
      aria-hidden="true"
    >
      <canvas ref={first} className="photos-layer" />
      <canvas ref={second} className="photos-layer" />
    </div>
  );
}

/** On a timer: whether `now` (epoch ms) is in a turn, the first `showMs` of
 *  every `everyMs` counted from the clock, `offsetMs` later. Whole hours
 *  apart from UTC, so 15 min with 7 min gives :07, :22, :37, :52 local. */
function inTurn(now: number, everyMs: number, showMs: number, offsetMs: number): boolean {
  const into = (((now - offsetMs) % everyMs) + everyMs) % everyMs;
  return into < showMs;
}

/** Draws the photo at `url` onto `canvas`, sized to the screen: whole, in
 *  the middle, on a dim blur of its own colours. False if it cannot be read. */
async function paint(canvas: HTMLCanvasElement, url: string): Promise<boolean> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch {
    return false;
  }
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return false;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // The surround: the photo cropped to the screen's shape, shrunk to a few
  // dozen pixels and stretched back over the whole screen, then dimmed.
  const tiny = document.createElement("canvas");
  tiny.width = SURROUND_PX;
  tiny.height = Math.max(1, Math.round((SURROUND_PX * h) / w));
  const tctx = tiny.getContext("2d");
  if (tctx) {
    const cover = Math.max(tiny.width / iw, tiny.height / ih);
    const cw = iw * cover;
    const ch = ih * cover;
    tctx.drawImage(img, (tiny.width - cw) / 2, (tiny.height - ch) / 2, cw, ch);
    ctx.drawImage(tiny, 0, 0, w, h);
  }
  ctx.fillStyle = `rgba(0, 0, 0, ${SURROUND_DIM})`;
  ctx.fillRect(0, 0, w, h);

  // The photo, whole.
  const fit = Math.min(w / iw, h / ih);
  const dw = Math.round(iw * fit);
  const dh = Math.round(ih * fit);
  ctx.drawImage(img, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
  return true;
}

/** `list` in a random order, not starting with `notFirst` (the photo just
 *  shown), so a round never begins with the one that ended the last. */
function shuffled(list: readonly string[], notFirst?: string): string[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = out[i] as string;
    out[i] = out[j] as string;
    out[j] = t;
  }
  if (out.length > 1 && out[0] === notFirst) {
    const t = out[0] as string;
    out[0] = out[1] as string;
    out[1] = t;
  }
  return out;
}
