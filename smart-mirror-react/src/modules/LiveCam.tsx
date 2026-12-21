import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import {
  getEarthSchedule,
  setLiveCamBackdrop,
  setLiveCamCovering,
  setLiveCamPlan,
  subscribeEarthSchedule,
  type EarthSchedule,
} from "../lib/earthBackdrop";
import { useLiveAlbum } from "../lib/liveAlbum";
import { isLowActivityWindow } from "../lib/lowActivity";
import { useMatchBreak } from "../lib/matchBreak";
import { fetchAirTemp } from "../lib/weather";
import {
  isTyphoonBackdropActive,
  subscribeTyphoonBackdrop,
} from "../lib/typhoon";
import type { LiveCamCamera, LiveCamConfig } from "../types";
// The panes go light, and drop their frosting, while the webcam is up.
import "../lib/glass";

const DEFAULTS = {
  showMs: 2 * 60 * 1000,
  preloadMs: 20 * 1000,
};

/** The fade in over the globe, and the fade out to the photos (after its half
 *  second's wait): the `.live-cam` transitions in live-cam.css. */
const FADE_IN_MS = 2500;
const FADE_OUT_MS = 500 + 2500;
/** Past the end of a fade before acting on it: the transition starts with
 *  the next frame drawn, a little after the timer here. */
const FADE_MARGIN_MS = 400;

/** off: nothing loaded · load: buffering behind the globe · show: on screen. */
type Phase = "off" | "load" | "show";

/**
 * Where the webcam is at `now`, from the globe's timetable: it takes the
 * first `showMs` of each gap the globe leaves, and starts buffering
 * `preloadMs` before the gap opens. With no globe on the mirror it just plays.
 *
 * The timetable's own `on` decides, not the globe's backdrop flag: the flag
 * follows a render after the new times are out, and reading the new times
 * with the old flag made a blip at every switch — "off" for a frame as the
 * gap opened, "show" for a frame as the globe came back — each of which
 * counted as a new gap and moved the camera on, so the camera buffered
 * ahead was never the one shown.
 */
function phaseAt(
  now: number,
  schedule: EarthSchedule | null,
  showMs: number,
  preloadMs: number,
  everyMs?: number,
): Phase {
  if (!schedule) {
    // No globe (SHOW "webcam" and the fire's modes): its own timer, a turn
    // of `showMs` at the start of every `everyMs`, buffering `preloadMs`
    // before. Counted from the epoch, so with a period that divides the
    // hour (15 min) the turns start on the clock: :00, :15, :30, :45. No
    // `everyMs`: non-stop.
    if (!everyMs) return "show";
    const into = now % everyMs;
    if (into < showMs) return "show";
    return everyMs - into <= preloadMs ? "load" : "off";
  }
  if (schedule.on) return schedule.nextSwitch - now <= preloadMs ? "load" : "off";
  return now - schedule.lastSwitch < showMs ? "show" : "off";
}

/**
 * The last temperature read at each camera spot, so a camera coming round
 * again has its temperature from the first frame, and a fetch that fails
 * keeps the last good reading rather than leaving the label bare. One older
 * than TEMP_MAX_AGE is not shown.
 */
const tempCache = new Map<string, { t: number; at: number }>();
const TEMP_MAX_AGE = 30 * 60 * 1000;
const TEMP_REFRESH = 10 * 60 * 1000;
const TEMP_RETRY = 30 * 1000;

/** "13:05" in `timeZone`. */
function clockIn(timeZone: string): string {
  return new Intl.DateTimeFormat("nb-NO", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

/**
 * A live webcam (an HLS stream) over the whole screen, between the globe's
 * turns: the globe's last frame stands while the camera fades in over it,
 * with its name, the air temperature up there right now and the local time
 * just above the photo strip, and after `showMs` it fades out to the photos.
 * The weather columns and the football panel stay on top, with the edges
 * shaded so they read over a bright sky. With several `cameras` they take
 * turns, the next one each gap; with no globe on the mirror it plays
 * non-stop and changes camera every `showMs`.
 *
 * It keeps out of the football, as the globe does: not while a match album
 * is on the background (someone is watching the game), nor at half-time,
 * which belongs to the globe. And it rests through the low-activity windows
 * unless `alwaysOn` — nobody is in to watch, and a stream is the most
 * expensive thing on the mirror.
 *
 * Nothing runs while it is off. `preloadMs` before the gap it starts
 * buffering — downloading only, no decoding, so the globe keeps its frame
 * rate — and it plays the moment the globe goes. While it is up no
 * background clip decodes underneath, and once it has faded in the photos
 * stop drawing there altogether. If the
 * stream will not load, it stays out of the way (the photos show) and tries
 * again at the next gap.
 *
 * On this mirror there are no background photos and no photo strip: with
 * the globe (SHOW "all") it fades in over the globe's last frame and back
 * out to the black. With no globe (SHOW "webcam" and the fire's modes) it
 * keeps its own timer (`everyMs`, phaseAt above), fades in over the black
 * and back out to it — or, with SHOW "fireplace+webcam", over the fire,
 * which pauses while the covering flag is up (Fireplace).
 */
export default function LiveCam({ config }: { config: LiveCamConfig }) {
  const showMs = config.showMs ?? DEFAULTS.showMs;
  const preloadMs = config.preloadMs ?? DEFAULTS.preloadMs;
  const alwaysOn = config.alwaysOn ?? false;
  const everyMs = config.everyMs;
  const cameras: LiveCamCamera[] = config.cameras?.length
    ? config.cameras
    : config.url
      ? [{ url: config.url }]
      : [];

  // The football: a match album on the background, or half-time.
  const matchBreak = useMatchBreak();
  const matchOn = useLiveAlbum() !== null;
  const football = matchOn || matchBreak;

  // --- Which phase, and which camera: from the globe's signals, re-checked
  // every second. The camera moves on as a gap opens, in the same update as
  // the phase, so the player only ever loads the camera it will show. ---
  const [phase, setPhase] = useState<Phase>("off");
  const [turn, setTurn] = useState(0);
  // The turn counter itself; the state above follows it. Kept in a ref so
  // each look can also publish it (below) in the same step.
  const turnRef = useRef(0);
  const lastPhase = useRef<Phase>("off");
  const hadGap = useRef(false);
  // Its time is up, but it is still there, playing, while it fades out to
  // the photos.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  /** On screen at the last render (set below). */
  const onRef = useRef(false);
  // The cameras' names, for the "På skjermen" list.
  const titlesKey = cameras
    .map((cam) => cam.title ?? config.title ?? "Webkamera")
    .join("\n");
  useEffect(() => {
    const titles = titlesKey ? titlesKey.split("\n") : [];
    const check = () => {
      const now = Date.now();
      const schedule = getEarthSchedule();
      const stoodDown =
        football ||
        isTyphoonBackdropActive() ||
        (!alwaysOn && isLowActivityWindow(new Date(now)));
      const p = stoodDown
        ? "off"
        : phaseAt(now, schedule, showMs, preloadMs, everyMs);
      if (!schedule) {
        // No globe: a new camera every turn of the timer (`everyMs`), or
        // every `showMs` when it plays non-stop.
        turnRef.current = Math.floor(now / (everyMs || showMs));
      } else if (p !== "off" && lastPhase.current === "off") {
        // A new gap: the next camera (the first gap keeps the first).
        if (hadGap.current) turnRef.current += 1;
        hadGap.current = true;
      }
      // Its time is up while it is on screen: it stays for the length of its
      // fade-out. Set here, in the same update as the phase, so the player
      // is not taken down in between.
      if (p === "off" && lastPhase.current === "show" && onRef.current) {
        setLeaving(true);
        clearTimeout(leaveTimer.current);
        leaveTimer.current = setTimeout(
          () => setLeaving(false),
          FADE_OUT_MS + FADE_MARGIN_MS,
        );
      } else if (p !== "off") {
        clearTimeout(leaveTimer.current);
        setLeaving(false);
      }
      lastPhase.current = p;
      setTurn(turnRef.current);
      setPhase(p);
      // What it is doing, and which camera is next: for the list of what is
      // on screen and what is coming (ScreenProgram).
      setLiveCamPlan({
        titles,
        showMs,
        phase: p,
        turn: turnRef.current,
        hadGap: hadGap.current,
        restsWhenQuiet: !alwaysOn,
      });
    };
    check();
    const t = setInterval(check, 1000);
    const offSchedule = subscribeEarthSchedule(check);
    const offTyphoon = subscribeTyphoonBackdrop(check);
    return () => {
      clearInterval(t);
      clearTimeout(leaveTimer.current);
      offSchedule();
      offTyphoon();
      setLiveCamPlan(null);
    };
  }, [showMs, preloadMs, everyMs, alwaysOn, football, titlesKey]);

  const camera = cameras.length ? cameras[turn % cameras.length] : null;
  const url = camera?.url ?? "";
  const title = camera?.title ?? config.title;
  const active = (phase !== "off" || leaving) && !!camera;
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  // A fresh try every gap, and with every new camera.
  useEffect(() => {
    if (!active) {
      setFailed(false);
      setPlaying(false);
    }
  }, [active]);
  useEffect(() => setFailed(false), [url]);

  // --- The player: attached while active, torn down when not. ---
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const showRef = useRef(false);
  showRef.current = phase === "show";
  const run = active && !failed;
  // On screen: its turn, and the stream playing.
  const on = run && phase === "show" && playing;
  onRef.current = on;

  // All you can see, once the fade-in is done (lib/earthBackdrop.ts): the
  // globe lets go of its last frame, and the photos stop drawing underneath.
  // It drops the moment the fade-out starts, so the photos are back under it
  // in time.
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(
      () => setLiveCamCovering(true),
      FADE_IN_MS + FADE_MARGIN_MS,
    );
    return () => {
      clearTimeout(t);
      setLiveCamCovering(false);
    };
  }, [on]);
  useEffect(() => {
    const video = videoRef.current;
    if (!run || !video) return;
    // A new camera fades in from black, like the first.
    setPlaying(false);
    const start = () => {
      if (showRef.current) video.play().catch(() => {});
    };
    if (!Hls.isSupported()) {
      // Safari: native HLS.
      video.src = url;
      video.addEventListener("loadedmetadata", start, { once: true });
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }
    const hls = new Hls({ backBufferLength: 10, maxBufferLength: 30 });
    let netRetries = 0;
    let mediaRetries = 0;
    let dead = false;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, start);
    hls.on(Hls.Events.ERROR, (_evt, data) => {
      if (!data.fatal || dead) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netRetries++ < 3) {
        setTimeout(() => !dead && hls.startLoad(), 2000);
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries++ < 2) {
        hls.recoverMediaError();
      } else {
        dead = true;
        hls.destroy();
        setFailed(true);
      }
    });
    return () => {
      if (!dead) hls.destroy();
      dead = true;
    };
  }, [run, url]);

  // Buffered behind the globe; played the moment it goes.
  useEffect(() => {
    if (phase === "show") videoRef.current?.play().catch(() => {});
  }, [phase]);

  // The others hear it has the background from the moment the turn opens
  // until its fade-out is over, or it fails: the globe holds its last frame
  // for it, the glass goes light, the photo strip steps aside, and no
  // background clip starts under the stream while it is still decoding.
  const claim = run && (phase === "show" || leaving);
  useEffect(() => {
    setLiveCamBackdrop(claim);
    return () => setLiveCamBackdrop(false);
  }, [claim]);

  // The air temperature where the camera stands (its `lat`/`lon`/`altitude`):
  // fetched as its turn comes round, while it buffers, so it is there when
  // it fades in — and every 10 min if it stays up (webcam-only mode). The
  // last reading for the spot shows meanwhile, and a failed fetch is tried
  // again in 30 s instead of leaving the label bare for the whole turn.
  const lat = camera?.lat;
  const lon = camera?.lon;
  const altitude = camera?.altitude;
  const [temp, setTemp] = useState<number | null>(null);
  useEffect(() => {
    if (lat == null || lon == null) {
      setTemp(null);
      return;
    }
    const key = `${lat},${lon},${altitude ?? ""}`;
    const cached = tempCache.get(key);
    setTemp(cached && Date.now() - cached.at < TEMP_MAX_AGE ? cached.t : null);
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      fetchAirTemp(lat, lon, altitude).then(
        (t) => {
          tempCache.set(key, { t, at: Date.now() });
          if (cancelled) return;
          setTemp(t);
          timer = setTimeout(load, TEMP_REFRESH);
        },
        () => {
          if (!cancelled) timer = setTimeout(load, TEMP_RETRY);
        },
      );
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, lat, lon, altitude]);
  const shownTemp = temp === null ? null : Math.round(temp);

  // The local time after the title, while it is up.
  const [clock, setClock] = useState("");
  useEffect(() => {
    if (phase !== "show" || !config.timeZone) return;
    const tz = config.timeZone;
    const tick = () => setClock(clockIn(tz));
    tick();
    // Every second, so the minute turns on time; same string, no re-render.
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [phase, config.timeZone]);

  if (!run) return null;
  return (
    <div className={`live-cam${on ? " live-cam-on" : ""}`} aria-hidden="true">
      <video
        ref={videoRef}
        muted
        playsInline
        onPlaying={() => setPlaying(true)}
      />
      <div className="live-cam-shade" />
      {title && (
        <div className="live-cam-label">
          <span className="live-cam-dot" />
          <span>{title}</span>
          {shownTemp !== null && (
            // `${-0}` is "0", so a rounded −0.3 reads 0°C, not −0°C.
            <span
              className={`live-cam-temp${shownTemp <= 0 ? " live-cam-temp-frost" : ""}`}
            >
              {`${shownTemp}°C`}
            </span>
          )}
          {clock && <span className="live-cam-clock">{clock}</span>}
        </div>
      )}
    </div>
  );
}
