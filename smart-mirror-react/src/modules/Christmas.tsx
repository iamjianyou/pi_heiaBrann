import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import {
  isLiveCamCovering,
  isPhotosShowing,
  subscribeLiveCamCovering,
  subscribePhotosShowing,
} from "../lib/earthBackdrop";
import type { ChristmasConfig, ChristmasLook } from "../types";
import Nordic from "./christmas/Nordic";
import Spiral from "./christmas/Spiral";

interface Props {
  config: ChristmasConfig;
}

const LOOKS: Record<ChristmasLook, (p: { greeting: string }) => ReactNode> = {
  spiral: Spiral,
  nordic: Nordic,
};

/** "?christmas=nordic" (or "spiral"): that look, whatever the webcam does,
 *  to try one out. Read once at start. */
const FORCE_LOOK = ((): ChristmasLook | null => {
  const v = new URLSearchParams(window.location.search).get("christmas");
  return v && v in LOOKS ? (v as ChristmasLook) : null;
})();

/**
 * The Christmas greeting (config/modules/christmas.ts): one look of it, and
 * another while the webcam is up if `webcamLook` says so, fading from one to
 * the other in the same place. The look not on screen stays mounted,
 * hidden and with its twinkle paused, so it is ready to fade back. While
 * the photos are up (SHOW "fireplace+webcam+photos") every look is: the
 * photos have their own greetings, and people right across them.
 */
export default function Christmas({ config }: Props) {
  const webcamUp = useSyncExternalStore(subscribeLiveCamCovering, isLiveCamCovering);
  const photosUp = useSyncExternalStore(subscribePhotosShowing, isPhotosShowing);
  const greeting = config.greeting ?? "God Jul";
  const look = config.look ?? "spiral";
  const webcamLook = config.webcamLook ?? look;
  const shown = FORCE_LOOK ?? (webcamUp ? webcamLook : look);
  const current = photosUp ? null : shown;
  const looks = [...new Set<ChristmasLook>([look, webcamLook, shown])];

  const style = {
    "--xmas-scale": config.scale ?? 1,
    ...(config.fromRight != null && { "--xmas-from-right": config.fromRight }),
  } as CSSProperties;

  return (
    <div className="xmas" style={style}>
      {looks.map((l) => {
        const Look = LOOKS[l];
        return (
          <div key={l} className={`xmas-look xmas-look-${l}${l === current ? "" : " xmas-look-off"}`}>
            <Look greeting={greeting} />
          </div>
        );
      })}
    </div>
  );
}
