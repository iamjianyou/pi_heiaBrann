/**
 * How much liquid glass every pane wears (components/GlassPane,
 * styles/glass/pane.css): the same level for all of them at once.
 *
 * The webcam's and the globe's part of ../pi_nordboveien's lib/glass.ts
 * (this mirror has no background photos or typhoon map). Two levels:
 *   full   the black background: frosted panes, as always.
 *   light  the webcam (LiveCam) or the globe (EarthGlobe) fills the screen:
 *          the panes are all but clear — no frosting, the faintest tint, a
 *          light rim still drawing their edges — so the view shows through
 *          sharp.
 * The answer is `glass-light` on <body>, none for full. The panes keep their
 * size and place, so nothing moves; the glass fades between the two.
 *
 * At light there is no frosting left to see (a seventh of a pixel), but
 * asking for it still costs a pass over the video or the globe behind each
 * pane, every frame — too dear for the Pi 3. So once the fade down is over,
 * `glass-frost-off` on <body> stops the panes asking; it comes off the
 * moment the glass is to fade back in, so the frost returns with it.
 *
 * Imported by LiveCam and EarthGlobe for this effect alone.
 */
import {
  isEarthBackdropActive,
  isLiveCamBackdropActive,
  subscribeEarthBackdrop,
  subscribeLiveCamBackdrop,
} from "./earthBackdrop";

/** The fade from one level to the next, ms: `--glass-fade` in
 *  styles/glass/pane.css. */
const FADE_MS = 2000;

let frostOff: ReturnType<typeof setTimeout> | undefined;

/** Frosting on at once (before the glass fades in); off only when the fade
 *  down has run its course, with a moment to spare. */
function setFrost(on: boolean): void {
  clearTimeout(frostOff);
  frostOff = undefined;
  if (on) {
    document.body.classList.remove("glass-frost-off");
    return;
  }
  frostOff = setTimeout(
    () => document.body.classList.add("glass-frost-off"),
    FADE_MS + 250,
  );
}

function apply(): void {
  const light = isLiveCamBackdropActive() || isEarthBackdropActive();
  document.body.classList.toggle("glass-light", light);
  setFrost(!light);
}

subscribeLiveCamBackdrop(apply);
subscribeEarthBackdrop(apply);
