import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dayUrl from "../assets/earth/day.jpg";
import nightUrl from "../assets/earth/night.jpg";
import cloudsUrl from "../assets/earth/clouds.jpg";
import cloudsBigUrl from "../assets/earth/clouds-4096.jpg";
import reliefUrl from "../assets/earth/relief.jpg";
import waterUrl from "../assets/earth/water.jpg";
import starsUrl from "../assets/earth/stars-nasa.jpg";
import detailUrl from "../assets/earth/detail-homes.jpg";
import detailNightUrl from "../assets/earth/detail-homes-night.jpg";
import terrainUrl from "../assets/earth/terrain-homes.png";
import chinaOutline from "../assets/earth/china-outline.json";
import { arc, flightsNow } from "../lib/flights";
import { isLowActivityWindow } from "../lib/lowActivity";
// The panes go light, and drop their frosting, while the globe is up.
import "../lib/glass";
import {
  isLiveCamBackdropActive,
  isLiveCamCovering,
  setEarthBackdrop,
  setEarthCovering,
  setEarthSchedule,
  setSpaceFlightActive,
  subscribeLiveCamBackdrop,
  subscribeLiveCamCovering,
} from "../lib/earthBackdrop";
import { visitAt } from "../lib/earthTimetable";
import { inOneOffDates } from "../lib/moduleSchedule";
import { useLiveAlbum } from "../lib/liveAlbum";
import { useMatchBreak } from "../lib/matchBreak";
import { getPhotoStripTop } from "../lib/photoStrip";
import { fetchLiveClouds, LIVE_CLOUDS_MAX_AGE_MS } from "../lib/liveClouds";
import { gmst, precessToJ2000, skyPositions } from "../lib/sky";
import {
  isTyphoonBackdropActive,
  subscribeTyphoonBackdrop,
} from "../lib/typhoon";
import { DistanceRuler, distanceRulerBox, updateDistanceRuler } from "./globe/distanceRuler";
import { drawConstellations } from "./globe/constellations";
import { etaText } from "./globe/flightEta";
import { restDistance } from "./globe/flightPath";
import { facingLon, focusWeights, paceOfTurn } from "./globe/focus";
import { compile, fragmentSrc, VERTEX } from "./globe/shader";
import { BODY, drawSky } from "./globe/skyCanvas";
import { framePanorama, makeSkyLens, type PanoramaFrame } from "./globe/skyLens";
import type { FlightFrame } from "./globe/spaceFlight";
import { halfSize, INSETS, loadDayMap, loadImage } from "./globe/textures";
import { createUniverse, universeClock } from "./globe/universeLayer";
import { DEG, dot3, toVec, type Vec3 } from "./globe/vec";
import type {
  EarthFlights,
  EarthFocus,
  EarthGlobeConfig,
  EarthPlace,
  TimeWindow,
} from "../types";

// `?globe` keeps the globe up continuously for previewing; `?globe=<lon>`
// holds the view at that longitude (degrees east). With it, `&space=…` holds
// or plays the flight out into space (globe/universeLayer.ts).
const PARAMS = new URLSearchParams(window.location.search);
const GLOBE_PARAM = PARAMS.get("globe");
const FORCED_GLOBE = GLOBE_PARAM !== null;
const FORCED_LON = (() => {
  if (!GLOBE_PARAM) return null;
  const n = Number(GLOBE_PARAM);
  return Number.isFinite(n) ? n : null;
})();
/** The Moon's distance if the sky has not said: its average, km. */
const DEFAULT_MOON_KM = 384_400;

const DEFAULT_PLACES: EarthPlace[] = [
  {
    name: "Bergen",
    lat: 60.39,
    lon: 5.32,
    timeZone: "Europe/Oslo",
    highlight: true,
  },
  {
    name: "温州",
    pinyin: "Wēnzhōu",
    lat: 28.0,
    lon: 120.67,
    timeZone: "Asia/Shanghai",
    highlight: true,
  },
];

// The most detail this machine has shown it can take. A GPU that runs out of
// memory at one level is not asked for it again until the mirror restarts.
let detailCeiling = 2;

/** The fade in over the photos, and the fade out to them (after its half
 *  second's wait): the `.earth-globe` transitions in earth-globe.css. */
const FADE_IN_MS = 2500;
const FADE_OUT_MS = 500 + 2500;
/** Past the end of a fade before acting on it: the transition starts with
 *  the next frame drawn, a little after the timer here. */
const FADE_MARGIN_MS = 400;
/** At the end of a visit the webcam (LiveCam) hears of it a moment later;
 *  this long is allowed before concluding it is not coming. */
const HOLD_GRACE_MS = 400;
/** And this long for a webcam that is coming to start playing, before the
 *  globe stops waiting and fades out to the photos. */
const HOLD_MAX_MS = 10_000;
/** The move between the whole screen and the corner (`corner`), either way:
 *  the `.corner-view` transition in styles/corner-view.css. */
const MOVE_MS = 2500;
/** In the corner the Earth is drawn at this share of the screen's own
 *  resolution: a little over the corner's size (--corner-k in
 *  corner-view.css, 250px of the screen's height: 0.23 at 1080p), so it
 *  stays sharp, at a sixteenth of the pixels of the whole screen. */
const CORNER_RES = 0.25;
/** And a frame this often, ms: even turning quickly (CORNER_PACE), the
 *  Earth that small moves under a px a frame. */
const CORNER_FRAME_MS = 1000 / 15;
/** It turns this many times faster there than on the whole screen, to the
 *  nearest whole number of turns over the gap: six, one every 50 seconds,
 *  for the 5-minute gap and 305-second turn (config/modules/earthGlobe.ts). */
const CORNER_PACE = 6;
/** The homes' names in the corner, and the date and the time under them,
 *  in px of its 250 (styles/corner-view.css). The corner is the whole
 *  canvas scaled down, so a share of the canvas's height is the same share
 *  of the corner's. */
const CORNER_NAME_SIZE = 16 / 250;
const CORNER_DATE_SIZE = 11 / 250;
const CORNER_TIME_SIZE = 13 / 250;
/** The Earth drawn this much bigger in the corner, to fill it: about nine
 *  tenths of its height across. Between this and its size on the whole
 *  screen it eases over ZOOM_EASE_MS, ms, so neither move jumps. */
const CORNER_ZOOM = 1.3;
const ZOOM_EASE_MS = 1500;

/**
 * Where a visit has got to on screen. The timetable (with half-time and the
 * match album) only says when the globe is up; between the others in the
 * background it comes and goes by fading, so there is a little more to it:
 *   off     not there at all, nothing mounted.
 *   coming  the visit has begun: loading, then fading in over the photos
 *           once the first frame is drawn.
 *   up      all you can see; the photos stop drawing underneath.
 *   held    the visit is over and nothing is drawn any more, but the last
 *           frame stands while the webcam fades in over it.
 *   going   no webcam this time: fading out to the photos (or, from the
 *           corner, fading out there).
 * With `corner`, between visits the Earth turns on small in the corner,
 * the Earth part alone (globe/universeLayer.ts) with the homes' names and
 * clocks as they come round, and instead of going off:
 *   shrink  the visit is over and no webcam came: the last frame moves
 *           down into the corner with the photos showing round it.
 *   small   in the corner, turning, while the photos have the screen. Not
 *           while the webcam has it: under the camera it goes off, and
 *           once the camera has faded out it is put in the corner unseen
 *           and faded in there.
 *   grow    a visit begins: out of the corner to the whole screen.
 */
type Stage =
  | "off"
  | "coming"
  | "up"
  | "held"
  | "going"
  | "shrink"
  | "small"
  | "grow";

/** What the drawing does at each stage: the whole screen, small in the
 *  corner, or nothing new while the last frame stands. */
type DrawMode = "full" | "small" | "hold";
const drawModeOf = (stage: Stage): DrawMode =>
  stage === "coming" || stage === "up" || stage === "grow"
    ? "full"
    : stage === "small"
      ? "small"
      : "hold";

// ---- Frame pacing (see `loop` in EarthGlobe) ----
// When frames start missing their slot the globe steps down, one rung at a
// time: its own resolution first (the labels keep theirs), then the frame
// rate. With room to spare for a while, it steps back up.
const RENDER_SCALES = [1, 0.85, 0.7, 0.6];
const SLOW_RATES = [20, 15];
/** Frames looked back over, and how many late among them step it down. */
const LATE_WINDOW = 30;
const LATE_LIMIT = 5;
/** A frame this long past its slot missed it (half a 60 Hz refresh+). */
const LATE_MS = 10;
/** Clean this long, and this long since the last step down: one rung up. */
const UP_AFTER_MS = 15_000;
/** The first frames build the GPU's state and run slow: not counted. */
const WARM_MS = 2_000;

/**
 * The Earth in space, full screen, lit by the real sun of this minute — the
 * day side bright, the night side dark with its city lights — spinning
 * steadily west to east, the way the real one turns, with a pin and the local
 * time on each place as it comes round. It sits behind every other module,
 * the way the photo background does.
 *
 * Drawn on the GPU in one fragment pass (no libraries, no geometry). Quiet
 * windows stop the spin unless `alwaysOn`.
 */
export default function EarthGlobe({ config }: { config: EarthGlobeConfig }) {
  // A place or focus with dates of its own (a pin for one day) is sorted out
  // here, at every render, and App renders every 30 s, so it comes and goes
  // on time. The keys below change only when one does, which starts the
  // globe afresh once; a one-day pin ends at midnight, when the mirror is
  // usually asleep (SLEEP in config/switches.ts).
  const today = new Date();
  const places = (config.places?.length ? config.places : DEFAULT_PLACES).filter(
    (p) => inOneOffDates(p, today),
  );
  const radiusFrac = config.radius ?? 0.34;
  const centerY = config.centerY ?? 0.5;
  const periodMs = Math.max(10, config.secondsPerTurn ?? 120) * 1000;
  // The globe is a visitor, not the wallpaper. How long it stays is measured
  // in REVOLUTIONS, so the stay follows the spin rather than fighting it, and
  // the gap is the wait between appearances rather than the whole cycle —
  // changing one cannot quietly change the other.
  //
  // Fractions are allowed, and that is the point: the spin keeps its natural
  // pace while a visit is only as long as it needs to be. The turn is read
  // from the wall clock, not from the start of the visit, so the world keeps
  // turning between appearances and each one picks up where the last left
  // off. Half a turn a visit therefore shows the far side next time, instead
  // of replaying the same hemisphere forever.
  const turns = Math.max(0.05, config.turns ?? 1);
  const visibleMs = turns * periodMs;
  const hiddenMs = FORCED_GLOBE ? 0 : Math.max(0, config.hiddenMs ?? 5 * 60 * 1000);
  const cycleMs = visibleMs + hiddenMs;
  // Tipped toward the north so Norway reads, but the equator stays in view.
  const viewLat = (config.viewLat ?? 25) * DEG;
  const fps = Math.max(1, config.fps ?? 30);
  const alwaysOn = config.alwaysOn ?? false;
  const liveClouds = config.liveClouds ?? true;
  const shimmer = config.shimmer ?? true;
  const nightLand = Math.max(0, config.nightLand ?? 0.35);
  const cloudCover = Math.min(1, Math.max(0, config.cloudCover ?? 1));
  const relief = Math.max(0, config.relief ?? 1);
  const glint = config.glint ?? true;
  const cloudShadows = config.cloudShadows ?? true;
  const focusKey = JSON.stringify(
    (config.focus ?? []).filter((f) => inOneOffDates(f, today)),
  );
  // Serialised so the effect only restarts when the flights really change.
  const flightsKey = JSON.stringify(config.flights ?? null);
  const seasonal = config.seasonal ?? true;
  const chinaBorder = config.chinaBorder ?? false;
  // 0 = standard, 1 = high, 2 = ultra.
  const detail = ["standard", "high", "ultra"].indexOf(config.detail ?? "standard");
  // Serialised so the effects only restart when the windows really change.
  const steadyKey = JSON.stringify(config.steadyWindows ?? []);
  // Which of the globe's two parts (globe/universeLayer.ts): the Earth
  // turning, the flight out into the universe, or both, as it always was.
  const parts = config.parts ?? "both";
  // Small in the corner between visits (`corner`).
  const corner = config.corner ?? false;
  const constellations = config.constellations ?? true;

  const glRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLCanvasElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // Bumped to throw the canvases away and start over at a lower detail.
  const [attempt, setAttempt] = useState(0);
  const [typhoon, setTyphoon] = useState(() => isTyphoonBackdropActive());
  // Half-time of the football being followed: the globe fills the pause,
  // up the whole time and turning, and steps aside for the second half.
  const matchBreak = useMatchBreak();
  // A match album on the background means someone is watching a game. The
  // globe keeps out of the way until the final whistle — the pause apart —
  // rather than covering the stadium for a minute in every six.
  const matchOn = useLiveAlbum() !== null && !matchBreak;
  // Read by the render loop, which should not start over when it changes.
  const breakRef = useRef(matchBreak);
  breakRef.current = matchBreak;
  // Where we are in the cycle: on for the turns, off for the rest — or on
  // throughout a steady window.
  const [showing, setShowing] = useState(
    () =>
      visitAt(Date.now(), JSON.parse(steadyKey), cycleMs, visibleMs, hiddenMs)
        .on,
  );

  useEffect(() => {
    const sync = () => setTyphoon(isTyphoonBackdropActive());
    sync();
    return subscribeTyphoonBackdrop(sync);
  }, []);

  // One timeout per switch rather than a ticking interval — the globe is off
  // for minutes at a time and nothing should be running while it is.
  useEffect(() => {
    const steady: TimeWindow[] = JSON.parse(steadyKey);
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = Date.now();
      const { on, untilSwitch, sinceSwitch } = visitAt(
        now,
        steady,
        cycleMs,
        visibleMs,
        hiddenMs,
      );
      setShowing(on);
      // For the webcam (LiveCam): when this visit or gap began, and when the
      // next switch is due. With no gap at all the globe never steps aside.
      // The timetable itself goes along, for whoever wants to look further
      // ahead than the next switch (the "På skjermen" list).
      setEarthSchedule({
        on,
        lastSwitch: now - sinceSwitch,
        nextSwitch: hiddenMs > 0 ? now + untilSwitch : Infinity,
        timetable: { steady, cycleMs, visibleMs, hiddenMs },
      });
      timer = setTimeout(tick, Math.max(50, untilSwitch) + 20);
    };
    tick();
    return () => {
      clearTimeout(timer);
      setEarthSchedule(null);
    };
  }, [cycleMs, visibleMs, hiddenMs, steadyKey]);

  // Tell the others the globe has the background while it is up, and hand
  // it back on the way out.
  const up = (showing || matchBreak) && !matchOn;
  const owned = up && !typhoon && !failed;
  useEffect(() => {
    setEarthBackdrop(owned);
    return () => setEarthBackdrop(false);
  }, [owned]);

  // Small in the corner between visits (`corner`), but not over a match
  // album, the typhoon map or a globe that will not draw, nor when it never
  // steps aside at all.
  const cornerTurn = corner && hiddenMs > 0 && !matchOn && !typhoon && !failed;
  // And not over the webcam either: a little Earth on top of the live
  // picture only got in its way. The flag is up from the moment the
  // camera's turn opens until its fade-out is over (LiveCam), so the Earth
  // goes off under it and comes back to the corner over the photos.
  const webcamUp = useSyncExternalStore(subscribeLiveCamBackdrop, isLiveCamBackdropActive);
  const cornerOk = cornerTurn && !webcamUp;
  // Drawing through a visit, and with the corner between visits as well, so
  // the Earth goes into the corner and back out without being set up again.
  // Kept through the webcam's turn too: nothing new is drawn while it is off
  // (`hold`), and it is ready the moment the corner is free.
  const drawn = up || cornerTurn;

  const [stage, setStage] = useState<Stage>(() =>
    up ? "coming" : cornerOk ? "small" : "off",
  );
  // This visit's first frame is on the canvas: there is something to fade in.
  const [painted, setPainted] = useState(false);

  // A visit begins or ends. Read here, `painted` is still this render's: the
  // drawing below has just stopped and reset it, but a visit that was drawn
  // has a last frame to hold, and one that ends before it ever was has none.
  // Out of the corner it grows to the whole screen, drawn already.
  useEffect(() => {
    setStage((s) => {
      if (up) {
        if (s === "coming" || s === "up" || s === "grow") return s;
        return (s === "small" || s === "shrink") && painted ? "grow" : "coming";
      }
      if (s === "up" || s === "grow" || (s === "coming" && painted)) return "held";
      if (s === "coming") return cornerOk ? "small" : "off";
      return s;
    });
    // Only the switch itself matters, not `painted` changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [up]);

  // Into the corner from nothing (the mirror waking between visits), and
  // out of it, faded where it stands, when the corner is no longer wanted
  // (a match album comes up).
  useEffect(() => {
    if (up) return;
    if (cornerOk && stage === "off") setStage("small");
    else if (!cornerOk && (stage === "small" || stage === "shrink")) {
      setStage(painted ? "going" : "off");
    }
  }, [up, cornerOk, stage, painted]);

  // Into the corner straight from under the webcam, or from nothing, it is
  // put there unseen and then faded in; from `shrink` it is there, seen,
  // already. Two frames on, so the corner's place is taken before the fade.
  const [cornerIn, setCornerIn] = useState(false);
  const stageBefore = useRef(stage);
  useEffect(() => {
    const from = stageBefore.current;
    stageBefore.current = stage;
    if (stage !== "small") {
      setCornerIn(false);
      return;
    }
    if (from === "shrink") {
      setCornerIn(true);
      return;
    }
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setCornerIn(true));
    });
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  // Where it stands: in the corner from `shrink` on, and through a fade out
  // that starts there; back on the whole screen for anything else.
  const cornerRef = useRef(false);
  if (stage === "shrink" || stage === "small") cornerRef.current = true;
  else if (stage !== "going") cornerRef.current = false;

  // What the drawing below does, read by its frames; told of each change
  // (`applyMode`, set by the drawing) so it can resize and draw at once.
  const drawMode = drawModeOf(stage);
  const modeRef = useRef<DrawMode>(drawMode);
  modeRef.current = drawMode;
  const applyModeRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    applyModeRef.current?.();
  }, [drawMode]);

  // coming → up, when the fade-in over the photos is done.
  useEffect(() => {
    if (stage !== "coming" || !painted) return;
    const t = setTimeout(
      () => setStage((s) => (s === "coming" ? "up" : s)),
      FADE_IN_MS + FADE_MARGIN_MS,
    );
    return () => clearTimeout(t);
  }, [stage, painted]);

  // held: the last frame stands. If the webcam takes the gap, it fades in
  // over the Earth (from the corner too, LiveCam's `toFull`), and the globe
  // goes unseen once the camera is all you can see — no photo showing for a
  // second in between. If it does not (no webcam, the football, a quiet
  // window, a stream that will not start), the globe fades out to the
  // photos instead.
  // With the corner, the Earth goes there instead of away: put there under
  // the webcam once it covers, or moved down into it over the photos.
  useEffect(() => {
    if (stage !== "held") return;
    let graceOver = false;
    const under: Stage = cornerOk ? "small" : "off";
    const away: Stage = cornerOk ? "shrink" : "going";
    const leave = (to: Stage) => setStage((s) => (s === "held" ? to : s));
    const settle = () => {
      if (isLiveCamCovering()) leave(under);
      else if (graceOver && !isLiveCamBackdropActive()) leave(away);
    };
    const grace = setTimeout(() => {
      graceOver = true;
      settle();
    }, HOLD_GRACE_MS);
    const cap = setTimeout(() => leave(away), HOLD_MAX_MS);
    const offs = [
      subscribeLiveCamBackdrop(settle),
      subscribeLiveCamCovering(settle),
    ];
    settle();
    return () => {
      clearTimeout(grace);
      clearTimeout(cap);
      offs.forEach((off) => off());
    };
  }, [stage, cornerOk]);

  // shrink → small and grow → up, when the move is done.
  useEffect(() => {
    if (stage !== "shrink" && stage !== "grow") return;
    const t = setTimeout(
      () => setStage((s) => (s === "shrink" ? "small" : s === "grow" ? "up" : s)),
      MOVE_MS + FADE_MARGIN_MS,
    );
    return () => clearTimeout(t);
  }, [stage]);

  // going → off, when the fade-out is done.
  useEffect(() => {
    if (stage !== "going") return;
    const t = setTimeout(
      () => setStage((s) => (s === "going" ? "off" : s)),
      FADE_OUT_MS + FADE_MARGIN_MS,
    );
    return () => clearTimeout(t);
  }, [stage]);

  // Tell the photo background when it is out of sight behind the globe: not
  // while the globe is still fading in over it, nor once it starts to go.
  const covering = !typhoon && !failed && (stage === "up" || stage === "held");
  useEffect(() => {
    setEarthCovering(covering);
    return () => setEarthCovering(false);
  }, [covering]);

  // Serialised so the effect only restarts when the places really change.
  const placesKey = JSON.stringify(places);

  useEffect(() => {
    if (typhoon || !drawn) return;
    const canvas = glRef.current;
    const labels = labelRef.current;
    // Only with the universe part: the Earth part alone has no ruler.
    const ruler = rulerRef.current;
    if (!canvas || !labels) return;
    const showDistance = ruler ? updateDistanceRuler(ruler) : null;
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    const lctx = labels.getContext("2d");
    if (!gl || !lctx) {
      // No WebGL: step aside and let the photo background show instead.
      console.warn("[earthglobe] WebGL unavailable — globe hidden");
      setFailed(true);
      return;
    }
    let active = true;
    const pinned: EarthPlace[] = JSON.parse(placesKey);
    const steady: TimeWindow[] = JSON.parse(steadyKey);
    const flights: EarthFlights | null = JSON.parse(flightsKey);
    const focus: EarthFocus[] = JSON.parse(focusKey);
    const pace = paceOfTurn(focus);
    // The universe part (globe/universeLayer.ts), unless the Earth's is all
    // that is wanted: the flight's timetable against the turn here, the
    // flight itself once the GPU is set up below.
    const flightTimes =
      parts === "earth"
        ? null
        : universeClock(focus, periodMs, pace, parts === "universe");
    // China's outline (`chinaBorder`) and the nine dashes in the South
    // China Sea, as points on the globe, made once.
    const onGlobe = (flat: number[]): Vec3[] => {
      const pts: Vec3[] = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        pts.push(toVec(flat[i + 1] * DEG, flat[i] * DEG));
      }
      return pts;
    };
    const chinaRings: Vec3[][] = chinaBorder
      ? chinaOutline.rings.map(onGlobe)
      : [];
    const chinaDashes: Vec3[][] = chinaBorder
      ? chinaOutline.dashes.map(onGlobe)
      : [];
    // How fast the writing grows with the Earth (see `tsc` in the frame):
    // from about half size at its ordinary size to full size at the deepest
    // zoom in `focus`. With no zoom-in at all it stays full size. Only the
    // foci that are always there count: a deeper one for a day reaches full
    // size sooner and stays there, rather than shrinking every name on the
    // globe that day.
    const deepest = Math.max(
      1,
      ...focus.filter((f) => !f.showFrom && !f.showUntil).map((f) => f.zoom ?? 1),
    );
    const textGrow =
      deepest > 1.05 ? Math.log(1 / 0.55) / Math.log(deepest) : 0;

    // The 4096-wide day map is only worth having with mipmaps, and mipmaps
    // need the seam fix, which needs the derivatives extension. Short of any
    // of that the map goes up at half size, exactly as sharp as before.
    const canMip =
      !!gl.getExtension("OES_standard_derivatives") &&
      (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) >= 4096;
    const tier = canMip ? Math.min(detail, detailCeiling) : 0;
    const hiRes = tier >= 1; // the day map at 4096
    const ultra = tier >= 2; // and the sharp detail round the homes
    // The clouds go to 4096 only where they are really drawn. As the faint
    // veil of a low `cloudCover` — and gone altogether in the zoom on a
    // home — 2048 looks the same, and saves ~65 MB of GPU memory for the
    // detail atlases.
    const bigClouds = ultra && cloudCover >= 0.3;
    // The homes' terrain goes on a ninth unit, which WebGL does not promise
    // (8 is the minimum; the Pi and any desktop have 16), and NASA's star
    // map on the next free one after it. Short of a unit for the terrain its
    // sampler points at the day atlas and its weight stays 0; short of one
    // for the stars the shader scatters its own.
    const textureUnits = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number;
    const wantTerrain = ultra && textureUnits > 8 && relief > 0;
    const skyUnit = wantTerrain ? 9 : 8;
    const canMapSky = textureUnits > skyUnit;

    // Out of GPU memory, or the context taken away: step the detail down and
    // start again, rather than leave a black hole where the Earth was.
    const stepDown = (why: string) => {
      if (!active) return;
      console.warn(`[earthglobe] ${why} at detail ${tier}`);
      if (tier === 0) {
        setFailed(true);
        return;
      }
      detailCeiling = tier - 1;
      setAttempt((n) => n + 1);
    };
    const onLost = () => stepDown("WebGL context lost");
    canvas.addEventListener("webglcontextlost", onLost);

    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(
        prog,
        compile(gl, gl.FRAGMENT_SHADER, fragmentSrc(hiRes, canMapSky)),
      );
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) ?? "link failed");
      }
    } catch (err) {
      console.warn("[earthglobe] shader error — globe hidden", err);
      setFailed(true);
      return;
    }
    gl.useProgram(prog);

    // One triangle pair covering the screen.
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(prog, name);
    const uCenter = u("uCenter");
    const uRadius = u("uRadius");
    const uEast = u("uEast");
    const uNorth = u("uNorth");
    const uFwd = u("uFwd");
    const uSun = u("uSun");
    const uSkyFocal = u("uSkyFocal");
    const uSkyEast = u("uSkyEast");
    const uSkyNorth = u("uSkyNorth");
    const uSkyFwd = u("uSkyFwd");
    const uFullSky = u("uFullSky");
    const uStarMapOn = u("uStarMapOn");
    if (canMapSky) gl.uniform1i(u("uStarMap"), skyUnit);
    gl.uniform1i(u("uDay"), 0);
    gl.uniform1i(u("uNight"), 1);
    gl.uniform1i(u("uCloudA"), 2);
    gl.uniform1i(u("uCloudB"), 3);
    const uCloudMix = u("uCloudMix");
    const uTime = u("uTime");
    gl.uniform1f(u("uShimmer"), shimmer ? 1 : 0);
    const uMoonDir = u("uMoonDir");
    const uMoonK = u("uMoonK");
    gl.uniform1i(u("uRelief"), 4);
    gl.uniform1i(u("uWater"), 5);
    // All of it at 1; toward 0 the thin cloud goes first, then the rest
    // thins out too.
    gl.uniform1f(u("uCloudCut"), (1 - cloudCover) * 0.75);
    // Set every frame: the clouds clear as the view leans in on a home.
    const uCloudAmt = u("uCloudAmt");
    const cloudAmt = Math.min(1, 0.25 + cloudCover * 1.5);
    gl.uniform1i(u("uInset"), 6);
    gl.uniform1i(u("uInsetNight"), 7);
    const uInsetK = u("uInsetK");
    gl.uniform4fv(u("uInsetBoxA"), INSETS.day.a.box);
    gl.uniform4fv(u("uInsetRectA"), INSETS.day.a.rect);
    gl.uniform4fv(u("uInsetBoxB"), INSETS.day.b.box);
    gl.uniform4fv(u("uInsetRectB"), INSETS.day.b.rect);
    gl.uniform4fv(u("uNightBoxA"), INSETS.night.a.box);
    gl.uniform4fv(u("uNightRectA"), INSETS.night.a.rect);
    gl.uniform4fv(u("uNightBoxB"), INSETS.night.b.box);
    gl.uniform4fv(u("uNightRectB"), INSETS.night.b.rect);
    gl.uniform1f(u("uReliefK"), relief);
    gl.uniform1i(u("uTerrain"), wantTerrain ? 8 : 6);
    gl.uniform1f(u("uTerrainX"), 4 * relief);
    const uTerrainK = u("uTerrainK");
    const uZoom = u("uZoom");
    gl.uniform1f(u("uGlint"), glint ? 1 : 0);
    gl.uniform1f(u("uShadow"), cloudShadows ? 1 : 0);
    // With mipmaps the big day map is read half a level sharp.
    gl.uniform1f(u("uDayBias"), hiRes ? -0.5 : 0);

    const uSkyGain = u("uSkyGain");
    gl.uniform1f(uSkyGain, 1);
    gl.clearColor(0, 0, 0, 1);

    // The flight draws its stars and galaxies with a program of its own,
    // after the pass above; this puts the globe's back for the next frame
    // and for the texture uploads, which arrive whenever they are ready.
    const restoreGlobe = () => {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    };
    const universe = flightTimes
      ? createUniverse(gl, flightTimes, radiusFrac, {
          alone: parts === "universe",
          restore: restoreGlobe,
        })
      : null;

    // Everything made on the GPU, to hand back when the globe steps aside.
    const textures: WebGLTexture[] = [];
    const makeTexture = (img: TexImageSource, unit: number, mipmaps = false) => {
      const tex = gl.createTexture()!;
      textures.push(tex);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      // No mipmaps as a rule: the longitude seam would pick a wrong level
      // along the date line and show as a hairline, and LINEAR is sharp
      // enough at 2048. The big day map does take them — it is drawn smaller
      // than life and would shimmer without — and the shader's seam fix goes
      // with it.
      if (mipmaps) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          gl.LINEAR_MIPMAP_LINEAR,
        );
        // Keeps the land crisp where it tilts away toward the limb.
        const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
        if (aniso) {
          gl.texParameterf(
            gl.TEXTURE_2D,
            aniso.TEXTURE_MAX_ANISOTROPY_EXT,
            Math.min(
              4,
              gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number,
            ),
          );
        }
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };

    /** A new image into the texture already on `unit` (from makeTexture). */
    const upload = (img: HTMLImageElement, unit: number, mipmaps = false) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    // True once the detail atlas is on its unit (ultra only), and the
    // terrain on its own.
    let detailOn = false;
    let terrainOn = false;
    // Every map is on the GPU and the first frame can be drawn.
    let ready = false;
    // The Earth's size in the last frame drawn, and where an ease between
    // the corner's size and the whole screen's starts from, and when
    // (CORNER_ZOOM).
    let lastZoom = 1;
    let zoomFrom = 1;
    let zoomSince = -Infinity;
    let lastDrawn: DrawMode = modeRef.current;
    let w = 0;
    let h = 0;

    // Cloud cover sits on two units: the map on show, and the one the next
    // map lands in. A fresh map is faded in over a few seconds rather than
    // swapped, so the weather never pops.
    const CLOUD_FADE_MS = 4000;
    let cloudUnit = 2; // the unit on show, or being faded up
    let cloudFadeAt = 0; // ms the fade toward `cloudUnit` began
    const cloudMix = (nowMs: number) => {
      const f = Math.min(1, (nowMs - cloudFadeAt) / CLOUD_FADE_MS);
      return cloudUnit === 3 ? f : 1 - f;
    };
    let shownLive: HTMLImageElement | null = null;
    let cloudTimer: ReturnType<typeof setTimeout> | undefined;
    let cloudWarned = false;
    // Asks for today's map now and every half hour after — a cheap ask, since
    // lib/liveClouds only fetches once the two-hour bucket moves on, and the
    // half hour is the retry when the fetch fails.
    const refreshClouds = () => {
      fetchLiveClouds(bigClouds)
        .then((img) => {
          if (!active || img === shownLive) return;
          const next = cloudUnit === 2 ? 3 : 2;
          upload(img, next, bigClouds);
          cloudUnit = next;
          cloudFadeAt = Date.now();
          shownLive = img;
        })
        .catch((err) => {
          if (cloudWarned) return;
          cloudWarned = true;
          console.warn("[earthglobe] live clouds unavailable — bundled map kept", err);
        })
        .finally(() => {
          if (active) {
            cloudTimer = setTimeout(refreshClouds, LIVE_CLOUDS_MAX_AGE_MS / 4);
          }
        });
    };

    // Drawn at the screen's own pixels, not CSS ones — on a high-density
    // display the globe would otherwise be drawn at half size and stretched.
    // Capped at 2: beyond that the GPU works four times as hard for nothing
    // the eye can see. Everything below is still laid out in CSS pixels.
    //
    // The globe's own canvas can be drawn below that (`scale`, set by the
    // pacer when frames run late) and stretched to fit: GL pixels per CSS
    // pixel are `gpx`. The labels' canvas always keeps the screen's density,
    // so the writing stays sharp whatever the globe does.
    // In the corner (`res`) it is drawn at a quarter of that again.
    let dpr = 1;
    let scale = 1;
    let res = modeRef.current === "small" ? CORNER_RES : 1;
    let gpx = 1;
    const uDpr = u("uDpr");
    const uSkyN = u("uSkyN");
    const sizeGl = () => {
      gpx = dpr * scale * res;
      canvas.width = Math.round(w * gpx);
      canvas.height = Math.round(h * gpx);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uDpr, gpx);
    };
    const resize = () => {
      w = canvas.clientWidth || window.innerWidth;
      h = canvas.clientHeight || window.innerHeight;
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      labels.width = Math.round(w * dpr);
      labels.height = Math.round(h * dpr);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The canvas is wiped by its new size: the corner's names with it.
      namesKey = "";
      namesBoxes = [];
      sizeGl();
    };

    // Text widths, measured once each: the names and dates never change and
    // the clocks once a second, but every label was measured every frame —
    // the biggest piece of the frame's own work. Font sizes come in quarter
    // pixels (`fpx`), so a zoom does not mint a new size each frame.
    const widths = new Map<string, number>();
    // The corner each place's `callout` box took last frame (an index into
    // its spots in the frame), kept while it stays clear.
    const calloutCorner = new Map<string, number>();
    const textWidth = (font: string, text: string): number => {
      const key = `${font}\u0000${text}`;
      let width = widths.get(key);
      if (width === undefined) {
        lctx.font = font;
        width = lctx.measureText(text).width;
        if (widths.size > 4000) widths.clear();
        widths.set(key, width);
      }
      return width;
    };

    // One clock and one calendar per zone. Every timed pin shows its date
    // beside the time, so a place still on yesterday while another has its
    // morning reads at a glance.
    const zones = Array.from(
      new Set(pinned.flatMap((p) => (p.timeZone ? [p.timeZone] : []))),
    );
    const timeFmt = new Map(
      zones.map((tz) => [
        tz,
        new Intl.DateTimeFormat("nb-NO", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: tz,
        }),
      ]),
    );
    const dateFmt = new Map(
      zones.map((tz) => [
        tz,
        new Intl.DateTimeFormat("nb-NO", {
          month: "long",
          day: "numeric",
          timeZone: tz,
        }),
      ]),
    );

    // Where the turn has got to: from the cycle (visitAt) — but through a
    // half-time pause it runs on from wherever it was, since the cycle may
    // have the globe off for those minutes.
    let lastSpin: number | null = null;
    let pause: { at: number; spin: number } | null = null;
    const spinAt = (nowMs: number): number => {
      let spin: number;
      if (breakRef.current) {
        if (!pause) {
          pause = {
            at: nowMs,
            spin:
              lastSpin ??
              visitAt(nowMs, steady, cycleMs, visibleMs, hiddenMs).spinMs,
          };
        }
        spin = pause.spin + (nowMs - pause.at);
      } else {
        pause = null;
        spin = visitAt(nowMs, steady, cycleMs, visibleMs, hiddenMs).spinMs;
      }
      lastSpin = spin;
      return spin;
    };

    // Small in the corner between visits the Earth turns on at an even pace
    // from where the visit left it: so many whole turns over the gap that
    // the next visit opens exactly where this one closed, as it always has.
    // Even, because the focus's re-timing of the turn (`pace`) is for the
    // lean-ins and the flight, which the corner has none of.
    const cornerTurns = Math.max(1, Math.round((CORNER_PACE * hiddenMs) / periodMs));
    const cornerFacing = (nowMs: number): number => {
      const v = visitAt(nowMs, steady, cycleMs, visibleMs, hiddenMs);
      // Through a gap the spin stands where the visit ended.
      const from = facingLon(v.spinMs, periodMs, pace);
      if (v.on || hiddenMs <= 0) return from;
      return from - (2 * Math.PI * cornerTurns * v.sinceSwitch) / hiddenMs;
    };
    // The homes (`highlight`: Bergen and Wenzhou) are named in the corner as
    // they come round, with their date and time, as on the whole globe.
    const homes = pinned.filter((p) => p.highlight && !p.region);
    // Each is written on the side away from the others, so two in view
    // never run into each other: to the left of a home with another less
    // than half the world east of it (Bergen, west of Wenzhou), to the
    // right of the rest. Fixed per home, so no name jumps across its dot.
    const eastOf = (a: EarthPlace, b: EarthPlace) =>
      (((a.lon - b.lon) % 360) + 540) % 360 - 180 > 0;
    const writeLeft = homes.map((p) => homes.some((q) => q !== p && eastOf(q, p)));
    // On the labels' canvas, drawn again only when they have moved, faded
    // or ticked on (`namesKey`), and wiped by the boxes they took rather
    // than the whole canvas.
    let namesKey = "";
    let namesBoxes: [number, number, number, number][] = [];
    const drawCornerNames = (
      now: Date,
      cx: number,
      cy: number,
      R: number,
      east: Vec3,
      north: Vec3,
      fwd: Vec3,
    ) => {
      // Where each home is, and how much of it shows: coming in over the
      // horizon and going round the back, as on the whole globe.
      const spots = homes.flatMap((home, k) => {
        const P = toVec(home.lat * DEG, home.lon * DEG);
        const depth = dot3(P, fwd);
        if (depth < 0.08) return []; // round the back of the world
        const tz = home.timeZone;
        return [
          {
            name: home.name,
            left: writeLeft[k],
            date: tz ? (dateFmt.get(tz)?.format(now) ?? "") : "",
            time: tz ? (timeFmt.get(tz)?.format(now) ?? "") : "",
            x: cx + dot3(P, east) * R,
            y: cy - dot3(P, north) * R,
            a: Math.min(1, (depth - 0.08) / 0.2),
          },
        ];
      });
      const key = spots
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.a.toFixed(2)},${p.time}`)
        .join(" ");
      if (key === namesKey) return;
      namesKey = key;
      for (const [x, y, bw, bh] of namesBoxes) lctx.clearRect(x, y, bw, bh);
      namesBoxes = [];
      if (!spots.length) return;
      const px = h * CORNER_NAME_SIZE;
      const datePx = h * CORNER_DATE_SIZE;
      const timePx = h * CORNER_TIME_SIZE;
      const nameFont = `800 ${px}px Nunito, sans-serif`;
      const dateFont = `600 ${datePx}px Nunito, sans-serif`;
      const timeFont = `700 ${timePx}px Nunito, sans-serif`;
      const dotR = px * 0.28;
      const pad = px * 0.7;
      lctx.save();
      lctx.textBaseline = "middle";
      lctx.textAlign = "left";
      for (const { name, left, date, time, x, y, a } of spots) {
        lctx.globalAlpha = a;
        // The home's gold dot, as on the whole globe, without the pulse.
        lctx.beginPath();
        lctx.arc(x, y, dotR, 0, Math.PI * 2);
        lctx.fillStyle = "#ffd96a";
        lctx.fill();
        lctx.lineWidth = px * 0.09;
        lctx.strokeStyle = "#ffffff";
        lctx.stroke();
        // Beside the dot, the name in gold and under it the date and the
        // time, as on the whole globe; lined up on the dot's side when
        // written to its left. Kept inside the corner: by its edge the
        // writing slides in over the dot, which is fading over the horizon
        // by then.
        lctx.font = nameFont;
        const nameW = lctx.measureText(name).width;
        lctx.font = dateFont;
        const dateW = date ? lctx.measureText(date).width : 0;
        lctx.font = timeFont;
        const timeW = time ? lctx.measureText(time).width : 0;
        const gap = datePx * 0.45;
        const clockW = dateW + (date && time ? gap : 0) + timeW;
        const blockW = Math.max(nameW, clockW);
        const tx = left
          ? Math.max(px, x - px * 0.55 - blockW)
          : Math.min(x + px * 0.55, w - px - blockW);
        // Right-aligned on the dot's side when written to its left.
        const nameX = left ? tx + blockW - nameW : tx;
        const clockX = left ? tx + blockW - clockW : tx;
        const nameY = clockW ? y - px * 0.45 : y;
        const clockY = y + px * 0.7;
        lctx.shadowColor = "rgba(0, 0, 0, 0.9)";
        lctx.shadowBlur = px * 0.35;
        lctx.font = nameFont;
        lctx.fillStyle = "#ffd96a";
        lctx.fillText(name, nameX, nameY);
        if (date) {
          lctx.font = dateFont;
          lctx.fillStyle = "rgba(255, 255, 255, 0.7)";
          lctx.fillText(date, clockX, clockY);
        }
        if (time) {
          lctx.font = timeFont;
          lctx.fillStyle = "rgba(255, 255, 255, 0.92)";
          lctx.fillText(time, clockX + dateW + (date ? gap : 0), clockY);
        }
        lctx.shadowBlur = 0;
        const boxL = Math.min(tx, x - dotR) - pad;
        const boxR = Math.max(tx + blockW, x + dotR) + pad;
        const top = Math.min(nameY - px * 0.6, y - dotR) - pad;
        const bottom = (clockW ? clockY + timePx * 0.6 : y + px * 0.6) + pad;
        namesBoxes.push([boxL, top, boxR - boxL, bottom - top]);
      }
      lctx.restore();
    };

    // Orbital positions barely move over 30 s. The camera and sidereal
    // rotation still use the current time on every frame.
    let skyAt = -Infinity;
    let sky: ReturnType<typeof skyPositions> = [];
    let toJ2000 = precessToJ2000(new Date());
    let panoramaFrame: PanoramaFrame | null = null;
    let panoramaTurn = 0;

    /** Draw the frame for wall-clock time `nowMs` (the refresh it will be
     *  shown on); returns ms until the next one is worth drawing. */
    const frame = (nowMs: number): number => {
      const now = new Date(nowMs);
      // Nothing new while the last frame stands: at the end of a visit, and
      // while it moves down into the corner.
      const mode = modeRef.current;
      if (mode === "hold") return 500;
      // Small in the corner it is the Earth part alone: no flight, no
      // lean-ins, nothing written on it.
      const small = mode === "small";
      const travel = small || !universe?.alive() ? null : universe;
      const quietHour = !alwaysOn && isLowActivityWindow(now);
      // A moment of the flight named for a look (`?globe&space=…`), or the
      // universe part playing on its own: the turn is set to match it.
      const previewAt = travel?.shownAt(quietHour);
      const quiet = previewAt === undefined && quietHour;
      // In a quiet window the spin stops, facing the first place (home); it
      // picks the turn up again from the clock when the window closes.
      const facing =
        previewAt !== undefined && travel
          ? travel.clock.lonAt(previewAt) * DEG
          : FORCED_LON !== null
            ? FORCED_LON * DEG
            : quiet
              ? pinned[0].lon * DEG
              : small
                ? cornerFacing(nowMs)
                : facingLon(spinAt(nowMs), periodMs, pace);
      // Where the flight is, if the turn has reached it.
      const flightAt = travel ? (previewAt ?? travel.clock.at(facing / DEG)) : null;
      // As a focus comes round the view leans in: the Earth grows and the
      // camera tips toward that place's latitude, then both ease back as it
      // passes. Driven by the longitude facing us, so it is as smooth as the
      // turn itself and needs no clock of its own.
      let zoom = 1;
      let tilt = viewLat;
      let skyWide = 1;
      let fullSkyPull = 0;
      const weights = small ? focus.map(() => 0) : focusWeights(focus, facing / DEG);
      focus.forEach((f, k) => {
        const pull = weights[k];
        // A focus that flies leaves the size of the Earth and the width of
        // the sky to the flight. They count again if the flight is off.
        if (!(f.spaceFlight && travel)) {
          zoom += ((f.zoom ?? 1) - 1) * pull;
          skyWide += ((f.skyWide ?? 1) - 1) * pull;
          if (f.fullSky) fullSkyPull += pull;
        }
        if (f.viewLat !== undefined) tilt += (f.viewLat * DEG - viewLat) * pull;
      });
      // Bigger in the corner, and eased into and out of that size.
      if (small) zoom = CORNER_ZOOM;
      const easing = (performance.now() - zoomSince) / ZOOM_EASE_MS;
      if (easing < 1) {
        const k = Math.max(0, easing);
        zoom = zoomFrom + (zoom - zoomFrom) * k * k * (3 - 2 * k);
      }
      lastZoom = zoom;
      const v = { lat: tilt, lon: facing };
      let fwd = toVec(v.lat, v.lon);
      let east: Vec3 = [-Math.sin(v.lon), Math.cos(v.lon), 0];
      let north: Vec3 = [
        -Math.sin(v.lat) * Math.cos(v.lon),
        -Math.sin(v.lat) * Math.sin(v.lon),
        Math.cos(v.lat),
      ];
      // Everything in the sky, and the turn from sky to Earth-fixed axes.
      const g = gmst(now);
      if (Math.abs(now.getTime() - skyAt) >= 30_000) {
        sky = skyPositions(now);
        toJ2000 = precessToJ2000(now);
        skyAt = now.getTime();
      }
      const skyDir = (ra: number, dec: number) => toVec(dec, ra - g);
      const sunPos = sky.find((b) => b.body === "sun")!;
      const sun = { lat: sunPos.dec, lon: sunPos.ra - g };
      const sunDir = toVec(sun.lat, sun.lon);
      // The Moon lights the night side: how much of its face is lit (0 new,
      // 1 full), and its light on the Earth, which falls off far faster than
      // that — a half moon gives about a tenth of a full one's.
      const moonPos = sky.find((b) => b.body === "moon")!;
      const moonDir = skyDir(moonPos.ra, moonPos.dec);
      const moonKm = moonPos.distanceKm ?? DEFAULT_MOON_KM;
      const phase = (1 - dot3(sunDir, moonDir)) / 2;
      const cx = w / 2;
      // Raised above the middle (`centerY`) to leave the foot of the screen
      // to the photo strip. The sky is laid out round the same point, so
      // stars, Sun, Moon and planets all move up with the Earth.
      const cy = h * centerY;
      const ease = (a: number, b: number, x: number) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      let fullSky = ease(0.65, 0.95, fullSkyPull);
      if (fullSky > 0) {
        panoramaFrame ??= framePanorama(sky);
        // Keep the join fixed in the sky during this pass. Unwrap the
        // turn so that crossing the dateline cannot flip the lens mid-zoom.
        const change = panoramaFrame.seam - (v.lon + g) - panoramaTurn;
        panoramaTurn += Math.atan2(Math.sin(change), Math.cos(change));
      } else {
        panoramaFrame = null;
        panoramaTurn = 0;
      }
      // The sky is seen from level with the equator, on the same heading as
      // the globe. The globe itself is tipped 25° north so Norway reads, but
      // a camera tipped that way looks past the Earth into the SOUTHERN sky,
      // while the Sun, Moon and planets all travel close to the sky's equator
      // — so they ran along the top edge, under the football panel, or never
      // came into frame at all. From level, their band crosses the open middle
      // of the screen.
      const skyLon = v.lon + fullSky * panoramaTurn;
      let skyFwd = toVec(0, skyLon);
      let skyEast: Vec3 = [-skyFwd[1], skyFwd[0], 0];
      let skyNorth: Vec3 = [0, 0, 1];

      // The flight, while the turn is in it: the camera leaves the globe's
      // own place and facing, and from here on it is the flight's Earth and
      // the flight's sky that are drawn — the same ones, to begin with.
      const flying: FlightFrame | null =
        travel && flightAt !== null
          ? travel.frame({
              at: flightAt, now, w, h, cx, cy, dpr: gpx,
              globe: { right: east, up: north, back: fwd }, zoom,
              sky: { right: skyEast, up: skyNorth, back: skyFwd },
              gmst: g, toJ2000, moonDir, moonKm,
            })
          : null;
      setSpaceFlightActive(flying !== null);
      // The normal globe is drawn without perspective, so give it the
      // equivalent camera distance used to start and end the flight.
      if (!small) {
        showDistance?.(flying?.awayKm ?? restDistance(radiusFrac, zoom), performance.now());
      }
      if (flying) {
        zoom = flying.zoom;
        ({ right: east, up: north, back: fwd } = flying.earth);
        ({ right: skyEast, up: skyNorth, back: skyFwd } = flying.sky);
        // The flight sees the sky through the ordinary lens.
        skyWide = 1 + (skyWide - 1) * (1 - flying.hold);
        fullSky *= 1 - flying.hold;
      }
      const R = h * radiusFrac * zoom;
      // In the corner nothing is written, and the canvas was cleared on the
      // way in (`applyMode`).
      if (!small) lctx.clearRect(0, 0, w, h);
      // A focus can open the field wider (`skyWide`), to take in more of
      // the planets at once while the Earth stands back among them.
      const lens = makeSkyLens(w, h, cy, skyWide, fullSky, panoramaFrame?.n);
      // Rotate the camera basis once on the CPU to sample NASA's J2000
      // map. The directions on the label canvas are still Earth-fixed.
      const cg = Math.cos(g), sg = Math.sin(g);
      const starAxis = ([x, y, z]: Vec3) => toJ2000([cg * x - sg * y, sg * x + cg * y, z]);

      gl.uniform2f(uCenter, cx * gpx, (h - cy) * gpx);
      // Past a speck, the shader's Earth is put out of the way: the flight
      // draws a dot where it really is, which is no longer the middle.
      gl.uniform1f(uRadius, (flying && !flying.earthShown ? 1e-4 : R) * gpx);
      gl.uniform1f(uSkyGain, flying ? flying.skyGain : 1);
      gl.uniform3fv(uEast, east);
      gl.uniform3fv(uNorth, north);
      gl.uniform3fv(uFwd, fwd);
      gl.uniform3fv(uSun, sunDir);
      gl.uniform3fv(uMoonDir, moonDir);
      gl.uniform1f(uMoonK, nightLand * phase ** 3);
      gl.uniform3f(uSkyFocal, lens.across * gpx, lens.above * gpx, lens.below * gpx);
      gl.uniform1f(uSkyN, lens.n);
      gl.uniform1f(uFullSky, fullSky);
      gl.uniform3fv(uSkyEast, starAxis(skyEast));
      gl.uniform3fv(uSkyNorth, starAxis(skyNorth));
      gl.uniform3fv(uSkyFwd, starAxis(skyFwd));
      gl.uniform1f(uCloudMix, cloudMix(now.getTime()));
      // Leaning in on a home the view comes down through the weather: the
      // clouds and their shadows are gone by a zoom of 3, so the land below
      // is clear. And the sharp atlas takes over from the stretched world
      // map between 2 and 4, while the stretch is still slight.
      gl.uniform1f(uCloudAmt, cloudAmt * (1 - ease(1.5, 3, zoom)));
      gl.uniform1f(uInsetK, detailOn ? ease(2, 4, zoom) : 0);
      // The terrain map has no mipmaps, so it waits until it is drawn about
      // life size or bigger: from a zoom of 3, in full by 5.
      gl.uniform1f(uTerrainK, terrainOn ? ease(3, 5, zoom) : 0);
      gl.uniform1f(uZoom, zoom);
      // Wrapped: a float cannot hold the epoch to the fraction of a second.
      gl.uniform1f(uTime, (now.getTime() % 1_000_000) / 1000);
      // Out among the galaxies there is neither an Earth nor our own night
      // sky to draw: the screen is wiped black and the whole pass saved.
      if (flying && !flying.earthShown && flying.skyGain <= 0) {
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      if (flying) travel?.paint(flying);
      /** The flight's orbits, planets and names, over everything else. */
      const drawSpace = () => {
        if (flying) travel?.annotate(lctx, flying);
      };
      // Small in the corner: the Earth turning, and the homes named on it.
      if (small) {
        drawCornerNames(now, cx, cy, R, east, north, fwd);
        return quiet ? 1000 : CORNER_FRAME_MS;
      }

      // Sky bodies, then pins and local times, on a 2D layer above the globe.
      const sc = h / 1080;
      // The writing grows with the Earth, all the way in: about half size
      // with the Earth at its ordinary size, growing as the view leans in on
      // a home and full size (sc) only at the deepest zoom; smaller again as
      // the Earth stands back among the planets. Never below 7 px at 1080p,
      // so the smallest line can still be read. The pins, the aircraft and
      // the Sun, Moon and planets themselves keep their size.
      const tsc =
        textGrow > 0
          ? sc * Math.min(1, Math.max(0.4, 0.55 * Math.pow(zoom, textGrow)))
          : sc;
      /** A font size: `base` px at 1080p, grown or shrunk with the Earth. */
      const fpx = (base: number) =>
        Math.round(Math.max(base * tsc, 7 * sc) * 4) / 4;
      // The whole-sky view shows directions, not distances. The Moon's
      // distance beside its name makes that plain.
      const moonName =
        fullSky >= 1 && moonPos.distanceKm !== undefined
          ? `${BODY.moon.name} · ${(Math.round(moonPos.distanceKm / 1000) * 1000).toLocaleString("nb-NO")} km unna`
          : undefined;
      const labelPx = fpx(17) * (1 - fullSky) + 14 * sc * fullSky;
      // The globe's own Sun, Moon and planets, drawn far bigger than life,
      // give way to the real ones as the flight leaves.
      const skyAlpha = flying ? flying.globeSky : 1;
      // The constellations under them, faint (globe/constellations.ts). They
      // stay with the stars on the flight out, as the Earth shrinks away
      // behind: from anywhere among the planets the sky has the same
      // figures, which only come apart out among the stars, where the
      // stars themselves fade (the flight's skyGain). They give way in the
      // whole-sky view, where the planets are spread out of their places.
      const figuresAlpha = constellations
        ? (flying ? flying.skyGain : 1) * (1 - fullSky)
        : 0;
      if (figuresAlpha > 0.01) {
        lctx.save();
        lctx.globalAlpha = figuresAlpha;
        // How far up the photo strip reaches (lib/photoStrip.ts), if it is up.
        const strip = getPhotoStripTop();
        drawConstellations(lctx, {
          cx, cy, R: flying && !flying.earthShown ? 0 : R, sc, w, h,
          east: skyEast, north: skyNorth, fwd: skyFwd, lens, gmst: g,
          bodies: sky.map((b) => skyDir(b.ra, b.dec)),
          floor: h - Math.max(0, strip),
          avoid: showDistance ? [distanceRulerBox(w, h)] : [],
        });
        lctx.restore();
      }
      if (skyAlpha > 0) {
        lctx.save();
        lctx.globalAlpha = skyAlpha;
        drawSky(lctx, sky.map((b) => ({ body: b.body, dir: skyDir(b.ra, b.dec) })), {
          cx, cy, R, sc, labelPx, moonName,
          w, h, east: skyEast, north: skyNorth, fwd: skyFwd, lens,
        });
        lctx.restore();
      }
      // With the Earth small, the pins and routes would cover more of it
      // than they explain. They fade as the camera draws back.
      const mapAlpha = ease(0.13, 0.45, zoom);
      if (mapAlpha === 0) {
        drawSpace();
        return quiet ? 1000 : interval;
      }
      // China's border, a fine gold line round the whole country — the land
      // borders as well as the coast, Taiwan and Hainan — and the nine dashes
      // in the South China Sea, by day and by night, under the flights and
      // the names. The pen lifts where it goes round the back.
      if (chinaRings.length > 0) {
        lctx.save();
        lctx.globalAlpha = mapAlpha;
        lctx.lineJoin = "round";
        lctx.lineCap = "round";
        lctx.setLineDash([]);
        lctx.beginPath();
        const traced = [
          ...chinaRings.map((ring) => ({ pts: ring, closed: true })),
          ...chinaDashes.map((dash) => ({ pts: dash, closed: false })),
        ];
        for (const { pts: ring, closed } of traced) {
          let pen = false;
          const n = closed ? ring.length + 1 : ring.length;
          for (let i = 0; i < n; i++) {
            const P = ring[i % ring.length]; // closed: back to the start
            if (dot3(P, fwd) < 0.02) {
              pen = false;
              continue;
            }
            const x = cx + dot3(P, east) * R;
            const y = cy - dot3(P, north) * R;
            if (pen) lctx.lineTo(x, y);
            else lctx.moveTo(x, y);
            pen = true;
          }
        }
        // A soft dark edge first, so the gold still reads over bright
        // desert and snow by day; then the line itself.
        const lw = 1.1 * Math.max(sc, 0.75);
        lctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
        lctx.lineWidth = lw * 2.6;
        lctx.stroke();
        lctx.strokeStyle = "rgba(255, 214, 110, 0.72)";
        lctx.lineWidth = lw;
        lctx.stroke();
        lctx.restore();
      }
      // Real flights, where they are this minute (lib/flights): a small
      // aircraft pointing the way it is going, its name beside it, the path
      // it has really flown behind it and its likely way on ahead. One that has not been heard for a
      // while is drawn dimmer — that position is reckoned, not seen.
      // What the flights and their names cover, so that the names keep clear
      // of each other and the place labels below keep clear of them all.
      const flightBoxes: [number, number, number, number][] = [];
      if (flights) {
        const named: {
          x: number;
          y: number;
          alpha: number;
          text: string;
          sub: string | null;
        }[] = [];
        const see = (P: Vec3) => ({
          x: cx + dot3(P, east) * R,
          y: cy - dot3(P, north) * R,
          depth: dot3(P, fwd),
        });
        lctx.lineCap = "round";
        /** A path over the globe, lifted off the paper wherever it goes
         *  round the back of the world. */
        const line = (
          path: Vec3[],
          dash: number[],
          color: string,
          width: number,
        ) => {
          if (path.length < 2) return;
          lctx.setLineDash(dash.map((d) => d * sc));
          lctx.strokeStyle = color;
          lctx.lineWidth = width * sc;
          lctx.beginPath();
          let pen = false;
          for (const P of path) {
            const q = see(P);
            if (q.depth < 0.05) {
              pen = false;
            } else if (pen) {
              lctx.lineTo(q.x, q.y);
            } else {
              lctx.moveTo(q.x, q.y);
              pen = true;
            }
          }
          lctx.stroke();
        };
        for (const f of flightsNow(now.getTime(), flights)) {
          const at = see(f.pos);
          if (at.depth < 0.05) continue; // round the back of the world
          const alpha =
            mapAlpha * Math.min(1, (at.depth - 0.05) / 0.15) * (f.estimated ? 0.6 : 1);
          lctx.globalAlpha = alpha;
          // Where it has been is drawn as a thin solid line, all the way back
          // to the airport it left — a little fainter over a leg where
          // nobody heard it, still solid. The way still to go is only the
          // corridor its airline is known to use, so it is dashed: a
          // likelihood, not a fact.
          for (const stretch of f.flown) {
            if (stretch.heard) {
              line(stretch.path, [], "rgba(160, 215, 255, 0.6)", 0.9);
            } else {
              for (let i = 0; i + 1 < stretch.path.length; i++) {
                line(
                  arc(stretch.path[i], stretch.path[i + 1]),
                  [],
                  "rgba(160, 215, 255, 0.45)",
                  0.9,
                );
              }
            }
          }
          for (let i = 0; i + 1 < f.ahead.length; i++) {
            line(
              arc(f.ahead[i], f.ahead[i + 1]),
              [4, 4],
              "rgba(160, 215, 255, 0.45)",
              0.8,
            );
          }
          lctx.setLineDash([]);
          // The aircraft, nose along its course as it appears on screen.
          const heading = Math.atan2(
            -dot3(f.dir, north),
            dot3(f.dir, east),
          );
          lctx.save();
          lctx.translate(at.x, at.y);
          lctx.rotate(heading);
          lctx.scale(sc, sc);
          lctx.beginPath();
          lctx.moveTo(8, 0); // nose
          lctx.lineTo(1, -1.6);
          lctx.lineTo(-2, -7); // wing tip
          lctx.lineTo(-4, -7);
          lctx.lineTo(-2.5, -1.4);
          lctx.lineTo(-6, -1);
          lctx.lineTo(-7.5, -3.6); // tail
          lctx.lineTo(-8.5, -3.6);
          lctx.lineTo(-8, 0);
          lctx.lineTo(-8.5, 3.6);
          lctx.lineTo(-7.5, 3.6);
          lctx.lineTo(-6, 1);
          lctx.lineTo(-2.5, 1.4);
          lctx.lineTo(-4, 7);
          lctx.lineTo(-2, 7);
          lctx.lineTo(1, 1.6);
          lctx.closePath();
          lctx.shadowColor = "rgba(0, 0, 0, 0.9)";
          lctx.shadowBlur = 4;
          lctx.fillStyle = "#ffffff";
          lctx.fill();
          lctx.restore();
          lctx.globalAlpha = 1;
          flightBoxes.push([
            at.x - 9 * sc,
            at.y - 9 * sc,
            at.x + 9 * sc,
            at.y + 9 * sc,
          ]);
          named.push({
            x: at.x,
            y: at.y,
            alpha,
            text: f.label,
            sub: flights.eta ?? true ? etaText(f, now, flights) : null,
          });
        }
        // The names, once every aircraft is down: each goes to the corner of
        // its aircraft where it lands on least — flights bunch up on the way
        // in to the same airport, and three names on one spot read as none.
        if (flights.labels ?? true) {
          const nameFont = `600 ${fpx(12.5)}px Nunito, sans-serif`;
          const subFont = `600 ${fpx(10.5)}px Nunito, sans-serif`;
          lctx.textAlign = "left";
          lctx.textBaseline = "middle";
          lctx.shadowColor = "rgba(0, 0, 0, 0.9)";
          lctx.shadowBlur = 6 * tsc;
          const lh = fpx(12.5) * 1.2;
          const lh2 = fpx(10.5) * 1.15; // the arrival line, under the name
          for (const n of named) {
            let tw = textWidth(nameFont, n.text);
            if (n.sub) tw = Math.max(tw, textWidth(subFont, n.sub));
            const th = lh + (n.sub ? lh2 : 0);
            let best: [number, number, number, number] | null = null;
            let bestCost = Infinity;
            // Nearest corners first, then a line further out, above and below.
            for (const dy of [-10, 10, -25, 25, -40, 40]) {
              for (const left of [false, true]) {
                const x0 = left ? n.x - 11 * sc - tw : n.x + 11 * sc;
                const y0 = n.y + dy * sc - lh / 2;
                const box: [number, number, number, number] = [
                  x0,
                  y0,
                  x0 + tw,
                  y0 + th,
                ];
                const cost = flightBoxes.reduce(
                  (sum, b) =>
                    sum +
                    Math.max(0, Math.min(box[2], b[2]) - Math.max(box[0], b[0])) *
                      Math.max(0, Math.min(box[3], b[3]) - Math.max(box[1], b[1])),
                  0,
                );
                if (cost < bestCost) {
                  best = box;
                  bestCost = cost;
                }
              }
              if (bestCost === 0) break;
            }
            if (!best) continue;
            flightBoxes.push(best);
            lctx.globalAlpha = n.alpha;
            // Beside the aircraft the lines hug it: a left-hand label ends
            // at the aircraft, a right-hand one starts there.
            const leftOf = best[0] < n.x;
            lctx.font = nameFont;
            const nameW = textWidth(nameFont, n.text);
            lctx.fillStyle = "rgba(225, 240, 255, 0.92)";
            lctx.fillText(
              n.text,
              leftOf ? best[2] - nameW : best[0],
              best[1] + lh / 2,
            );
            if (n.sub) {
              lctx.font = subFont;
              const subW = textWidth(subFont, n.sub);
              lctx.fillStyle = "rgba(225, 240, 255, 0.7)";
              lctx.fillText(
                n.sub,
                leftOf ? best[2] - subW : best[0],
                best[1] + lh + lh2 / 2,
              );
            }
          }
          lctx.shadowBlur = 0;
          lctx.globalAlpha = 1;
        }
      }

      // Every pin first, then the labels — so each label can be put on the
      // side of its pin where it lands on nothing already down.
      type Run = { text: string; font: string; color: string };
      type Line = { runs: Run[]; widths: number[]; width: number; h: number };
      type Label = {
        place: EarthPlace;
        x: number;
        y: number;
        alpha: number;
        big: boolean;
        region: boolean;
        lines: Line[];
        width: number;
        height: number;
      };
      const font = (weight: number, px: number) =>
        `${weight} ${fpx(px)}px Nunito, sans-serif`;
      const space = 6 * tsc; // between the date and the time
      const pulse = (now.getTime() % 1500) / 1500; // 0..1, every 1.5 s
      const labels: Label[] = [];
      for (const place of pinned) {
        const P = toVec(place.lat * DEG, place.lon * DEG);
        const dot = (a: number[], b: number[]) =>
          a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const depth = dot(P, fwd);
        if (depth < 0.08) continue; // round the back of the world
        const x = cx + dot(P, east) * R;
        const y = cy - dot(P, north) * R;
        // Fades in as it comes over the horizon, and a `minZoom` place as
        // the zoom reaches it.
        const alpha =
          mapAlpha *
          Math.min(1, (depth - 0.08) / 0.2) *
          (place.minZoom ? ease(place.minZoom - 1, place.minZoom, zoom) : 1);
        if (alpha <= 0) continue;
        lctx.globalAlpha = alpha;
        // Home (`highlight`): a small gold beacon — a ring swells out of the
        // dot and fades, every second and a half — with the name in gold.
        // Everywhere else: a small red pin. All of it kept small: a pin that
        // hides the place it marks is no use.
        const region = place.region ?? false;
        const big = !region && (place.highlight ?? false);
        // A region has no pin: its name alone marks the area.
        if (!region) {
          if (big) {
            lctx.beginPath();
            lctx.arc(x, y, (5 + 10 * pulse) * sc, 0, Math.PI * 2);
            lctx.strokeStyle = `rgba(255, 200, 60, ${0.7 * (1 - pulse)})`;
            lctx.lineWidth = 1.5 * sc;
            lctx.stroke();
          } else {
            lctx.beginPath();
            lctx.arc(x, y, 7 * sc, 0, Math.PI * 2);
            lctx.fillStyle = "rgba(255, 90, 90, 0.28)";
            lctx.fill();
          }
          lctx.beginPath();
          lctx.arc(x, y, (big ? 4 : 3) * sc, 0, Math.PI * 2);
          lctx.fillStyle = big
            ? `rgba(255, 200, 60, ${0.55 + 0.45 * (1 - pulse)})`
            : "#ff4d4d";
          lctx.fill();
          lctx.lineWidth = 1.5 * sc;
          lctx.strokeStyle = "#ffffff";
          lctx.stroke();
        }

        // Everything but a home is written in gold, a deeper one than the
        // home's #ffd96a so the home still stands out, or in white where the
        // place asks for it (`labelTone`). A region's name is quieter than a
        // city's either way.
        const white = place.labelTone === "white";
        const tone = white ? "255, 255, 255" : "255, 204, 84";
        const nameColor = `rgba(${tone}, ${region ? 0.62 : white ? 0.88 : 0.95})`;
        const pinyinColor = `rgba(${tone}, ${region ? 0.62 : 0.8})`;
        // Measure the name, pronunciation and clock together so the label
        // avoids other places as one block. `h` is a line's height at 1080p.
        const runLines: { runs: Run[]; h: number; px: number }[] = [
          {
            runs: [
              big
                ? { text: place.name, font: font(800, 22), color: "#ffd96a" }
                : region
                  ? {
                      // Spaced out and quieter than a city's name, as on a
                      // map, so it reads as the area rather than a point.
                      text: [...place.name].join("\u2005"),
                      font: font(700, 16),
                      color: nameColor,
                    }
                  : {
                      text: place.name,
                      font: font(600, 17),
                      color: nameColor,
                    },
            ],
            h: big ? 24 : region ? 18 : 19,
            px: big ? 22 : region ? 16 : 17,
          },
        ];
        if (place.pinyin) {
          const px = big ? 16 : region ? 13 : 14;
          runLines.push({
            runs: [
              {
                text: place.pinyin,
                font: font(600, px),
                color: big ? "#ffe5a0" : pinyinColor,
              },
            ],
            h: px + 2,
            px,
          });
        }
        if (place.timeZone) {
          runLines.push({
            runs: [
              {
                text: dateFmt.get(place.timeZone)?.format(now) ?? "",
                font: font(600, 13),
                color: "rgba(255, 255, 255, 0.7)",
              },
              {
                text: timeFmt.get(place.timeZone)?.format(now) ?? "",
                font: font(700, big ? 18 : 15),
                color: "rgba(255, 255, 255, 0.92)",
              },
            ],
            h: big ? 20 : 17,
            px: big ? 18 : 15,
          });
        }
        const lines = runLines.map(({ runs, h: lh, px }) => {
          const widths = runs.map((r) => textWidth(r.font, r.text));
          const width =
            widths.reduce((s, wd) => s + wd, 0) + space * (runs.length - 1);
          return { runs, widths, width, h: (lh * fpx(px)) / px };
        });
        labels.push({
          place,
          x,
          y,
          alpha,
          big,
          region,
          lines,
          width: Math.max(...lines.map((l) => l.width)),
          height: lines.reduce((s, l) => s + l.h, 0),
        });
      }
      lctx.globalAlpha = 1;

      // Each label takes the first clear spot of: its first-choice side
      // (`labelSide`, else right), the other side, below the pin, above it —
      // clear meaning on no pin and no label already placed. With none clear
      // it takes the one that lands on least. The homes choose first, so they
      // hold their ground and the rest go round them — wherever the turn has
      // brought them, and however close the limb has squeezed them.
      type Box = [number, number, number, number]; // x0, y0, x1, y1
      const taken: Box[] = labels.filter((l) => !l.region).map((l) => {
        const r = (l.big ? 8 : 7) * sc;
        return [l.x - r, l.y - r, l.x + r, l.y + r];
      });
      taken.push(...flightBoxes);
      // Clear of the distance ruler too, where there is one (the universe
      // part's).
      if (showDistance) taken.push(distanceRulerBox(w, h));
      const overlap = (a: Box) =>
        taken.reduce(
          (s, b) =>
            s +
            Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
              Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])),
          0,
        );
      lctx.textAlign = "left"; // each run is placed by hand, below
      lctx.textBaseline = "middle";
      lctx.shadowColor = "rgba(0, 0, 0, 0.9)";
      lctx.shadowBlur = 8 * tsc;
      const placeLabel = (l: Label) => {
        const gap = (l.big ? 14 : 11) * sc;
        const mid = l.y - l.height / 2; // top of a label beside the pin
        const half = l.width / 2;
        const right: Box = [l.x + gap, mid, l.x + gap + l.width, mid + l.height];
        const left: Box = [l.x - gap - l.width, mid, l.x - gap, mid + l.height];
        type Spot = { box: Box; align: "left" | "right" | "center" };
        const around: Spot[] = [
          ...(l.place.labelSide === "left"
            ? [
                { box: left, align: "right" as const },
                { box: right, align: "left" as const },
              ]
            : [
                { box: right, align: "left" as const },
                { box: left, align: "right" as const },
              ]),
          {
            box: [l.x - half, l.y + gap * 0.7, l.x + half, l.y + gap * 0.7 + l.height],
            align: "center",
          },
          {
            box: [l.x - half, l.y - gap * 0.7 - l.height, l.x + half, l.y - gap * 0.7],
            align: "center",
          },
        ];
        const centred: Spot = {
          box: [l.x - half, l.y - l.height / 2, l.x + half, l.y + l.height / 2],
          align: "center",
        };
        const spots = l.region ? [centred] : around;
        let best = spots[0];
        let bestOverlap = Infinity;
        for (const spot of spots) {
          const o = overlap(spot.box);
          if (o < bestOverlap) {
            best = spot;
            bestOverlap = o;
          }
          if (o === 0) break;
        }
        // A region's name stays on its middle or is left out: moved aside, it
        // would name the wrong ground.
        if (l.region && bestOverlap > 0) return;
        taken.push(best.box);
        lctx.globalAlpha = l.alpha;
        let ly = best.box[1];
        for (const line of l.lines) {
          // Beside the pin each line hugs it: a left-hand label ends at the
          // pin, a right-hand one starts there. Above or below, centred.
          let rx =
            best.align === "left"
              ? best.box[0]
              : best.align === "right"
                ? best.box[2] - line.width
                : l.x - line.width / 2;
          line.runs.forEach((r, i) => {
            lctx.font = r.font;
            lctx.fillStyle = r.color;
            lctx.fillText(r.text, rx, ly + line.h / 2);
            rx += line.widths[i] + space;
          });
          ly += line.h;
        }
      };

      // A place's `callout`: a thin gold line out of the pin, steeply up or
      // down so that it clears a label beside the pin, then level into
      // the side of a box with the note in it. It takes the first of
      // down-right, up-right, down-left and up-left where the box and the
      // steep half of the line land on nothing, else the one that lands on
      // the least, as the labels choose their side. Off the screen counts as
      // landing on something. Down-right comes first because for Wenzhou
      // that is the open sea towards Taiwan, while up-right is Shanghai's
      // name. It keeps last frame's corner while that is still clear, so
      // the box does not hop about as the zoom moves the names round it.
      const placeCallout = (l: Label) => {
        const note = l.place.callout;
        if (!note) return;
        const alpha =
          l.alpha * (note.minZoom ? ease(note.minZoom - 1, note.minZoom, zoom) : 1);
        if (alpha <= 0) return;
        // The note in warm cream, its `accent` (the names) in the home's
        // gold, each measured on its own.
        const cut = note.accent ? note.text.indexOf(note.accent) : -1;
        const noteRuns: Run[] = (
          cut < 0
            ? [{ text: note.text, gold: false }]
            : [
                { text: note.text.slice(0, cut), gold: false },
                { text: note.accent!, gold: true },
                { text: note.text.slice(cut + note.accent!.length), gold: false },
              ]
        )
          .filter((r) => r.text)
          .map((r) => ({
            text: r.text,
            font: font(r.gold ? 800 : 600, 17),
            color: r.gold ? "#ffd96a" : "rgba(255, 244, 220, 0.92)",
          }));
        const noteWidths = noteRuns.map((r) => textWidth(r.font, r.text));
        const padX = 14 * tsc;
        const boxW = noteWidths.reduce((s, wd) => s + wd, 0) + 2 * padX;
        const boxH = fpx(17) + 18 * tsc;
        const rise = 84 * sc; // pin to elbow, up or down
        const run = 26 * sc; // pin to elbow, across
        const shelf = 40 * sc; // elbow to box
        const spots = [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ].map(([sx, sy]) => {
          const ex = l.x + sx * run;
          const ey = l.y + sy * rise;
          const near = ex + sx * shelf; // the box's side the line comes in to
          const box: Box = [
            Math.min(near, near + sx * boxW),
            ey - boxH / 2,
            Math.max(near, near + sx * boxW),
            ey + boxH / 2,
          ];
          const steep: Box = [
            Math.min(l.x + (sx * run) / 2, ex),
            Math.min(l.y + (sy * rise) / 2, ey),
            Math.max(l.x + (sx * run) / 2, ex),
            Math.max(l.y + (sy * rise) / 2, ey),
          ];
          const outside =
            box[0] < 0 || box[1] < 0 || box[2] > w || box[3] > h ? w * h : 0;
          return { sx, sy, ex, ey, near, box, cost: overlap(box) + overlap(steep) + outside };
        });
        const kept = spots[calloutCorner.get(l.place.name) ?? -1];
        const best =
          kept && kept.cost === 0
            ? kept
            : spots.reduce((a, b) => (b.cost < a.cost ? b : a));
        calloutCorner.set(l.place.name, spots.indexOf(best));
        taken.push(best.box);
        lctx.globalAlpha = alpha;
        const [bx0, by0, bx1, by1] = best.box;
        const { sx, ex, ey } = best;
        // The box has a small pointed tab on the side the line comes to, so
        // the line is seen to end in the box rather than beside it.
        const tab = 7 * tsc; // how far the tab sticks out
        const tabHalf = 5 * tsc; // half its height
        const tip = best.near - sx * tab;
        // The line starts just off the beacon's dot, not under it, and runs
        // out with a dark halo (the labels' shadow) so it reads across lit
        // ground, in the beacon's gold.
        const len = Math.hypot(run, rise);
        const off = 9 * sc;
        lctx.beginPath();
        lctx.moveTo(l.x + (sx * run * off) / len, l.y + (best.sy * rise * off) / len);
        lctx.lineTo(ex, ey);
        lctx.lineTo(tip, ey);
        lctx.lineWidth = 1.5 * sc;
        lctx.lineJoin = "round";
        lctx.lineCap = "round";
        lctx.strokeStyle = "rgba(255, 217, 106, 0.9)";
        lctx.stroke();
        // A small ring where the line leaves the beacon, as a hinge.
        lctx.beginPath();
        lctx.arc(l.x + (sx * run * off) / len, l.y + (best.sy * rise * off) / len, 2.2 * sc, 0, Math.PI * 2);
        lctx.fillStyle = "rgba(255, 217, 106, 0.9)";
        lctx.fill();
        // The box: a rounded pane with the tab, drawn as one outline so the
        // rim runs round the tab too. The corners are kept clear of the tab
        // by the box's height (boxH / 2 is well over r + tabHalf).
        const r = 10 * tsc;
        lctx.beginPath();
        lctx.moveTo(bx0 + r, by0);
        lctx.lineTo(bx1 - r, by0);
        lctx.arcTo(bx1, by0, bx1, by0 + r, r);
        if (sx < 0) {
          lctx.lineTo(bx1, ey - tabHalf);
          lctx.lineTo(bx1 + tab, ey);
          lctx.lineTo(bx1, ey + tabHalf);
        }
        lctx.lineTo(bx1, by1 - r);
        lctx.arcTo(bx1, by1, bx1 - r, by1, r);
        lctx.lineTo(bx0 + r, by1);
        lctx.arcTo(bx0, by1, bx0, by1 - r, r);
        if (sx > 0) {
          lctx.lineTo(bx0, ey + tabHalf);
          lctx.lineTo(bx0 - tab, ey);
          lctx.lineTo(bx0, ey - tabHalf);
        }
        lctx.lineTo(bx0, by0 + r);
        lctx.arcTo(bx0, by0, bx0 + r, by0, r);
        lctx.closePath();
        // Dark, slightly warm glass, lighter at the top as the panes are
        // (styles/glass/pane.css), with a soft gold glow round it so it
        // stands off the sea and the city lights alike.
        const glass = lctx.createLinearGradient(0, by0, 0, by1);
        glass.addColorStop(0, "rgba(46, 38, 26, 0.84)");
        glass.addColorStop(1, "rgba(14, 14, 22, 0.86)");
        lctx.shadowColor = "rgba(255, 200, 60, 0.45)";
        lctx.shadowBlur = 16 * tsc;
        lctx.fillStyle = glass;
        lctx.fill();
        lctx.shadowBlur = 0;
        lctx.lineWidth = 1.2 * sc;
        lctx.strokeStyle = "rgba(255, 217, 106, 0.95)";
        lctx.stroke();
        // A thin light along the inside of the top edge: the pane's sheen.
        lctx.beginPath();
        lctx.moveTo(bx0 + r, by0 + 1.5 * sc);
        lctx.lineTo(bx1 - r, by0 + 1.5 * sc);
        lctx.lineWidth = 1 * sc;
        lctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        lctx.stroke();
        // The words, with the labels' dark shadow back on.
        lctx.shadowColor = "rgba(0, 0, 0, 0.9)";
        lctx.shadowBlur = 6 * tsc;
        let nx = bx0 + padX;
        noteRuns.forEach((rn, i) => {
          lctx.font = rn.font;
          lctx.fillStyle = rn.color;
          lctx.fillText(rn.text, nx, (by0 + by1) / 2 + 0.5 * sc);
          nx += noteWidths[i];
        });
        lctx.shadowBlur = 8 * tsc;
      };

      // The homes first, then the pinned places, then the notes, the
      // regions' names last: a region's name gives way to a note as it
      // does to a pin, rather than the note going round it.
      const rank = (l: Label) => (l.big ? 0 : l.region ? 2 : 1);
      const order = [...labels].sort((a, b) => rank(a) - rank(b));
      for (const l of order) if (!l.region) placeLabel(l);
      for (const l of order) placeCallout(l);
      for (const l of order) if (l.region) placeLabel(l);
      lctx.shadowBlur = 0;
      lctx.globalAlpha = 1;
      drawSpace();

      if (quiet) return 1000; // parked, but the clocks still count seconds
      return interval; // always turning
    };

    // ---- Pacing: frames on the display's refresh, evenly spaced ----
    // Each frame goes out on a refresh (requestAnimationFrame), on a fixed
    // grid of them — every second one at 60 Hz for 30 fps — and is drawn for
    // that refresh's own time, so the Earth moves the same distance every
    // frame. A timer could not do that: it lands anywhere between two
    // refreshes, so frames were held for two, three or four of them as it
    // happened, and the turn judders even at a steady rate.
    //
    // The rungs the pacer can stand on: the full rate at each resolution,
    // then the slower rates at the lowest one.
    const ladder = [
      ...RENDER_SCALES.map((s) => ({ scale: s, fps })),
      ...SLOW_RATES.filter((r) => r < fps).map((r) => ({
        scale: RENDER_SCALES[RENDER_SCALES.length - 1],
        fps: r,
      })),
    ];
    let rung = 0;
    // The display's refresh period, once seen; the interval is snapped to a
    // whole number of refreshes, so every frame is held for the same count.
    let refresh = 0;
    const seen: number[] = [];
    const snap = (rate: number) =>
      refresh > 0
        ? Math.max(1, Math.round(1000 / rate / refresh)) * refresh
        : 1000 / rate;
    let interval = snap(fps);
    const recent: boolean[] = []; // the last frames: late or not
    let cleanSince = 0; // since when no frame has been late
    let lastDown = -Infinity; // when it last stepped down
    let warmUntil = 0;
    const setRung = (r: number, t: number) => {
      rung = r;
      interval = snap(ladder[r].fps);
      if (ladder[r].scale !== scale) {
        scale = ladder[r].scale;
        sizeGl();
      }
      recent.length = 0;
      cleanSince = t;
    };
    /** A frame went out: was it late? Step down, or back up, if it's time. */
    const track = (t: number, late: boolean) => {
      recent.push(late);
      if (recent.length > LATE_WINDOW) recent.shift();
      if (late) cleanSince = t;
      const lateCount = recent.reduce((n, l) => n + (l ? 1 : 0), 0);
      if (lateCount >= LATE_LIMIT && rung < ladder.length - 1) {
        setRung(rung + 1, t);
        lastDown = t;
      } else if (
        rung > 0 &&
        t - cleanSince > UP_AFTER_MS &&
        t - lastDown > 2 * UP_AFTER_MS
      ) {
        setRung(rung - 1, t);
      }
    };

    let raf = 0;
    let due = 0; // refresh time the next frame is due (0: the next one)
    let lastT = 0;
    const loop = (t: number) => {
      raf = 0;
      if (!active) return;
      // Learn the refresh period from the first ticks (the smallest gap
      // between them), then keep the interval on whole refreshes.
      if (lastT > 0 && seen.length < 12) {
        seen.push(t - lastT);
        if (seen.length === 12) {
          refresh = Math.min(...seen);
          interval = snap(ladder[rung].fps);
        }
      }
      lastT = t;
      // Not this refresh: wait for the one the frame is due on (a few ms
      // early still counts — refresh timestamps wobble).
      if (due > 0 && t < due - 4) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const late = due > 0 && t - due > LATE_MS;
      if (warmUntil === 0) warmUntil = t + WARM_MS;
      // The wall clock at this refresh: the frame shows this moment.
      const wait = frame(Date.now() - performance.now() + t);
      if (wait === interval && t > warmUntil) track(t, late);
      due = t + wait;
      if (wait > 250) {
        // Parked: no need to wake at every refresh until it is due.
        timer = setTimeout(() => {
          timer = undefined;
          if (active) raf = requestAnimationFrame(loop);
        }, wait - 30);
      } else {
        raf = requestAnimationFrame(loop);
      }
    };
    /** Draw at the next refresh, whatever the loop was waiting for. */
    const kick = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      due = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };

    let firstFrame: ReturnType<typeof setTimeout> | undefined;

    Promise.all([
      seasonal ? loadDayMap(new Date().getMonth() + 1) : loadImage(dayUrl),
      // The world's city lights at 2048: the homes have their own sharp
      // night atlas, and away from them the globe is never drawn big
      // enough to need more — so the 4096 map's ~43 MB go to the day
      // atlas instead. With mipmaps (as the big day map, with the seam
      // fix), for the glow round each city.
      loadImage(nightUrl),
      loadImage(bigClouds ? cloudsBigUrl : cloudsUrl),
      loadImage(reliefUrl),
      loadImage(waterUrl),
      // The detail atlases, day (4096x4096) and night (4096x2048), are
      // "ultra" only: ~130 MB of GPU memory between them, paid for by the
      // world's lights and (at a low cloudCover) the clouds staying 2048. A
      // GPU that cannot take it steps down to "high" and the plain zoom.
      ultra ? loadImage(detailUrl) : Promise.resolve(null),
      ultra ? loadImage(detailNightUrl) : Promise.resolve(null),
      // The homes' terrain, 2048x2048 without mipmaps: ~17 MB more.
      wantTerrain ? loadImage(terrainUrl) : Promise.resolve(null),
      // NASA's star map, 2048x1024 (globe/shader.ts): the real sky behind
      // the Earth, the Milky Way across it. Missing, the shader scatters
      // its own stars as before.
      canMapSky ? loadImage(starsUrl).catch(() => null) : Promise.resolve(null),
    ])
      .then(([day, night, clouds, reliefMap, waterMap, detailMap, detailNight, terrainMap, stars]) => {
        if (!active) return;
        const uploadsBegan = performance.now();
        // The monthly maps are 4096 wide: whole with mipmaps when the GPU
        // and the settings allow, otherwise halved to the size of the rest.
        const big = day.naturalWidth > 2048;
        makeTexture(big && !hiRes ? halfSize(day) : day, 0, big && hiRes);
        makeTexture(night, 1, hiRes);
        makeTexture(reliefMap, 4);
        makeTexture(waterMap, 5);
        // The bundled map on both cloud units, so the first live one has
        // something to fade over.
        makeTexture(clouds, 2, bigClouds);
        makeTexture(clouds, 3, bigClouds);
        // Mipmapped: it is drawn smaller than life on the way in. Without
        // it, a 1x1 stand-in keeps the unit complete, and `detailOn` keeps
        // its weight at 0.
        if (detailMap && detailNight) {
          makeTexture(detailMap, 6, true);
          makeTexture(detailNight, 7, true);
          detailOn = true;
        } else {
          const blank = document.createElement("canvas");
          blank.width = blank.height = 1;
          makeTexture(blank, 6);
          makeTexture(blank, 7);
        }
        // Only loaded with a unit of its own (`wantTerrain`); without one
        // the sampler reads the day atlas and the weight stays 0.
        if (terrainMap) {
          // Numbers, not colours: taken exactly as stored, with no colour
          // correction on the way in.
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          makeTexture(terrainMap, 8);
          gl.pixelStorei(
            gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,
            gl.BROWSER_DEFAULT_WEBGL,
          );
          terrainOn = detailOn;
        }
        if (stars) {
          makeTexture(stars, skyUnit);
          gl.uniform1i(uStarMapOn, 1);
        } else if (canMapSky) {
          // Keep the sampler complete even when the map could not load.
          const blank = document.createElement("canvas");
          blank.width = blank.height = 1;
          makeTexture(blank, skyUnit);
        }
        if (gl.getError() === gl.OUT_OF_MEMORY) {
          stepDown("out of GPU memory");
          return;
        }
        ready = true;
        resize();
        kick();
        // The first frame is asked for, not drawn: the GPU has all the maps
        // above to take in first, and on the Pi that is seconds. Fading in
        // before it is done fades in an empty canvas, and the Earth then
        // pops in at the end. So wait about as long as handing the maps over
        // took here, then read one pixel back — a read returns only when
        // everything asked of the GPU so far is done, so whatever is left of
        // the wait is spent there. Two animation frames on, the frame is on
        // screen and the globe can start to fade in.
        const settleMs = Math.min(
          2000,
          Math.max(250, performance.now() - uploadsBegan),
        );
        firstFrame = setTimeout(() => {
          if (!active) return;
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (active) setPainted(true);
            }),
          );
        }, settleMs);
        if (liveClouds) refreshClouds();
      })
      .catch((err) => {
        console.warn("[earthglobe] textures failed — globe hidden", err);
        if (active) setFailed(true);
      });

    const onResize = () => {
      resize();
      kick();
    };
    window.addEventListener("resize", onResize);

    // Into the corner and out of it (`modeRef`, from the stage): the canvas
    // goes down to the corner's own resolution or back up, and a frame is
    // drawn at once, so the move never shows a canvas cleared by the resize.
    // Holding draws nothing, and keeps the canvas as it is.
    applyModeRef.current = () => {
      const mode = modeRef.current;
      if (mode === "hold") return;
      // Into the corner or out of it: the Earth's size eases from what it
      // was (CORNER_ZOOM).
      if (mode !== lastDrawn) {
        lastDrawn = mode;
        zoomFrom = lastZoom;
        zoomSince = performance.now();
      }
      const nextRes = mode === "small" ? CORNER_RES : 1;
      if (nextRes !== res) {
        res = nextRes;
        if (ready) sizeGl();
      }
      if (mode === "small") {
        lctx.clearRect(0, 0, w, h);
        namesKey = "";
        namesBoxes = [];
      }
      if (!ready) return;
      frame(Date.now());
      kick();
    };

    return () => {
      active = false;
      applyModeRef.current = null;
      // Reset here rather than at the start of the next visit: its first
      // render must not find the last visit's "painted" and show a blank
      // canvas at full strength.
      setPainted(false);
      setSpaceFlightActive(false);
      if (firstFrame) clearTimeout(firstFrame);
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      if (cloudTimer) clearTimeout(cloudTimer);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("webglcontextlost", onLost);
      // A new context is made at every visit; give this one's memory back now
      // rather than whenever the old canvas happens to be collected.
      universe?.dispose();
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [
    typhoon,
    drawn,
    parts,
    constellations,
    placesKey,
    radiusFrac,
    centerY,
    periodMs,
    cycleMs,
    visibleMs,
    viewLat,
    fps,
    alwaysOn,
    liveClouds,
    shimmer,
    nightLand,
    hiddenMs,
    steadyKey,
    relief,
    cloudCover,
    glint,
    cloudShadows,
    flightsKey,
    focusKey,
    seasonal,
    chinaBorder,
    detail,
    attempt,
  ]);

  // Hand the background back between turns, while the typhoon wind map owns
  // it, or if the GPU path is unavailable. Through `held` and `going` the
  // canvases stay, showing the last frame drawn; the drawing itself stopped
  // with the visit. They are there from the render in which a visit begins,
  // before the stage has caught up, so the drawing finds them.
  // The corner's place, for the Wenzhou forecast to stop above whatever is
  // in it (styles/corner-view.css).
  const slot = corner ? <div className="corner-view-slot" /> : null;
  // With the corner the canvases stay between visits too (`drawn`), there
  // for the drawing to find as it starts, even before the stage has gone
  // from off to small.
  if (typhoon || failed || (stage === "off" && !drawn)) return slot;
  const on =
    stage === "up" ||
    stage === "held" ||
    stage === "shrink" ||
    stage === "grow" ||
    (stage === "coming" && painted) ||
    (stage === "small" && painted && cornerIn);
  // In the corner (styles/corner-view.css): put there with no move while
  // unseen (`corner-jump`), and with its rounded corners once it has
  // arrived (`corner-settled`).
  const place = !cornerRef.current
    ? ""
    : ` corner-view${stage === "small" && !cornerIn ? " corner-jump" : ""}${
        stage === "small" || stage === "going" ? " corner-settled" : ""
      }`;
  return (
    <Fragment key={attempt}>
      {slot}
      <div className={`earth-globe${on ? " earth-globe-on" : ""}${place}`} aria-hidden="true">
        <canvas ref={glRef} className="earth-globe-gl" />
        <canvas ref={labelRef} className="earth-globe-labels" />
      </div>
      {parts !== "earth" && (
        <DistanceRuler
          rulerRef={rulerRef}
          on={on && (stage === "up" || stage === "coming")}
        />
      )}
    </Fragment>
  );
}
