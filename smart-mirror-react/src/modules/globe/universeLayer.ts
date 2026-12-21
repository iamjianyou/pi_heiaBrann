/**
 * The globe's universe part: the flight from the Earth out into space and
 * home again (spaceFlight.ts), timed against the turn (flightPath.ts), with
 * the place it keeps clear for the distance ruler (distanceRuler.tsx).
 *
 * The globe is two parts drawing one picture. The Earth part (EarthGlobe)
 * turns the Earth with its places, flights and lean-ins; this part takes the
 * camera off it when the turn reaches the flight, or on its own plays the
 * flight over and over. EarthGlobe's `parts` setting picks one or both
 * (types/earthGlobe.ts), and the small globe in the corner is the Earth part
 * alone. All that the Earth part needs of this one goes through the few
 * calls on `Universe` below, so either can be used without the other.
 */
import type { EarthFocus } from "../../types";
import { distanceRulerBox } from "./distanceRuler";
import {
  DEFAULT_ROAD,
  flightClock,
  flightFocus,
  type FlightClock,
} from "./flightPath";
import {
  createSpaceFlight,
  type FlightFrame,
  type FlightInput,
  type SpaceFlight,
} from "./spaceFlight";

// For a look at the flight (`?globe` must be there too): `space=flight` plays
// it over and over, out and home; `space=18` holds it where the camera is
// 10^18 km out (4 is the Earth, 24 everything), and `space=-18` the same on
// the way home.
const PARAMS = new URLSearchParams(window.location.search);
const SPACE_PARAM = PARAMS.has("globe") ? PARAMS.get("space") : null;
const PLAY_FLIGHT = SPACE_PARAM === "flight";
const HELD_SPACE =
  SPACE_PARAM && Number.isFinite(Number(SPACE_PARAM)) ? Number(SPACE_PARAM) : null;

/** Played over and over: this long on the plain globe before the flight
 *  leaves, and this long after it is home, seconds. */
const LOOP_BEFORE_S = 2;
const LOOP_AFTER_S = 4;

/**
 * The flight's timetable against the turn: the focus that asks for the
 * flight (`spaceFlight`), whose `slow` gives it its time. With the universe
 * part alone and no such focus, the plain turn's own pace and the default
 * road. Null when there is no flight to time.
 */
export function universeClock(
  focus: EarthFocus[],
  periodMs: number,
  pace: (turned: number) => number,
  alone: boolean,
): FlightClock | null {
  const flyer = flightFocus(focus);
  if (!flyer && !alone) return null;
  return flightClock(periodMs, pace, flyer?.flightRoad ?? DEFAULT_ROAD);
}

export interface Universe {
  /** The flight's timetable against the turn. */
  clock: FlightClock;
  /** The moment of the flight to show whatever the turn says, seconds from
   *  its far end: one held or played for a look, or with the universe part
   *  alone the flight played over and over (not in a quiet window, when it
   *  rests at home). Undefined: the turn decides. */
  shownAt(quiet: boolean): number | undefined;
  /** Still able to fly: false once an error has dropped the flight, and the
   *  Earth part then has the view to itself again. */
  alive(): boolean;
  /** This frame of the flight, or null if it is not flying. */
  frame(input: Omit<FlightInput, "held">): FlightFrame | null;
  /** Its stars and galaxies on the WebGL canvas, after the Earth's pass. */
  paint(f: FlightFrame): void;
  /** Its orbits, planets and names on the 2D canvas, over everything else,
   *  clear of the distance ruler. */
  annotate(ctx: CanvasRenderingContext2D, f: FlightFrame): void;
  dispose(): void;
}

/**
 * The universe part on the globe's WebGL context. `restore` puts the Earth
 * part's program back after the flight has drawn with its own. Null if the
 * GPU will not take the flight's shader: the Earth then just turns.
 */
export function createUniverse(
  gl: WebGLRenderingContext,
  clock: FlightClock,
  radiusFrac: number,
  { alone, restore }: { alone: boolean; restore: () => void },
): Universe | null {
  let flight: SpaceFlight | null = createSpaceFlight(gl, clock, radiusFrac);
  if (!flight) return null;
  // The flight is an extra. Should it ever throw, it is dropped for the rest
  // of this visit and the Earth goes on turning: an error let out of the
  // frame would stop the loop, and the Earth with it.
  const drop = (err: unknown) => {
    console.warn("[earthglobe] space flight stopped — the globe just turns", err);
    flight?.dispose();
    flight = null;
    gl.disable(gl.BLEND);
    restore();
  };
  let loopFrom: number | undefined;
  return {
    clock,
    shownAt(quiet) {
      if (!flight) return undefined;
      if (HELD_SPACE !== null) return flight.when(Math.abs(HELD_SPACE), HELD_SPACE < 0);
      if (!PLAY_FLIGHT && (!alone || quiet)) {
        loopFrom = undefined;
        return undefined;
      }
      const tick = performance.now();
      loopFrom ??= tick;
      const whole = clock.out + clock.back + LOOP_BEFORE_S + LOOP_AFTER_S;
      const into = ((tick - loopFrom) / 1000) % whole;
      return Math.min(clock.back, Math.max(-clock.out, into - clock.out - LOOP_BEFORE_S));
    },
    alive: () => flight !== null,
    frame(input) {
      if (!flight) return null;
      try {
        return flight.frame({ ...input, held: HELD_SPACE !== null });
      } catch (err) {
        drop(err);
        return null;
      }
    },
    paint(f) {
      try {
        flight?.paint(f, restore);
      } catch (err) {
        drop(err);
      }
    },
    annotate(ctx, f) {
      const { w, h } = f.input;
      try {
        flight?.annotate(ctx, f, distanceRulerBox(w, h));
      } catch (err) {
        drop(err);
      }
    },
    dispose() {
      flight?.dispose();
      flight = null;
    },
  };
}
