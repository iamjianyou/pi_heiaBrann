import type { HTMLAttributes } from "react";
import type { GlassSide } from "../lib/glassRain";
import GlassDrops from "./GlassDrops";

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** Collect the rain falling on this side of the mirror — Bergen's on the
   *  "left", Wenzhou's on the "right" (components/GlassDrops). Dry without. */
  rain?: GlassSide;
}

/**
 * A pane of liquid glass (styles/glass/pane.css): whatever is put in it
 * sits on clear glass that follows what is behind — full over a portrait
 * photo, all but clear over the globe and the webcam, gone over a landscape
 * photo. lib/glass.ts sets that level for every pane at once, so a new one
 * needs nothing more than this:
 *
 *   <GlassPane className="my-card">…</GlassPane>
 *   <GlassPane rain="right">…</GlassPane>
 *
 * Every other prop goes to the <div>. Its corners, padding, rim and frosting
 * are custom properties (--glass-radius, --glass-pad, --glass-rim,
 * --glass-blur) to set on it, or on anything above it, for a pane of
 * another shape. A module in the config goes on one with `glass: true` in
 * its definition (components/Module does the wrapping).
 */
export default function GlassPane({ rain, className, children, ...rest }: Props) {
  return (
    <div {...rest} className={className ? `${className} glass-pane` : "glass-pane"}>
      {rain && <GlassDrops side={rain} />}
      {children}
    </div>
  );
}
