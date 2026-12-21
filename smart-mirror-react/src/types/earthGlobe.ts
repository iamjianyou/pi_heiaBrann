// The Earth globe's config (config/modules/earthGlobe.ts).
import type { TimeWindow } from "./app";

/** One-off dates for a place or a focus, the same as a module's own
 *  (lib/moduleSchedule's inOneOffDates): on from `showFrom` (inclusive)
 *  until `showUntil` (exclusive), and off from `hideFrom` until `hideUntil`,
 *  local wall-clock ISO with no zone ("2026-12-20T00:00"). Any may stand
 *  alone. Looked at every 30 s, so a pin or a lean-in for one day takes
 *  itself down after it. Default: always. */
interface EarthDates {
  showFrom?: string;
  showUntil?: string;
  hideFrom?: string;
  hideUntil?: string;
}

/** A place name on the globe, optionally with a pin and a local clock. */
export interface EarthPlace extends EarthDates {
  /** Place name, e.g. "Bergen" or "温州". */
  name: string;
  /** Tone-marked Mandarin pronunciation shown under the name. */
  pinyin?: string;
  /** Degrees, north positive. */
  lat: number;
  /** Degrees, east positive. */
  lon: number;
  /** IANA zone for a clock with the name, e.g. "Europe/Oslo". No clock
   *  when absent. */
  timeZone?: string;
  /** Home: a pulsing gold beacon and the name in gold. Otherwise a small red
   *  pin. Either way, with a `timeZone`, the date (small) and the time go on
   *  the last line. Default false. */
  highlight?: boolean;
  /** The colour of the name and pronunciation of a place that is not a
   *  `highlight` (a home keeps its own brighter gold): "gold", the default,
   *  or "white" to set one place apart from the rest. A region's either way
   *  is quieter than a city's. */
  labelTone?: "gold" | "white";
  /** First choice of side for the name and time. The label still moves to
   *  the other side whenever that one lands on less (another pin or label,
   *  with the homes placed first). Default "right". */
  labelSide?: "left" | "right";
  /** A province or other area rather than a point: no pin, and the name
   *  written lightly over its middle (`lat`/`lon` is that middle, not the
   *  capital), so neighbouring names keep their distance. Left out where it
   *  would land on a pin or another name. Default false. */
  region?: boolean;
  /** Shown only once the globe has zoomed in this far (the `zoom` of a
   *  `focus`), fading in over the last 1 before it. Default: always. */
  minZoom?: number;
  /** A note about the place, such as who lives there: a thin gold line
   *  from the pin out to a small pane of dark glass holding `text`. The
   *  part of the text that is `accent` (the names, say) is written in the
   *  home's gold, the rest in cream; an emoji in the text is drawn as the
   *  system's. The box goes down and to the right if nothing is there,
   *  otherwise up-right, down-left or up-left, placed after the city names
   *  so it keeps out of them. `minZoom` works like the place's own: the box
   *  fades in as the globe leans in. Default: no note. */
  callout?: { text: string; accent?: string; minZoom?: number };
}

/** Real flights on the globe, where they are right now (lib/flights). */
export interface EarthFlights {
  /** The airports the flights below refer to, by any short code — the IATA
   *  one ("OSL") is needed for `between`. `name` is the city as the mirror
   *  writes it; `timeZone` (IANA) puts the arrival time in that city's own
   *  clock, else the mirror's. */
  airports: Record<
    string,
    { name: string; lat: number; lon: number; timeZone?: string }
  >;
  /** Flights to follow by name, wherever in the world they are. `callsign`
   *  is the ICAO one the aircraft transmits ("SAS997", not "SK997"); `to` is
   *  the destination's code in `airports`; `label` is what the mirror writes
   *  beside it (default: the callsign); `via` names the corridor in
   *  `corridors` its airline flies (default: the direct line); `from` is
   *  where it took off, a code in `airports` — with it, a flight picked up
   *  half-way still has a line behind it back to the airport, along its
   *  corridor, where its real track is not known. */
  list?: {
    callsign: string;
    label?: string;
    from?: string;
    to: string;
    via?: string;
    /** Its timetable, in local time: `departs` from `from`, `arrives` at
     *  `to` ("HH:MM"; a next-day arrival is worked out), on `days` (0 = Sun
     *  … 6 = Sat, the day it leaves, local; default every day). With these
     *  and `from`, a flight nobody can hear is still drawn — placed by the
     *  clock along its way, dimmed — until it is heard, when the real
     *  position takes over. Both airports need a `timeZone`. */
    departs?: string;
    arrives?: string;
    days?: number[];
    /** Use this leg only as a timetable for connections, without drawing or
     *  polling it. Useful when the callsign is shared with another leg. */
    connectionOnly?: boolean;
  }[];
  /** Show at most one live onward flight per hub. It must leave the same
   *  hub on the arrival day, with at least `transferMinutes` to change
   *  planes. Both lists refer to timetabled callsigns in `list`. */
  connections?: {
    inbound: string[];
    onward: string[];
    transferMinutes: number;
  }[];
  /** The ways airlines really go, as [lat, lon] waypoints. A flight's plan
   *  is not public, so where it has been is drawn from what was heard and
   *  where it is going is taken to be its corridor: the dotted line ahead
   *  of it, and the line it is carried along when nobody can hear it. Write
   *  each one way; it is flown both. */
  corridors?: Record<string, [number, number][]>;
  /** Pairs of airports, IATA codes from `airports`, no more than about 800
   *  km apart: every flight between the two, either way, is found live and
   *  drawn, labelled with its flight number and where it left from. */
  between?: [string, string][];
  /** The stretch of sky OpenSky is asked about, [latMin, lonMin, latMax,
   *  lonMax] in degrees. The whole world is over a megabyte and OpenSky
   *  often stalls part-way through sending it; a box leaving out the busy
   *  skies the other services already cover is a tenth of that. Default:
   *  the whole world. */
  openSkyBox?: [number, number, number, number];
  /** Write each flight's label beside it. Default true. */
  labels?: boolean;
  /** Under the label, how long until it lands and the local time it will:
   *  "2t 40m · 06:05". An estimate from the way still to go, usually within
   *  a quarter of an hour of the timetable (lib/flights). Default true. */
  eta?: boolean;
}

/** A part of the world the globe leans in on as it comes round. */
export interface EarthFocus extends EarthDates {
  /** The meridian the focus is centred on, degrees east. */
  lon: number;
  /** How far either side of `lon` it reaches, degrees. The zoom, tilt and
   *  slow-down all ease in over this distance and out again. Neighbours may
   *  overlap: there they share the view, easing from one to the next.
   *  Default 50. */
  width?: number;
  /** How much bigger the Earth is drawn at the centre of the focus: 1.5 is
   *  half as big again, 0.85 steps back a little. Default 1, no zoom. */
  zoom?: number;
  /** How many times slower the turn is at the centre of the focus; below 1
   *  it is quicker instead (0.5 is twice the pace). The whole turn still
   *  takes `secondsPerTurn`, so time spent here is taken from, or given to,
   *  the rest of the world. Default 1, no change. */
  slow?: number;
  /** How many times wider the view of the sky is at the centre of the focus,
   *  so more of the Sun, Moon and planets fit on screen at once. Best with a
   *  `zoom` below 1: the Earth small, in its place among them. Default 1. */
  skyWide?: number;
  /** Show the entire celestial sphere near the centre of this focus. */
  fullSky?: boolean;
  /** Fly out from here: the camera pulls back from the Earth past the Moon,
   *  the planets, the nearest stars, out of the Milky Way and through the
   *  galaxies to the edge of all that can be seen, and comes home
   *  (globe/spaceFlight.ts). Where on the turn it goes is `flightRoad`; this
   *  focus's `slow` is what gives it its time, and its `zoom` and `skyWide`
   *  are not used while it is on, the flight has the view. Default false. */
  spaceFlight?: boolean;
  /** The flight's road over the turn, as the longitudes facing us when it
   *  leaves the Earth, when it is furthest out, and when it is home: [leave,
   *  far, home], degrees east. The globe turns westward, so each is further
   *  west than the one before, and it comes home to what lies just west of
   *  where it left. Default [-68, 180, 150]: out over the Pacific and home
   *  to China, as on the Wenzhou mirror (globe/flightPath.ts). */
  flightRoad?: [number, number, number];
  /** Degrees the view is tipped north at the centre of the focus, so the
   *  place sits in the middle of the screen. Default: `viewLat`, no change. */
  viewLat?: number;
}

export interface EarthGlobeConfig {
  /** Pins on the globe, each with its local time. Default Bergen and
   *  Wenzhou. */
  places?: EarthPlace[];
  /** Globe radius as a fraction of screen height. Default 0.34. */
  radius?: number;
  /** Height of the globe's centre as a fraction of screen height, from the
   *  top; below 0.5 raises it, freeing the foot of the screen. The sky moves
   *  with it. Default 0.5. */
  centerY?: number;
  /** Seconds for one full turn. It always spins west to east, never back.
   *  Default 120. */
  secondsPerTurn?: number;
  /** Revolutions per appearance, fractions allowed. The globe stays for this
   *  much of a `secondsPerTurn` turn — 0.5 is half a turn — so a short visit
   *  does not force a fast spin. The rotation runs off the wall clock, so each
   *  appearance carries on from the last rather than restarting, and half a
   *  turn each time still shows the whole world across visits. Default 1. */
  turns?: number;
  /** Wait between appearances, ms — the time the photos have the background
   *  to themselves, NOT the whole cycle. Default 300000 (5 min). */
  hiddenMs?: number;
  /** Times of day (local "HH:MM") when the globe stays up the whole time,
   *  turning, with no photos. When one ends the cycle starts afresh, photos
   *  first. Default none: the cycle just runs. */
  steadyWindows?: TimeWindow[];
  /** Degrees the view is tipped toward the north. Default 25. */
  viewLat?: number;
  /** Frames per second at most. Default 30. Frames go out on the display's
   *  refresh, a whole number of refreshes apart (30 = every second one at
   *  60 Hz); if the machine cannot keep up, the globe drops its own
   *  resolution, then the rate (20, 15), and climbs back with room to spare. */
  fps?: number;
  /** Keep turning through the low-activity windows. Default false. */
  alwaysOn?: boolean;
  /** Lay today's real cloud cover over the globe, fetched every two hours
   *  (lib/liveClouds). False keeps the bundled map. Default true. */
  liveClouds?: boolean;
  /** How much of the cloud cover is drawn, 0 to 1. Below 1 the thin haze
   *  and broken cloud drop out first, leaving the big weather systems, so
   *  more of the land and sea shows; 0 is a cloudless Earth. Default 1. */
  cloudCover?: number;
  /** Let the city lights breathe a little on the night side. Default true. */
  shimmer?: boolean;
  /** How bright the night side's land is under a FULL moon overhead: 0 is
   *  black between the city lights, 1 is nearly daylight. The real Moon
   *  scales it — where it is up, and by its phase — so a crescent, or a
   *  Moon over the far side, leaves the night side dark but for its lights
   *  and the coastlines. Default 0.35. */
  nightLand?: number;
  /** How strongly the mountains catch the light and cast shade: 0 is flat,
   *  1 is natural, 2 is dramatic. With `detail` "ultra" it also sets the
   *  homes' 3D terrain in the zoom: the mountains drawn 4x as tall per 1,
   *  lit by the real sun, throwing shadows when it is low. 0 turns that off
   *  too, sparing the GPU. Default 1. */
  relief?: number;
  /** The sun glinting off the sea. Default true. */
  glint?: boolean;
  /** Clouds cast shadows on the ground and are shaded themselves, so the
   *  cover reads as having height. Default true. */
  cloudShadows?: boolean;
  /** Draw China's border on the globe: a fine gold line round the whole
   *  country, land borders and coast, and the nine dashes in the South China
   *  Sea, by day and night. The lines are Natural Earth's (1:10m, China's
   *  point of view — Taiwan, Hainan and the rest as on maps published in
   *  China), the outline simplified to about 2 km, in
   *  assets/earth/china-outline.json. Default false. */
  chinaBorder?: boolean;
  /** Parts of the world to zoom in on and linger over as they come round.
   *  Default none: a steady turn at one size. */
  focus?: EarthFocus[];
  /** Which of the globe's two parts to show (globe/universeLayer.ts):
   *   "earth"     the Earth turning, with its places, flights and lean-ins,
   *               and never the flight out into space;
   *   "universe"  the flight out into space and home, played over and over
   *               (the focus with `spaceFlight` gives its road and pace, or
   *               the default road at the plain turn's pace);
   *   "both"      the Earth turning, and the flight when the turn reaches
   *               its focus.
   *  Default "both". */
  parts?: "earth" | "universe" | "both";
  /** Between visits, small in the bottom-right corner, the Earth part
   *  alone, while the photos have the screen: turning, with the homes
   *  (the `highlight` places) named on it, with their date and time, as
   *  they come round. The webcam has the
   *  corner through the visit (LiveCamConfig's `cornerMs`). Set from
   *  CORNER_VIEW in config/switches.ts. Default false. */
  corner?: boolean;
  /** The constellations round the Earth (globe/constellations.ts): the
   *  famous ones and the zodiac, as faint lines between their stars with
   *  their names, where they are in today's sky. Default true. */
  constellations?: boolean;
  /** Real flights drawn where they are right now (lib/flights). Default
   *  none. */
  flights?: EarthFlights;
  /** Use the land map of the current month, so the snow comes and goes with
   *  the seasons. False keeps the single bundled map. Default true. */
  seasonal?: boolean;
  /** How detailed the Earth's maps are. "standard" is 2048x1024 throughout.
   *  "high" takes the land map to 4096x2048. "ultra" adds the 500 m detail
   *  round the two homes, day and night (EarthGlobe's INSETS), which is
   *  what keeps the picture sharp when a `focus` zooms in, and their 3D
   *  terrain — for about 240 MB of GPU memory in all. A GPU that
   *  cannot take a level drops to the one below by itself. Default
   *  "standard". */
  detail?: "standard" | "high" | "ultra";
}
