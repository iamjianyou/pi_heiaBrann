import { useEffect, useState, useSyncExternalStore } from "react";
import config from "./config";
import moment from "./lib/moment";
import { useFootballGameDuringOvernight } from "./lib/footballSchedule";
import { GLASS_REGIONS } from "./lib/glassLayout";
import {
  isEarthBackdropActive,
  isLiveCamCovering,
  subscribeEarthBackdrop,
  subscribeLiveCamCovering,
} from "./lib/earthBackdrop";
import {
  FORCE_SHOW,
  canStandDown,
  hiddenWithGlobe,
  hiddenWithoutWebcam,
  isDue,
} from "./lib/moduleSchedule";
import { isSleeping } from "./lib/sleep";
import type { Position } from "./types";
import ErrorBoundary from "./components/ErrorBoundary";
import GlassPane from "./components/GlassPane";
import Module, { globeClass } from "./components/Module";
import "./styles/main.css";

// Regions in DOM order; fullscreen ones render first so they sit behind.
const REGIONS: Position[] = [
  "fullscreen_below",
  "top_bar",
  "top_left",
  "top_center",
  "top_right",
  "upper_third",
  "middle_center",
  "lower_third",
  "bottom_left",
  "bottom_center",
  "bottom_right",
  "bottom_bar",
  "fullscreen_above"
];

export default function App() {
  // Apply the global locale once.
  useEffect(() => {
    moment.locale(config.language);
    if (config.logLevel.includes("INFO")) {
      // eslint-disable-next-line no-console
      console.info(
        `[MagicMirror] language=${config.language} locale=${config.locale} — ${config.modules.length} modules loaded`
      );
    }
  }, []);

  // 30s tick: drives overnight sleep (all modules unmount, so the Pi idles)
  // and opens/closes the scheduled modules (lib/moduleSchedule.ts).
  const [now, setNow] = useState(() => new Date());
  const footballGame = useFootballGameDuringOvernight(now);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  // The globe coming and going, for the modules that stand down while it is
  // up (`hideWithGlobeDaily`): as it happens, not at the next tick.
  const globeUp = useSyncExternalStore(subscribeEarthBackdrop, isEarthBackdropActive);
  // The webcam covering the screen, for the modules shown only with it
  // (`onlyWithWebcam`): as it happens too.
  const webcamUp = useSyncExternalStore(subscribeLiveCamCovering, isLiveCamCovering);

  // A "?show=" try-out keeps the mirror awake, so it can be tried any hour.
  if (FORCE_SHOW.length === 0 && isSleeping(now, footballGame)) {
    return <div className="magic-mirror mirror-asleep" />;
  }

  return (
    <div className="magic-mirror">
      {REGIONS.map((region) => {
        const modules = config.modules.filter(
          (m) => m.position === region && !m.disabled && isDue(m, now),
        );
        if (modules.length === 0) return null;
        const hidden = modules.map(
          (m) => hiddenWithGlobe(m, now, globeUp) || hiddenWithoutWebcam(m, webcamUp),
        );
        // A region that is one pane of glass as a whole (the football
        // panel) wears it on its container, so the region fades out too
        // when every module in it stands down for the globe or the webcam,
        // pane and all.
        const Container = GLASS_REGIONS.has(region) ? GlassPane : "div";
        const regionFade = globeClass(modules.every(canStandDown), hidden.every(Boolean));
        return (
          <div key={region} className={`region ${region.replace(/_/g, " ")}${regionFade}`}>
            <Container className="container">
              {/* Each module on its own: one that fails steps aside
                  (ErrorBoundary) and the rest of the mirror runs on. */}
              {modules.map((definition, index) => (
                <ErrorBoundary key={`${definition.module}-${index}`} name={definition.module}>
                  <Module definition={definition} hidden={hidden[index]} />
                </ErrorBoundary>
              ))}
            </Container>
          </div>
        );
      })}
    </div>
  );
}
