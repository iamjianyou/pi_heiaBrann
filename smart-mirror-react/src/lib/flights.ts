import type { EarthFlights } from "../types";

/**
 * Real flights in the air right now, for the globe.
 *
 * Aircraft broadcast where they are, and volunteers' receivers on the ground
 * pick it up. Four free services built on that are used here, each for what
 * it is good at:
 *
 *  - adsb.fi and adsb.lol answer in real time — positions a second or two
 *    old — for one callsign, or for everything within 250 nautical miles of a
 *    point. They are asked in turn, so neither is leant on.
 *  - The OpenSky Network lists every aircraft in a stretch of sky at once,
 *    but only about a hundred times a day. It is the wide net, cast every
 *    twenty minutes over `openSkyBox`, that picks up flights the others
 *    cannot hear (it has receivers in China they lack). It also keeps each
 *    aircraft's track — the path it has actually flown since take-off —
 *    which is asked for once per flight.
 *  - adsbdb knows which route a callsign flies. It is how "everything between
 *    Bergen and Oslo" is picked out of the aircraft over southern Norway.
 *
 * So a flight named in `list` is looked for by callsign every couple of
 * minutes until it turns up — on adsb.fi/adsb.lol, or in the wide net — and
 * then followed in real time, one question every few seconds going round
 * those in the air. A
 * pair of airports in `between` is watched as a circle of sky, asked every
 * fifteen seconds, and each aircraft in it is kept if its route is that pair.
 *
 * WHERE IT HAS BEEN is real: the track from OpenSky, added to with every
 * position heard since. A stretch nobody heard is marked as a gap, not
 * papered over.
 *
 * WHERE IT IS GOING is not public — a flight plan is the airline's and the
 * controllers' — so the way ahead is the corridor its airline is known to
 * use (`corridors` in config): south of Russia and Ukraine for the European
 * airlines, which may not overfly Russia; across the Baltic and Russia for
 * the Chinese ones, which may. A flight with no corridor takes the direct
 * line. That is an assumption, and the globe draws it as one.
 *
 * What none of this can fix is the map of receivers: there are next to none
 * across Russia, Central Asia and western China, so a flight there goes
 * unheard for hours. Between reports each one is carried forward from where
 * it was last heard, at the speed it had, along that way ahead — an
 * estimate, flagged as one, that snaps back to the truth the moment it is
 * heard again.
 *
 * And a listed flight with a timetable (`departs`, `arrives`, `days`) is
 * drawn even before anyone has heard it: placed by the clock along its way,
 * as that same kind of estimate, until it is heard and the real position
 * takes over. The timetable cannot know about a delay or a cancellation, so
 * a flight seen at the gate, or already landed, is kept out of the air.
 * Onward connections use the timetable only to qualify departures. They
 * are drawn only with a fresh airborne report, at most one per hub.
 *
 * Everything goes through the Vite proxy, and only while the globe is
 * drawing: one request at a time, at most one every second and a half.
 */

// OpenSky's free, anonymous allowance is 400 credits a day per network
// address, and the list over `openSkyBox` costs 4. Every 20 minutes is 288
// a day at most — the globe is only up for part of each hour, so in practice
// far fewer — which leaves room for the odd retry. Running out costs nothing
// but a "try later" until the daily refill; there is no paid tier to fall
// into without signing up for one.
const OPENSKY_MS = 20 * 60 * 1000;
const AREA_MS = 15 * 1000;
const POLL_MS = 20 * 1000; // per flight, at the soonest
/** A listed flight not yet in the air is looked for this often. */
const DISCOVER_MS = 2 * 60 * 1000;
const GAP_MS = 1500; // between any two requests
const BACKOFF_MS = 5 * 60 * 1000; // a source that failed is left alone
const OPENSKY_BACKOFF_MS = 30 * 60 * 1000; // its "slow down" means the day's budget
/** OpenSky's whole-world list is over a megabyte, and now and then the
 *  server sends the start of it and stalls. Nothing waits longer than this
 *  for a response to finish — a stalled request would otherwise hold up
 *  every job behind it for good. */
const OPENSKY_TIMEOUT_MS = 30 * 1000;
const TIMEOUT_MS = 12 * 1000;
/** A stalled list is asked for again this soon — once; a second failure in a
 *  row waits for the next regular turn, so a bad day cannot eat the
 *  allowance. */
const OPENSKY_RETRY_MS = 2 * 60 * 1000;
/** A report older than this counts as an estimate, not a sighting. */
const FRESH_MS = 2 * 60 * 1000;
/** Nothing is carried forward longer than this without being heard. */
const MAX_SILENT_MS = 8 * 60 * 60 * 1000;
const ROUTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ROUTE_STORE = "mirror.flightRoutes.v1";
const EARTH_R_M = 6_371_000;
const NM_M = 1852;
/** Within this of the destination (radians, ~15 km) it has arrived. */
const ARRIVED = 15_000 / EARTH_R_M;
/** Slower than this (m/s) it is landing, taxiing or parked... */
const MIN_SPEED = 60;
/** ...unless it is this high (m), when the speed is a stale reading — OpenSky
 *  now and then reports 100 km/h for an airliner at cruise height. */
const CRUISE_ALT_M = 3000;

// The track. A track request costs as much as the whole-world list, so it is
// made once per flight, and once more when a flight turns up again after a
// long silence — OpenSky may have heard what the snapshots here missed.
/** Tracks are left alone when fewer credits than this remain for the day. */
const TRACK_MIN_CREDITS = 80;
const TRACK_AGAIN_MS = 60 * 60 * 1000;
/** Silence after which a fresh fix asks for the track again. */
const TRACK_AFTER_SILENCE_MS = 45 * 60 * 1000;
/** Fixes closer together than this (radians, ~15 km) are one fix. */
const FIX_APART = 15_000 / EARTH_R_M;
/** Two fixes further apart than this (~400 km), or longer than twenty
 *  minutes apart, have a leg between them that nobody heard. */
const GAP_APART = 400_000 / EARTH_R_M;
const GAP_MS_APART = 20 * 60 * 1000;
const MAX_FIXES = 600;
/** Off the corridor by more than this (~1,200 km), the flight is evidently
 *  not using it, and the direct line is the better guess. */
const OFF_CORRIDOR = 1_200_000 / EARTH_R_M;
/** First heard further than this from the airport it left (~50 km): the
 *  way from the airport is drawn in as an unheard leg. */
const ORIGIN_NEAR = 50_000 / EARTH_R_M;
/** Within this of the destination (~100 km), down on the ground is landed. */
const DEST_NEAR = 100_000 / EARTH_R_M;
/** The timetable gives the gates; the wheels leave and touch down this much
 *  inside them. */
const TAXI_OUT_MS = 15 * 60 * 1000;
const TAXI_IN_MS = 10 * 60 * 1000;
/** Seen on the ground at the start, it is not put in the air by the clock
 *  for this long: a late departure, until it is heard going. */
const GROUND_HOLD_MS = 20 * 60 * 1000;
/** Start looking for a selected onward flight before its scheduled takeoff
 *  and give it time to turn up if it runs late. */
const CONNECTION_EARLY_MS = 30 * 60 * 1000;
const CONNECTION_LATE_MS = 3 * 60 * 60 * 1000;

// The arrival estimate. The speed an aircraft has this minute is the speed
// of this minute's wind: over the Baltic with the jet stream behind it, a
// flight to China does 1,000 km/h that it will not keep across Siberia. So
// the next thousand kilometres are reckoned at the speed in hand and the rest
// at a long-haul average, the distance is stretched for the airways that no
// flight follows straight, and the descent gets its slower minutes.
/** A long-haul cruise over the ground, averaged across winds (~865 km/h). */
const TYPICAL_SPEED = 240;
/** Kilometres the present speed is trusted for. */
const NEAR_M = 1_000_000;
/** How much longer the flown route is than the direct line... */
const ROUTE_FACTOR = 1.06;
/** ...and than a corridor, which already has the route's big bends in it. */
const CORRIDOR_FACTOR = 1.02;
/** The descent and approach are slower than any cruise. */
const APPROACH_MS = 8 * 60 * 1000;

export type Vec3 = [number, number, number];

export interface TrackedFlight {
  callsign: string;
  /** What to write beside it, e.g. "SK997 København". */
  label: string;
  /** Where it is now, Earth-fixed unit vector. */
  pos: Vec3;
  /** Unit vector along its course, tangent to the surface at `pos`. */
  dir: Vec3;
  /** Where it is going. */
  dest: Vec3;
  /** Its code in `airports`, e.g. "PVG". */
  to: string;
  /** When it should land, epoch ms. An estimate from the way still to go
   *  (see TYPICAL_SPEED and its neighbours), typically within a quarter of
   *  an hour of the timetable on a long haul. */
  etaMs: number;
  /** Not heard for a while: this position is carried forward, not seen —
   *  or not heard at all, and placed by its timetable. */
  estimated: boolean;
  /** Where it has been since take-off, oldest first, ending at `pos`, as
   *  stretches: `heard` ones are positions it really reported; the others
   *  are legs nobody heard, laid along its corridor (or straight, without
   *  one) between the last fix before and the first after. */
  flown: { path: Vec3[]; heard: boolean }[];
  /** The way still to go, as far as it can be known: from `pos`, through
   *  what is left of its airline's corridor, to the destination. */
  ahead: Vec3[];
}

/** Where a flight is bound, what to call it, and the corridor it is taken to
 *  follow there — waypoints in the order it meets them (empty: direct). */
type Going = {
  dest: Vec3;
  label: string;
  to: string;
  via: Vec3[];
  /** Where it took off, when known: the start of the line behind it. */
  origin: Vec3 | null;
  /** Its timetable, when given: how it is placed while nobody hears it. */
  sched: Schedule | null;
  connectionOnly?: boolean;
};

/** A flight's timetable, local times at each end. */
type Schedule = {
  from: string; // airport code
  departs: string; // "HH:MM" at the origin
  arrives: string; // "HH:MM" at the destination
  days: number[] | null; // 0 = Sun … 6 = Sat, origin local; null = daily
  fromTz: string;
  toTz: string;
};
type ScheduleSlot = { dep: number; arr: number; off: number; on: number };

/** One place the aircraft was really heard, and when (ms). */
type Fix = { t: number; v: Vec3 };

type Report = Going & {
  at: number; // ms, when it was at `pos`
  pos: Vec3;
  speed: number; // m/s over the ground
  polledAt: number;
  /** The aircraft's 24-bit address, which is what a track is asked for by. */
  hex: string | null;
  trail: Fix[];
  /** When its track was last fetched; 0 = never. */
  trackAt: number;
  /** Heard again after a long silence: the track may have filled in. */
  trackStale: boolean;
};
type Route = { from: string; to: string; flight: string | null; at: number };
/** One aircraft as adsb.fi and adsb.lol describe it. */
type Heard = {
  hex?: string;
  flight?: string;
  lat?: number;
  lon?: number;
  gs?: number; // knots
  alt_baro?: number | "ground";
  seen_pos?: number; // seconds ago
};

const reports = new Map<string, Report>();
/** When each flight was last down — seen on the ground, or reckoned to have
 *  landed — and whether that was at its destination. Keeps the timetable
 *  from flying an aircraft that has already landed, or is late leaving. */
const downAt = new Map<
  string,
  { t: number; atDest: boolean; landedAt?: number; lastAirAt?: number }
>();
/** Each timetabled flight's slot in the air, worked out at most every half
 *  minute rather than at every frame the globe draws. */
const slotCache = new Map<
  string,
  { at: number; slot: ScheduleSlot | null }
>();
const SLOT_CHECK_MS = 30 * 1000;
let connectionCache: { at: number; slots: Map<string, ScheduleSlot> } | null = null;
const routes = new Map<string, Route | null>(); // null: looked up, unknown
const routeQueue: string[] = [];
const areaAt = new Map<string, number>();
const lookedForAt = new Map<string, number>();
const blockedUntil: Record<string, number> = {};
let openskyAt = 0;
/** OpenSky's own count of what is left of the day's allowance for track
 *  requests, when told. (The whole-world list is counted separately.) */
let trackCredits: number | null = null;
/** When OpenSky says "too many", how long it says to wait (seconds). */
let openSkyRetryAfterS: number | null = null;
/** The last list request failed: the next failure does not retry early. */
let listFailedLast = false;
let nextAt = 0;
let busy = false;
let flip = false; // which of the two real-time services is next

const toVec = (latDeg: number, lonDeg: number): Vec3 => {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  return [
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  ];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};
const angle = (a: Vec3, b: Vec3) =>
  Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

/** `a` carried `by` radians along the great circle toward `b`, with the
 *  direction of travel there. */
function step(a: Vec3, b: Vec3, by: number): { pos: Vec3; dir: Vec3 } {
  const cos = dot(a, b);
  // The way toward b, at right angles to a.
  const t = unit([b[0] - a[0] * cos, b[1] - a[1] * cos, b[2] - a[2] * cos]);
  const c = Math.cos(by);
  const s = Math.sin(by);
  return {
    pos: [a[0] * c + t[0] * s, a[1] * c + t[1] * s, a[2] * c + t[2] * s],
    dir: [t[0] * c - a[0] * s, t[1] * c - a[1] * s, t[2] * c - a[2] * s],
  };
}

// ---- The timetable's clock -----------------------------------------------------

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

/** The wall clock in `tz` at `ms`: year, month (1–12), day, hour, minute. */
function wallParts(ms: number, tz: string) {
  let fmt = zoneFormats.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    zoneFormats.set(tz, fmt);
  }
  const parts = fmt.formatToParts(new Date(ms));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** The instant the clocks in `tz` read `hhmm` on day `d` of month `m` (days
 *  past the month's end roll over into the next). */
function wallClock(y: number, m: number, d: number, hhmm: string, tz: string): number {
  const [h, min] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  // The zone's offset, taken at the guess and again at the answer, so a
  // change of clocks in between is landed on the right side of.
  const offset = (at: number) => {
    const p = wallParts(at, tz);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Math.floor(at / 60_000) * 60_000;
  };
  const first = guess - offset(guess);
  return guess - offset(first);
}

function localDay(ms: number, tz: string, back = 0): Date {
  const { y, m, d } = wallParts(ms, tz);
  return new Date(Date.UTC(y, m - 1, d - back));
}

function scheduledLeg(s: Schedule, day: Date): ScheduleSlot | null {
  if (s.days && !s.days.includes(day.getUTCDay())) return null;
  const dep = wallClock(
    day.getUTCFullYear(),
    day.getUTCMonth() + 1,
    day.getUTCDate(),
    s.departs,
    s.fromTz,
  );
  // The first time the clocks at the far end read `arrives` after it left.
  const there = wallParts(dep, s.toTz);
  for (let k = 0; k < 3; k++) {
    const arr = wallClock(there.y, there.m, there.d + k, s.arrives, s.toTz);
    if (arr - dep >= 20 * 60 * 60 * 1000) break;
    if (arr > dep + 60 * 60 * 1000) {
      return { dep, arr, off: dep + TAXI_OUT_MS, on: arr - TAXI_IN_MS };
    }
  }
  return null;
}

/** Yesterday's departure may still be flying on this side of midnight. */
function airborneBySchedule(nowMs: number, s: Schedule): ScheduleSlot | null {
  for (const back of [0, 1]) {
    const slot = scheduledLeg(s, localDay(nowMs, s.fromTz, back));
    if (slot && nowMs >= slot.off && nowMs < slot.on) return slot;
  }
  return null;
}

/** The length of a path of great-circle legs, radians. */
const pathLength = (path: Vec3[]) =>
  path.slice(1).reduce((sum, p, i) => sum + angle(path[i], p), 0);

/** The point `by` radians along a path, the direction of travel there, the
 *  path up to that point and the path from it on. Null once it would have
 *  reached the end. */
function advance(
  path: Vec3[],
  by: number,
): { pos: Vec3; dir: Vec3; done: Vec3[]; rest: Vec3[] } | null {
  if (pathLength(path) - by < ARRIVED) return null;
  let left = by;
  for (let i = 0; i + 1 < path.length; i++) {
    const leg = angle(path[i], path[i + 1]);
    if (left > leg) {
      left -= leg;
      continue;
    }
    // A leg too short to have a direction: look to the one after.
    if (leg < 1e-6) continue;
    const at = step(path[i], path[i + 1], left);
    return {
      ...at,
      done: [...path.slice(0, i + 1), at.pos],
      rest: [at.pos, ...path.slice(i + 1)],
    };
  }
  return null;
}

/** How far `p` is from the leg a→b (radians), and how far along it (0..1)
 *  the nearest point lies. Chords stand in for arcs, which is close enough
 *  for legs of a few hundred kilometres. */
function nearestOn(a: Vec3, b: Vec3, p: Vec3): { t: number; d: number } {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.min(1, Math.max(0, dot(ap, ab) / (dot(ab, ab) || 1e-12)));
  const q = unit([a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
  return { t, d: angle(p, q) };
}

/** Where `p` lies along the corridor line (waypoint index plus the fraction
 *  of the leg after it), and how far off the line it is. */
function alongLine(line: Vec3[], p: Vec3): { at: number; d: number } {
  let best = { at: 0, d: Infinity };
  for (let i = 0; i + 1 < line.length; i++) {
    const n = nearestOn(line[i], line[i + 1], p);
    if (n.d < best.d) best = { at: i + n.t, d: n.d };
  }
  return best;
}

/**
 * A leg nobody heard, from `a` to `b`: along the corridor where both ends
 * are on it — so a gap is never drawn straight across the airspace the
 * airline keeps out of — and straight from one to the other otherwise.
 */
function unheardLeg(a: Vec3, b: Vec3, going: Going): Vec3[] {
  if (going.via.length === 0) return [a, b];
  const line = [...going.via, going.dest];
  const pa = alongLine(line, a);
  const pb = alongLine(line, b);
  if (pa.d > OFF_CORRIDOR || pb.d > OFF_CORRIDOR || pb.at <= pa.at) return [a, b];
  return [a, ...line.filter((_, k) => k > pa.at && k < pb.at), b];
}

/**
 * The way from take-off to `b`, where nobody heard it: out to the start of
 * its corridor and along it, when `b` is on the corridor — so a European
 * airline is not drawn straight across the airspace it keeps out of — and
 * straight otherwise.
 */
function fromOrigin(origin: Vec3, b: Vec3, going: Going): Vec3[] {
  if (going.via.length === 0) return [origin, b];
  const line = [...going.via, going.dest];
  const pb = alongLine(line, b);
  if (pb.d > OFF_CORRIDOR) return [origin, b];
  return [origin, ...line.filter((_, k) => k < pb.at), b];
}

/**
 * The way from `pos` to the destination: straight there with no corridor,
 * otherwise onto the corridor at the point abreast of the aircraft and along
 * what is left of it. Waypoints already behind are dropped, so a flight
 * picked up half-way is not sent back to the start.
 */
function wayAhead(pos: Vec3, going: Going): Vec3[] {
  const { via, dest } = going;
  if (via.length === 0) return [pos, dest];
  const line = [...via, dest];
  let leg = 0;
  let best = { t: 0, d: Infinity };
  for (let i = 0; i + 1 < line.length; i++) {
    const n = nearestOn(line[i], line[i + 1], pos);
    if (n.d < best.d) {
      best = n;
      leg = i;
    }
  }
  if (best.d > OFF_CORRIDOR) return [pos, dest];
  // Abreast of the leg's start: that waypoint is still to come. Anywhere
  // further along it: the next one is.
  const next = best.t > 0.02 ? leg + 1 : leg;
  return [pos, ...via.slice(next), dest];
}

/**
 * GET JSON, giving up after `ms` — on the response AND its body, which is
 * where a stall happens. Rejects on a non-2xx status; `onHeaders` sees the
 * response first, for the headers a failed request still carries.
 */
async function getJson<T>(
  url: string,
  ms: number,
  onHeaders?: (res: Response) => void,
): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ms);
  try {
    const res = await fetch(url, { signal: abort.signal });
    onHeaders?.(res);
    if (!res.ok) {
      throw Object.assign(new Error(`${url.split("?")[0]}: HTTP ${res.status}`), {
        status: res.status,
      });
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Routes: which callsign flies where (adsbdb), remembered for a week ----

try {
  const saved = JSON.parse(localStorage.getItem(ROUTE_STORE) ?? "{}") as Record<
    string,
    Route | { at: number; none: true }
  >;
  for (const [callsign, r] of Object.entries(saved)) {
    if (Date.now() - r.at > ROUTE_TTL_MS) continue;
    routes.set(callsign, "none" in r ? null : r);
  }
} catch {
  /* no storage, or nothing sensible in it: start empty */
}
const routeLookedAt = new Map<string, number>();
function saveRoutes() {
  try {
    const out: Record<string, unknown> = {};
    for (const [callsign, r] of routes) {
      out[callsign] = r ?? { at: routeLookedAt.get(callsign) ?? Date.now(), none: true };
    }
    localStorage.setItem(ROUTE_STORE, JSON.stringify(out));
  } catch {
    /* storage full or unavailable: the lookups are simply repeated */
  }
}

/** The part of an adsbdb answer used here. */
type FlightRoute = {
  origin?: { iata_code?: unknown };
  destination?: { iata_code?: unknown };
  callsign_iata?: string;
};

async function lookUpRoute(callsign: string) {
  let fr: FlightRoute | null = null;
  try {
    const json = await getJson<{ response?: { flightroute?: FlightRoute | null } }>(
      `/adsbdb/v0/callsign/${encodeURIComponent(callsign)}`,
      TIMEOUT_MS,
    );
    fr = json?.response?.flightroute ?? null;
  } catch (err) {
    // 404 is an answer: adsbdb does not know this callsign.
    if ((err as { status?: number }).status !== 404) throw err;
  }
  const from = fr?.origin?.iata_code;
  const to = fr?.destination?.iata_code;
  routeLookedAt.set(callsign, Date.now());
  routes.set(
    callsign,
    typeof from === "string" && typeof to === "string"
      ? { from, to, flight: fr?.callsign_iata ?? null, at: Date.now() }
      : null,
  );
  saveRoutes();
}

/** The flight number as it is on the departure board. adsbdb has it for most
 *  airlines ("SK287") but only the digits for some ("632" for Norwegian), so
 *  those get their airline's two-letter code from the callsign. */
const AIRLINE: Record<string, string> = { NOZ: "DY", NAX: "DY", NSZ: "D8", SAS: "SK", WIF: "WF" };
function flightNumber(callsign: string, known: string | null): string {
  if (known && /^[A-Z]/.test(known)) return known;
  const prefix = callsign.slice(0, 3);
  return `${AIRLINE[prefix] ?? prefix}${known ?? callsign.slice(3)}`;
}

// ---- Reports ----------------------------------------------------------------

/** Fixes in time order, near-duplicates dropped, and thinned when there are
 *  more than the globe has any use for — the older half first. */
function tidy(fixes: Fix[]): Fix[] {
  const sorted = [...fixes].sort((a, b) => a.t - b.t);
  let out: Fix[] = [];
  for (const f of sorted) {
    const last = out[out.length - 1];
    if (last && angle(last.v, f.v) < FIX_APART) continue;
    out.push(f);
  }
  while (out.length > MAX_FIXES) {
    const half = out.length >> 1;
    out = [...out.slice(0, half).filter((_, i) => i % 2 === 0), ...out.slice(half)];
  }
  return out;
}

function hear(
  callsign: string,
  at: number,
  lat: number,
  lon: number,
  speed: number,
  altM: number | null,
  grounded: boolean,
  hex: string | null,
  going: Going,
) {
  const seen = reports.get(callsign);
  const cruising = altM != null && altM > CRUISE_ALT_M;
  if (grounded || (speed < MIN_SPEED && !cruising)) {
    reports.delete(callsign);
    const distance = angle(toVec(lat, lon), going.dest);
    const previous = downAt.get(callsign)?.landedAt;
    downAt.set(callsign, {
      t: at,
      atDest: distance < DEST_NEAR,
      // Repeated reports from the gate must not keep pushing the arrival back.
      landedAt: grounded && distance < ARRIVED
        ? !seen && previous != null && Math.abs(at - previous) < MAX_SILENT_MS
          ? Math.min(at, previous)
          : at
        : undefined,
    });
    return;
  }
  // High up and "slow": keep the speed it had, or a long-haul one.
  if (speed < MIN_SPEED) speed = seen?.speed ?? TYPICAL_SPEED;
  if (seen && at <= seen.at) return; // older news than we have
  const pos = toVec(lat, lon);
  reports.set(callsign, {
    ...going,
    at,
    pos,
    speed,
    polledAt: seen?.polledAt ?? 0,
    hex: hex ?? seen?.hex ?? null,
    trail: tidy([...(seen?.trail ?? []), { t: at, v: pos }]),
    trackAt: seen?.trackAt ?? 0,
    trackStale:
      (seen?.trackStale ?? false) ||
      (!!seen && at - seen.at > TRACK_AFTER_SILENCE_MS),
  });
}

/** One aircraft from adsb.fi / adsb.lol into the reports. */
function hearLive(a: Heard, going: Going) {
  const callsign = (a.flight ?? "").trim();
  if (!callsign || typeof a.lat !== "number" || typeof a.lon !== "number") return;
  hear(
    callsign,
    Date.now() - (a.seen_pos ?? 0) * 1000,
    a.lat,
    a.lon,
    (a.gs ?? 0) * 0.5144,
    typeof a.alt_baro === "number" ? a.alt_baro * 0.3048 : null,
    a.alt_baro === "ground",
    typeof a.hex === "string" ? a.hex.replace(/^~/, "").toLowerCase() : null,
    going,
  );
}

async function liveJson(fi: string, lol: string): Promise<Heard[]> {
  flip = !flip;
  // The one whose turn it is, unless it is resting after a failure.
  const order = flip ? ["adsbfi", "adsblol"] : ["adsblol", "adsbfi"];
  const source = order.find((s) => Date.now() >= (blockedUntil[s] ?? 0));
  if (!source) return [];
  try {
    const json = await getJson<{ ac?: Heard[]; aircraft?: Heard[] }>(
      source === "adsbfi" ? `/adsbfi${fi}` : `/adsblol${lol}`,
      TIMEOUT_MS,
    );
    return json.ac ?? json.aircraft ?? [];
  } catch (err) {
    blockedUntil[source] = Date.now() + BACKOFF_MS;
    throw err;
  }
}

/** GET from OpenSky. A track request also reads off what is left of the
 *  day's track allowance. */
function openSkyJson<T>(path: string, ms: number): Promise<T> {
  return getJson<T>(`/opensky${path}`, ms, (res) => {
    const wait = Number(res.headers.get("x-rate-limit-retry-after-seconds"));
    openSkyRetryAfterS =
      res.status === 429 && Number.isFinite(wait) && wait > 0 ? wait : null;
    if (!path.startsWith("/api/tracks")) return;
    const left = Number(res.headers.get("x-rate-limit-remaining"));
    if (res.headers.has("x-rate-limit-remaining") && Number.isFinite(left)) {
      trackCredits = left;
    }
  });
}

// ---- The jobs, one at a time -------------------------------------------------

type Setup = {
  named: Map<string, Going>;
  connections: NonNullable<EarthFlights["connections"]>;
  onward: Set<string>;
  pairs: { key: string; a: string; b: string; lat: number; lon: number; nm: number }[];
  airports: EarthFlights["airports"];
  /** The query string for OpenSky's list: a box, or the whole world. */
  openSkyQuery: string;
};

function setUp(cfg: EarthFlights): Setup {
  const named = new Map<string, Going>();
  for (const f of cfg.list ?? []) {
    const to = cfg.airports[f.to];
    if (!to) continue;
    const dest = toVec(to.lat, to.lon);
    // A corridor is written one way and flown both: it is turned round for a
    // flight whose destination is at its near end.
    let via = (f.via ? (cfg.corridors?.[f.via] ?? []) : []).map(([lat, lon]) =>
      toVec(lat, lon),
    );
    if (via.length > 1 && angle(dest, via[0]) < angle(dest, via[via.length - 1])) {
      via = via.reverse();
    }
    const from = f.from ? cfg.airports[f.from] : undefined;
    named.set(f.callsign, {
      dest,
      label: f.label ?? f.callsign,
      to: f.to,
      via,
      origin: from ? toVec(from.lat, from.lon) : null,
      connectionOnly: f.connectionOnly,
      sched:
        f.from && from?.timeZone && to.timeZone && f.departs && f.arrives
          ? {
              from: f.from,
              departs: f.departs,
              arrives: f.arrives,
              days: f.days?.length ? f.days : null,
              fromTz: from.timeZone,
              toTz: to.timeZone,
            }
          : null,
    });
  }
  const pairs = (cfg.between ?? []).flatMap(([a, b]) => {
    const A = cfg.airports[a];
    const B = cfg.airports[b];
    if (!A || !B) return [];
    // A circle of sky that holds the whole route, with room to spare — as
    // far as the services allow.
    const va = toVec(A.lat, A.lon);
    const vb = toVec(B.lat, B.lon);
    const mid = unit([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]);
    const half = ((angle(va, vb) / 2) * EARTH_R_M) / NM_M;
    return [
      {
        key: `${a}-${b}`,
        a,
        b,
        lat: (Math.asin(mid[2]) * 180) / Math.PI,
        lon: (Math.atan2(mid[1], mid[0]) * 180) / Math.PI,
        nm: Math.min(250, Math.ceil(half + 40)),
      },
    ];
  });
  const box = cfg.openSkyBox;
  const openSkyQuery = box
    ? `?lamin=${box[0]}&lomin=${box[1]}&lamax=${box[2]}&lomax=${box[3]}`
    : "";
  const connections = cfg.connections ?? [];
  const onward = new Set(connections.flatMap((c) => c.onward));
  return { named, connections, onward, pairs, airports: cfg.airports, openSkyQuery };
}

/** Use the timetable if reception was lost. When we heard it land late or
 *  still flying past its expected arrival, allow for that delay. */
function connectionArrival(callsign: string, leg: ScheduleSlot): number {
  const down = downAt.get(callsign);
  let arrival = leg.arr;
  for (const observed of [down?.landedAt, down?.lastAirAt, reports.get(callsign)?.at]) {
    if (observed != null && observed >= leg.off && observed <= leg.arr + MAX_SILENT_MS) {
      arrival = Math.max(arrival, observed + TAXI_IN_MS);
    }
  }
  return arrival;
}

function selectConnections(nowMs: number, s: Setup): Map<string, ScheduleSlot> {
  const selected = new Map<string, ScheduleSlot>();
  for (const group of s.connections) {
    for (const inbound of group.inbound) {
      const feed = s.named.get(inbound);
      if (!feed?.sched) continue;
      // A late Bergen flight may still be in the air two calendar dates
      // after the inbound left China, when the clocks are read there.
      for (const back of [0, 1, 2]) {
        const leg = scheduledLeg(feed.sched, localDay(nowMs, feed.sched.fromTz, back));
        if (!leg) continue;
        const ready = connectionArrival(inbound, leg) + group.transferMinutes * 60_000;
        for (const callsign of group.onward) {
          const onward = s.named.get(callsign);
          if (!onward?.sched || onward.sched.from !== feed.to) continue;
          const slot = scheduledLeg(onward.sched, localDay(leg.arr, onward.sched.fromTz));
          if (
            slot &&
            slot.dep >= ready &&
            nowMs >= slot.dep - CONNECTION_EARLY_MS &&
            nowMs < slot.arr + CONNECTION_LATE_MS
          ) {
            selected.set(callsign, slot);
          }
        }
      }
    }
  }
  return selected;
}

let setupKey = "";
let setup: Setup | null = null;

async function openSky(s: Setup) {
  const json = await openSkyJson<{ states?: unknown[][] }>(
    `/api/states/all${s.openSkyQuery}`,
    OPENSKY_TIMEOUT_MS,
  );
  if (!Array.isArray(json.states)) throw new Error("OpenSky: no states");
  for (const st of json.states) {
    const callsign = String(st[1] ?? "").trim();
    const want = s.named.get(callsign);
    if (!want || want.connectionOnly) continue;
    // [0] the aircraft's address, [3] time of position (s), [4] time last
    // heard at all (s), [5] lon, [6] lat, [7] barometric altitude (m),
    // [8] on ground, [9] speed over the ground (m/s).
    const [hex, at, heard, lon, lat, alt, grounded, speed] = [
      st[0],
      st[3],
      st[4],
      st[5],
      st[6],
      st[7],
      st[8],
      st[9],
    ];
    if (typeof at !== "number" || typeof lon !== "number" || typeof lat !== "number") {
      continue;
    }
    // Heard, but not placed, for half an hour: the position on file is from
    // before — over Beijing an aircraft is often heard without a position,
    // and what is left could be its previous leg's last fix.
    if (typeof heard === "number" && heard - at > 30 * 60) continue;
    hear(
      callsign,
      at * 1000,
      lat,
      lon,
      typeof speed === "number" ? speed : 0,
      typeof alt === "number" ? alt : null,
      grounded === true,
      typeof hex === "string" ? hex.toLowerCase() : null,
      want,
    );
  }
}

/**
 * The path the aircraft has flown since take-off, into its trail. OpenSky
 * strings an aircraft's legs together, so the track is cut back to this one:
 * from the last time it was on the ground, or failing that from the last
 * silence of hours — it does not fly on from one day's flight into the next.
 */
async function fetchTrack(callsign: string) {
  const r = reports.get(callsign);
  if (!r?.hex) return;
  r.trackAt = Date.now();
  r.trackStale = false;
  const json = await openSkyJson<{ path?: unknown[][] }>(
    `/api/tracks/all?icao24=${r.hex}&time=0`,
    TIMEOUT_MS,
  );
  // [0] time (s), [1] lat, [2] lon, [5] on ground.
  const path = (json.path ?? []).filter(
    (p) =>
      typeof p[0] === "number" && typeof p[1] === "number" && typeof p[2] === "number",
  );
  // A new leg starts after a landing, or after hours spent in one place —
  // parked at the gate with no "on the ground" in the record. Hours of
  // silence while covering thousands of kilometres are this same flight
  // crossing a sky nobody listens to, and are kept.
  let from = 0;
  for (let i = 0; i < path.length; i++) {
    const landed = path[i][5] === true;
    const parked =
      i > 0 &&
      (path[i][0] as number) - (path[i - 1][0] as number) > 2 * 3600 &&
      angle(
        toVec(path[i][1] as number, path[i][2] as number),
        toVec(path[i - 1][1] as number, path[i - 1][2] as number),
      ) < 50_000 / EARTH_R_M;
    if (landed || parked) from = i;
  }
  const fixes = path.slice(from).map<Fix>((p) => ({
    t: (p[0] as number) * 1000,
    v: toVec(p[1] as number, p[2] as number),
  }));
  // The flight may have been dropped or replaced while the request was out.
  const now = reports.get(callsign);
  if (now && now.hex === r.hex) now.trail = tidy([...fixes, ...now.trail]);
}

async function watchArea(s: Setup, p: Setup["pairs"][number]) {
  const lat = p.lat.toFixed(3);
  const lon = p.lon.toFixed(3);
  const heard = await liveJson(
    `/api/v2/lat/${lat}/lon/${lon}/dist/${p.nm}`,
    `/v2/point/${lat}/${lon}/${p.nm}`,
  );
  for (const a of heard) {
    const callsign = (a.flight ?? "").trim();
    if (!callsign || a.alt_baro === "ground") continue;
    if (!routes.has(callsign)) {
      // An airliner's callsign: three letters, then its number.
      if (/^[A-Z]{3}\d/.test(callsign) && !routeQueue.includes(callsign)) {
        routeQueue.push(callsign);
      }
      continue;
    }
    const r = routes.get(callsign);
    if (!r) continue;
    const onPair = (r.from === p.a && r.to === p.b) || (r.from === p.b && r.to === p.a);
    if (!onPair) continue;
    const from = s.airports[r.from];
    const to = s.airports[r.to];
    hearLive(a, {
      dest: toVec(to.lat, to.lon),
      label: `${flightNumber(callsign, r.flight)} ${from.name}`,
      to: r.to,
      via: [],
      origin: toVec(from.lat, from.lon),
      sched: null,
    });
  }
}

async function poll(s: Setup, callsign: string) {
  const want = s.named.get(callsign);
  const r = reports.get(callsign);
  if (r) r.polledAt = Date.now();
  lookedForAt.set(callsign, Date.now());
  if (!want) return;
  const cs = encodeURIComponent(callsign);
  const heard = await liveJson(`/api/v2/callsign/${cs}`, `/v2/callsign/${cs}`);
  for (const a of heard) hearLive(a, want);
}

/** Start the most pressing job, if it is time for one. */
function pump(s: Setup, connections: Map<string, ScheduleSlot>) {
  const now = Date.now();
  if (busy || now < nextAt) return;
  const wanted = (callsign: string) => {
    const going = s.named.get(callsign);
    return going && !going.connectionOnly &&
      (!s.onward.has(callsign) || connections.has(callsign));
  };
  let job: (() => Promise<void>) | null = null;
  let source = "";
  const openSkyUp = now >= (blockedUntil.opensky ?? 0);
  if (s.named.size && now - openskyAt > OPENSKY_MS && openSkyUp) {
    openskyAt = now;
    source = "opensky";
    job = () => openSky(s);
  }
  if (!job) {
    const due = s.pairs.find((p) => now - (areaAt.get(p.key) ?? 0) > AREA_MS);
    if (due) {
      areaAt.set(due.key, now);
      job = () => watchArea(s, due);
    }
  }
  if (!job && routeQueue.length && now >= (blockedUntil.adsbdb ?? 0)) {
    const callsign = routeQueue.shift()!;
    source = "adsbdb";
    job = () => lookUpRoute(callsign);
  }
  // A named flight whose track has not been fetched, or has gone stale.
  if (!job && openSkyUp && (trackCredits == null || trackCredits > TRACK_MIN_CREDITS)) {
    for (const [callsign, r] of reports) {
      if (!r.hex || !wanted(callsign)) continue;
      const due =
        r.trackAt === 0 || (r.trackStale && now - r.trackAt > TRACK_AGAIN_MS);
      if (!due) continue;
      source = "opensky";
      job = () => fetchTrack(callsign);
      break;
    }
  }
  if (!job) {
    // The named flight in the air that has waited longest for a fresh look.
    let oldest: [string, Report] | null = null;
    for (const entry of reports) {
      if (!wanted(entry[0])) continue;
      if (!oldest || entry[1].polledAt < oldest[1].polledAt) oldest = entry;
    }
    if (oldest && now - oldest[1].polledAt > POLL_MS) {
      const callsign = oldest[0];
      job = () => poll(s, callsign);
    }
  }
  if (!job) {
    // A listed flight not in the air yet, the one looked for longest ago:
    // the way a take-off is noticed within minutes rather than at the next
    // cast of the wide net.
    let longest: string | null = null;
    let longestAt = Infinity;
    for (const callsign of s.named.keys()) {
      if (reports.has(callsign) || !wanted(callsign)) continue;
      const at = lookedForAt.get(callsign) ?? 0;
      if (now - at > DISCOVER_MS && at < longestAt) {
        longest = callsign;
        longestAt = at;
      }
    }
    if (longest) {
      const callsign = longest;
      job = () => poll(s, callsign);
    }
  }
  if (!job) return;
  busy = true;
  // The whole-world list, as opposed to a track (both are "opensky").
  const listing = source === "opensky" && openskyAt === now;
  job()
    .then(() => {
      if (listing) listFailedLast = false;
    })
    .catch((err) => {
      const status = (err as { status?: number }).status;
      if (source === "opensky" && status === 429) {
        // The day's allowance is spent: wait as long as OpenSky says.
        blockedUntil.opensky =
          Date.now() +
          (openSkyRetryAfterS != null
            ? openSkyRetryAfterS * 1000
            : OPENSKY_BACKOFF_MS);
      } else if (listing) {
        // A stall or a hiccup, not a "slow down": ask once more in a couple
        // of minutes rather than leave the sky empty until the next turn.
        if (!listFailedLast) {
          openskyAt = Date.now() - OPENSKY_MS + OPENSKY_RETRY_MS;
        }
        listFailedLast = true;
      } else if (source) {
        blockedUntil[source] =
          Date.now() + (source === "opensky" ? OPENSKY_BACKOFF_MS : BACKOFF_MS);
      }
      console.warn("[flights]", err);
    })
    .finally(() => {
      busy = false;
      nextAt = Date.now() + GAP_MS;
    });
}

/**
 * The flights asked for in `cfg` that are in the air at `nowMs`, each carried
 * forward to this instant. Calling this is what keeps the reports coming, so
 * it only costs anything while the globe is drawing.
 */
export function flightsNow(nowMs: number, cfg: EarthFlights): TrackedFlight[] {
  const key = JSON.stringify(cfg);
  if (key !== setupKey || !setup) {
    setupKey = key;
    setup = setUp(cfg);
    slotCache.clear(); // a changed timetable is taken at once
    connectionCache = null;
  }
  if (!connectionCache || Math.abs(nowMs - connectionCache.at) > SLOT_CHECK_MS) {
    connectionCache = { at: nowMs, slots: selectConnections(nowMs, setup) };
  }
  const connections = connectionCache.slots;
  const flying: TrackedFlight[] = [];
  const liveByHub = new Map<string, TrackedFlight>();
  for (const [callsign, r] of reports) {
    const onward = setup.onward.has(callsign);
    if (onward) {
      const selected = connections.get(callsign);
      if (!selected || r.at < selected.dep - CONNECTION_EARLY_MS) {
        reports.delete(callsign);
        continue;
      }
    }
    const silent = Math.max(0, nowMs - r.at);
    const now =
      silent > MAX_SILENT_MS
        ? null
        : advance(wayAhead(r.pos, r), (r.speed * silent) / 1000 / EARTH_R_M);
    if (!now) {
      reports.delete(callsign); // landed, by our reckoning
      // Carried all the way in: down at the far end, so the timetable does
      // not put it back in the air. (Silent for hours instead, it is simply
      // lost, and the timetable may have it.)
      if (silent <= MAX_SILENT_MS) {
        downAt.set(callsign, { t: nowMs, atDest: true, lastAirAt: r.at });
      }
      continue;
    }
    const estimated = silent > FRESH_MS;
    if (onward && estimated) continue;
    const leftM =
      pathLength(now.rest) *
      EARTH_R_M *
      (r.via.length > 0 ? CORRIDOR_FACTOR : ROUTE_FACTOR);
    const leftS =
      Math.min(leftM, NEAR_M) / r.speed +
      Math.max(0, leftM - NEAR_M) / TYPICAL_SPEED;
    // The trail as heard, split wherever nobody heard it, then the stretch
    // reckoned since the last report — unheard by its nature, once it is
    // more than a minute or two old.
    const flown: TrackedFlight["flown"] = [];
    // Picked up half-way, with no track back to take-off (OpenSky's not had
    // yet, or not to be had): the stretch from the airport to the first fix
    // is unheard, and laid along its corridor like any other.
    const first = r.trail[0]?.v ?? r.pos;
    if (r.origin && angle(r.origin, first) > ORIGIN_NEAR) {
      flown.push({ path: fromOrigin(r.origin, first, r), heard: false });
    }
    let run: Vec3[] = [];
    r.trail.forEach((f, i) => {
      const prev = r.trail[i - 1];
      const gap =
        !!prev &&
        (angle(prev.v, f.v) > GAP_APART || f.t - prev.t > GAP_MS_APART);
      if (gap) {
        if (run.length > 1) flown.push({ path: run, heard: true });
        flown.push({ path: unheardLeg(prev.v, f.v, r), heard: false });
        run = [f.v];
      } else {
        run.push(f.v);
      }
    });
    if (angle(r.pos, now.pos) > FIX_APART) {
      if (estimated) {
        if (run.length > 1) flown.push({ path: run, heard: true });
        flown.push({ path: now.done, heard: false });
        run = [];
      } else {
        run.push(now.pos);
      }
    }
    if (run.length > 1) flown.push({ path: run, heard: true });
    const flight: TrackedFlight = {
      callsign,
      label: r.label,
      pos: now.pos,
      dir: now.dir,
      dest: r.dest,
      to: r.to,
      etaMs: nowMs + leftS * 1000 + APPROACH_MS,
      estimated,
      flown,
      ahead: now.rest,
    };
    const hub = onward ? r.sched?.from : undefined;
    if (hub) {
      // When two are airborne from the same hub, keep the one arriving first.
      const current = liveByHub.get(hub);
      if (!current || flight.etaMs < current.etaMs) liveByHub.set(hub, flight);
    } else {
      flying.push(flight);
    }
  }
  flying.push(...liveByHub.values());
  // A listed flight nobody can hear, but in the air by its timetable: laid
  // along its way — out of the airport, along its corridor — at the share
  // of the flight the clock says is behind it. Drawn as an estimate, and
  // replaced by the real thing the moment it is heard.
  for (const [callsign, g] of setup.named) {
    if (
      setup.onward.has(callsign) ||
      reports.has(callsign) ||
      !g.sched ||
      !g.origin ||
      g.connectionOnly
    ) continue;
    let cached = slotCache.get(callsign);
    if (!cached || Math.abs(nowMs - cached.at) > SLOT_CHECK_MS) {
      cached = { at: nowMs, slot: airborneBySchedule(nowMs, g.sched) };
      slotCache.set(callsign, cached);
    }
    const slot = cached.slot;
    if (!slot || nowMs < slot.off || nowMs >= slot.on) continue;
    // Landed already, or seen waiting at the gate a moment ago.
    const down = downAt.get(callsign);
    if (
      down &&
      (down.atDest ? down.t > slot.off : nowMs - down.t < GROUND_HOLD_MS)
    ) {
      continue;
    }
    const route = [g.origin, ...g.via, g.dest];
    const share = (nowMs - slot.off) / (slot.on - slot.off);
    const at = advance(route, pathLength(route) * share);
    if (!at) continue;
    flying.push({
      callsign,
      label: g.label,
      pos: at.pos,
      dir: at.dir,
      dest: g.dest,
      to: g.to,
      etaMs: slot.on + TAXI_IN_MS,
      estimated: true,
      flown: [{ path: at.done, heard: false }],
      ahead: at.rest,
    });
  }
  pump(setup, connections);
  return flying;
}

/** Points along the great circle from `from` to `to`, ends included: one
 *  every three degrees or so, which is as smooth as the globe can show. */
export function arc(from: Vec3, to: Vec3): Vec3[] {
  const total = angle(from, to);
  if (total < 1e-6) return [from, to];
  const steps = Math.max(1, Math.ceil(total / 0.05));
  return Array.from(
    { length: steps + 1 },
    (_, i) => step(from, to, (total * i) / steps).pos,
  );
}

