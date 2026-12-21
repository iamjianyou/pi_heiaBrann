// Where the globe looks and how fast it turns: the longitude facing us, and
// how the `focus` list slows the spin and pulls the view in over its places.
import type { EarthFocus } from "../../types";

/**
 * Which longitude faces us at `nowMs`. The Earth turns eastward, so a camera
 * hanging still in space sees the surface slide from the west limb to the east
 * one — left to right with north up — which means the longitude facing it
 * only ever DECREASES: Asia, then Europe, then the Atlantic, then the Americas.
 * Never reversed. A pure function of the clock, so nothing drifts and every
 * mirror at the same moment shows the same face.
 */
export function facingLon(
  nowMs: number,
  periodMs: number,
  pace: (turned: number) => number,
): number {
  const turned = pace((nowMs % periodMs) / periodMs); // 0..1 of a turn
  return Math.PI - turned * 2 * Math.PI; // +180° sweeping down through 0 to -180°
}

/** How much a focus has hold of the view at `lonDeg`: 1 on its own meridian,
 *  easing to 0 at `width` degrees either side. The curve is flat at both
 *  ends, so whatever it drives — zoom, tilt, pace — starts and stops gently. */
function focusPull(f: EarthFocus, lonDeg: number): number {
  const width = Math.max(1, f.width ?? 50);
  const d = Math.abs(((lonDeg - f.lon + 540) % 360) - 180);
  if (d >= width) return 0;
  const c = Math.cos((Math.PI / 2) * (d / width));
  return c * c;
}

/** Each focus's hold on the view at `lonDeg` (focusPull), scaled down where
 *  neighbours overlap so they share the view rather than add up: between two
 *  foci of zoom 1.6 the zoom stays 1.6 instead of climbing past it. So a row
 *  of foci reads as one stretch the view eases along. */
export function focusWeights(focus: EarthFocus[], lonDeg: number): number[] {
  const pulls = focus.map((f) => focusPull(f, lonDeg));
  const sum = pulls.reduce((a, b) => a + b, 0);
  return sum > 1 ? pulls.map((p) => p / sum) : pulls;
}

/**
 * The turn, re-timed so the globe lingers over the places in `focus`.
 *
 * Returns a function from the fraction of a turn that has passed (0..1, by
 * the clock) to the fraction of the way round the globe has got (0..1). With
 * no focus it is the identity: a steady spin. A focus with `slow: 3` passes
 * at a third of the pace and one with `slow: 0.4` is hurried through. The
 * turn still takes `secondsPerTurn` in all, so the time is shared out: what
 * one stretch gains the others give up. The pace changes as gently as the
 * zoom does.
 */
export function paceOfTurn(focus: EarthFocus[]): (turned: number) => number {
  if (!focus.some((f) => (f.slow ?? 1) !== 1)) return (t) => t;
  const N = 720;
  // Time spent on each half-degree step, then the running total.
  const total = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const lon = 180 - ((i + 0.5) / N) * 360;
    // `slow` below 1 is a stretch to hurry through; never quite to nothing.
    const weights = focusWeights(focus, lon);
    const cost = focus.reduce(
      (sum, f, k) => sum + (Math.max(0.1, f.slow ?? 1) - 1) * weights[k],
      1,
    );
    total[i + 1] = total[i] + Math.max(0.1, cost);
  }
  return (turned) => {
    const want = (((turned % 1) + 1) % 1) * total[N];
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (total[mid] <= want) lo = mid;
      else hi = mid;
    }
    return (lo + (want - total[lo]) / (total[hi] - total[lo])) / N;
  };
}
