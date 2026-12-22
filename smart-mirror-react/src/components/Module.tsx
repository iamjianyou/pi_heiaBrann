import type { ReactNode } from "react";
import appConfig from "../config";
import { onGlass, rainSide } from "../lib/glassLayout";
import { canStandDown } from "../lib/moduleSchedule";
import Christmas from "../modules/Christmas";
import Clock from "../modules/Clock";
import EarthGlobe from "../modules/EarthGlobe";
import Fireplace from "../modules/Fireplace";
import LiveCam from "../modules/LiveCam";
import Photos from "../modules/Photos";
import PrecipNowcast from "../modules/PrecipNowcast";
import SystemInfo from "../modules/SystemInfo";
import Weather from "../modules/Weather";
import WeatherEffect from "../modules/WeatherEffect";
import WorldCupMatches from "../modules/WorldCupMatches";
import type {
  ChristmasConfig,
  ClockConfig,
  EarthGlobeConfig,
  FireplaceConfig,
  LiveCamConfig,
  ModuleDefinition,
  ModuleName,
  PhotosConfig,
  PrecipNowcastConfig,
  SystemInfoConfig,
  WeatherConfig,
  WeatherEffectConfig,
  WorldCupMatchesConfig,
} from "../types";
import GlassPane from "./GlassPane";

// ----- The registry: the modules this mirror draws ----------------------
// One entry per module: how to draw it from its `config` (and, for the few
// that need them, the app-wide language and units). A new module is one
// import and one line here, and its name in `ModuleName` (types/app.ts) —
// the compiler refuses a name with no entry, or an entry with no name.

/** Draws one module from its config block. */
type Render = (config: never, definition: ModuleDefinition) => ReactNode;

/** An entry, typed by the config its module takes. The config files are
 *  untyped blocks (`Record<string, unknown>`), so this is the one place
 *  where a block is taken to be that module's config. */
const entry = <C,>(render: (config: C, definition: ModuleDefinition) => ReactNode) =>
  render as Render;

const MODULES: Record<ModuleName, Render> = {
  // The left column
  clock: entry<ClockConfig>((c) => (
    <Clock config={c} language={appConfig.language} timeFormat={appConfig.timeFormat} />
  )),
  weather: entry<WeatherConfig>((c, d) => (
    <Weather
      config={c}
      language={appConfig.language}
      units={appConfig.units}
      side={d.position?.includes("right") ? "right" : "left"}
    />
  )),
  precipnowcast: entry<PrecipNowcastConfig>((c) => <PrecipNowcast config={c} />),
  // The sky over the column: the rain cloud, the drops on the glass, snow, sun.
  weathereffect: entry<WeatherEffectConfig>((c) => <WeatherEffect config={c} />),
  // At its foot: the Pi box
  systeminfo: entry<SystemInfoConfig>((c) => <SystemInfo config={c} />),

  // The background: the Earth globe, and the Fløyen webcam in its gaps
  // (or on its own timer, with no globe); Ulriken off for now
  earthglobe: entry<EarthGlobeConfig>((c) => <EarthGlobe config={c} />),
  livecam: entry<LiveCamConfig>((c) => <LiveCam config={c} />),
  // The fire, alone or by turns with the webcam (SHOW in switches.ts)
  fireplace: entry<FireplaceConfig>((c) => <Fireplace config={c} />),
  // The photos, one fading into the next (SHOW "photos")
  photos: entry<PhotosConfig>((c) => <Photos config={c} />),

  // The Christmas greeting, bottom right, in December
  christmas: entry<ChristmasConfig>((c) => <Christmas config={c} />),

  // Football
  worldcupmatches: entry<WorldCupMatchesConfig>((c) => (
    <WorldCupMatches config={c} language={appConfig.language} />
  )),
};

/** The module's own element, or null for a name with no entry (a typo in a
 *  config file draws nothing rather than breaking the mirror). */
function renderModule(definition: ModuleDefinition): ReactNode {
  const render = MODULES[definition.module] as Render | undefined;
  return render ? render((definition.config ?? {}) as never, definition) : null;
}

// ----- The wrapper ----------------------------------------------------------

/** One module in its wrapper — `.module .<name>-module`, on a pane of glass
 *  where it belongs (lib/glassLayout.ts) — with its optional header. */
export default function Module({
  definition,
  hidden = false,
}: {
  definition: ModuleDefinition;
  /** Standing down for the globe (`hideWithGlobeDaily`), or waiting for
   *  the webcam (`onlyWithWebcam`): faded out, still mounted. */
  hidden?: boolean;
}) {
  const content = renderModule(definition);
  // Collapse the wrapper when the module renders nothing.
  if (content == null) return null;
  const className = `module ${definition.module}-module${globeClass(
    canStandDown(definition),
    hidden,
  )}`;
  const inside = (
    <>
      {definition.header && <header>{definition.header}</header>}
      <div className="module-content">{content}</div>
    </>
  );
  if (!onGlass(definition)) return <div className={className}>{inside}</div>;
  return (
    <GlassPane className={className} rain={rainSide(definition.position)}>
      {inside}
    </GlassPane>
  );
}

/** The classes that fade a module, or a region, out for the globe or
 *  until the webcam (styles/regions.css): `globe-yields` on whatever can
 *  stand down, for the fade back in, and `globe-hidden` while it has. */
export function globeClass(yields: boolean, hidden: boolean): string {
  if (!yields) return "";
  return hidden ? " globe-yields globe-hidden" : " globe-yields";
}
