// FIFA World Cup 2026 data from ESPN's public (unofficial) site API. It
// reports match status (pre / in / post), a live clock and a UTC kickoff.
// Routed through the Vite proxy (/api-espn -> https://site.api.espn.com).
//
//   scoreboard: /apis/site/v2/sports/soccer/fifa.world/scoreboard?dates=YYYYMM
//   standings:  /apis/v2/sports/soccer/fifa.world/standings
//
// `dates` takes ONE day (YYYYMMDD) or ONE month (YYYYMM); a YYYYMMDD-YYYYMMDD
// range is a 400. A span is therefore fetched a month at a time and merged —
// see scoreboardEvents(). Events carry no group letter; it is derived from the
// standings (team id -> group). Emits the normalized WCMatch /
// WorldCupMatches / LeagueTable shapes the modules render.

import type { LeagueTable, StandingRow } from "./leaguetable";
import type {
  GoalEvent,
  MatchState,
  WCMatch,
  WorldCupMatches,
  BracketMatch,
  BracketSide,
  WorldCupBracket,
  Scorer,
  StarPlayer,
} from "./worldcup";

const API_BASE = "/api-espn";
const SCOREBOARD = "/apis/site/v2/sports/soccer/fifa.world/scoreboard";
const STANDINGS = "/apis/v2/sports/soccer/fifa.world/standings";

// Path builders for any ESPN soccer league slug (e.g. "nor.1" = Eliteserien,
// "eng.1" = Premier League). The World Cup uses the "fifa.world" slug above.
const scoreboardPath = (slug: string) =>
  `/apis/site/v2/sports/soccer/${slug}/scoreboard`;
const standingsPath = (slug: string) =>
  `/apis/v2/sports/soccer/${slug}/standings`;

/** YYYYMMDD in UTC (the format ESPN's scoreboard `dates` window expects). */
function ymd(d: Date): string {
  return (
    d.getUTCFullYear().toString() +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0")
  );
}

/** The YYYYMM stamps a window touches, oldest first. */
function monthsIn(from: Date, to: Date): string[] {
  const out: string[] = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  const last = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1);
  while (d.getTime() <= last) {
    out.push(
      `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
    );
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

/**
 * Scoreboard events across a window, one request per calendar month it spans,
 * merged by id and trimmed back to the window (whole months overshoot both
 * ends). A month that fails is dropped rather than losing the rest; it only
 * throws when every month failed, so the caller still sees a total outage.
 */
async function scoreboardEvents(
  path: string,
  from: Date,
  to: Date,
): Promise<EspnEvent[]> {
  const settled = await Promise.allSettled(
    monthsIn(from, to).map((m) =>
      getJSON<EspnScoreboard>(`${path}?dates=${m}`),
    ),
  );
  const ok = settled.filter(
    (r): r is PromiseFulfilledResult<EspnScoreboard> =>
      r.status === "fulfilled",
  );
  if (ok.length === 0) throw new Error(`ESPN scoreboard unavailable (${path})`);

  const lo = from.getTime();
  const hi = to.getTime();
  const byId = new Map<string, EspnEvent>();
  for (const r of ok) {
    for (const e of r.value.events ?? []) {
      if (!e.id) continue;
      const t = e.date ? new Date(e.date).getTime() : NaN;
      if (!Number.isNaN(t) && (t < lo || t > hi)) continue;
      byId.set(e.id, e);
    }
  }
  return [...byId.values()];
}

// The tournament's span. Fetched a month at a time, which also keeps each
// response under the scoreboard's 100-event cap (the tournament has 104).
const WC_FROM = new Date("2026-06-11T00:00:00Z");
const WC_TO = new Date("2026-07-20T00:00:00Z");

// ESPN season slug -> the stage codes the UI's stageLabel() understands.
const SLUG_TO_STAGE: Record<string, string> = {
  "group-stage": "group",
  "round-of-32": "r32",
  "round-of-16": "r16",
  quarterfinals: "qf",
  semifinals: "sf",
  "3rd-place-match": "third",
  final: "final",
};

const CACHE_TTL = 15_000;
const cache = new Map<string, { time: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

/** GET JSON from a full (proxy-relative) URL, served from a short-lived cache;
 *  concurrent calls for the same URL share one request, and the last good
 *  response is reused on a failed refresh. */
async function cachedJSON<T>(url: string): Promise<T> {
  const cached = cache.get(url);
  if (cached && Date.now() - cached.time < CACHE_TTL) return cached.data as T;

  const pending = inflight.get(url);
  if (pending) return pending as Promise<T>;

  const request = fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`ESPN HTTP ${res.status} (${url})`);
      const data = (await res.json()) as unknown;
      cache.set(url, { time: Date.now(), data });
      return data;
    })
    .catch((err) => {
      if (cached) return cached.data; // serve stale rather than fail outright
      throw err;
    })
    .finally(() => {
      inflight.delete(url);
    });

  inflight.set(url, request);
  return request as Promise<T>;
}

/** GET JSON from the ESPN site API via the /api-espn proxy. The browser can't
 *  fetch this host directly — ESPN's WAF drops browser-issued requests. */
async function getJSON<T>(path: string): Promise<T> {
  return cachedJSON<T>(`${API_BASE}${path}`);
}

// ---- Response shapes (only the fields we use) ----

interface EspnLogo {
  href?: string;
}
interface EspnTeam {
  id?: string;
  displayName?: string;
  abbreviation?: string;
  logo?: string;
  logos?: EspnLogo[];
}
interface EspnCompetitor {
  homeAway?: string;
  score?: string;
  /** Penalty-shootout goals (present only when a knockout tie went to pens). */
  shootoutScore?: number;
  /** ESPN marks the advancing side true once a knockout tie is decided. */
  winner?: boolean;
  team?: EspnTeam;
  /** The side's leaders in the competition, by stat — "goals" first. */
  leaders?: {
    name?: string;
    leaders?: {
      value?: number;
      displayValue?: string;
      athlete?: { displayName?: string; shortName?: string };
    }[];
  }[];
}

/** A side's top scorer in the competition, from a scoreboard competitor's
 *  `leaders`. Null when the feed names none (a side yet to score). */
function starOf(c: EspnCompetitor | undefined): StarPlayer | null {
  const cat = c?.leaders?.find(
    (l) => l.name === "goals" || l.name === "goalsLeaders",
  );
  const top = cat?.leaders?.[0];
  const name = top?.athlete?.displayName?.trim();
  if (!name) return null;
  return {
    name,
    short: top?.athlete?.shortName?.trim() || name,
    goals: Math.round(top?.value ?? (Number(top?.displayValue) || 0)),
  };
}
interface EspnStatusType {
  state?: string;
  /** True once the result stands. A postponed, delayed or abandoned match
   *  is "post" too, but not completed. */
  completed?: boolean;
  shortDetail?: string;
}
interface EspnStatus {
  displayClock?: string;
  type?: EspnStatusType;
}
/** One in-match event from a scoreboard competition's `details` (goals, cards). */
interface EspnDetail {
  /** Set on every goal, whatever the type text ("Goal", "Goal - Header"...). */
  scoringPlay?: boolean;
  /** Set on every dismissal; a surer test than the varying type text. */
  redCard?: boolean;
  yellowCard?: boolean;
  penaltyKick?: boolean;
  ownGoal?: boolean;
  /** A penalty-shootout kick: not a goal in the match score. */
  shootout?: boolean;
  clock?: { value?: number; displayValue?: string };
  /** The scorer (or the player booked). */
  athletesInvolved?: { displayName?: string; shortName?: string }[];
  /** The side credited — for an own goal, the side that benefits. */
  team?: { id?: string };
}
interface EspnCompetition {
  competitors?: EspnCompetitor[];
  status?: EspnStatus;
  /** Goals and cards, present on scoreboard responses (absent from team schedules). */
  details?: EspnDetail[];
}
interface EspnEvent {
  id?: string;
  date?: string;
  season?: { slug?: string };
  status?: EspnStatus;
  competitions?: EspnCompetition[];
}
interface EspnScoreboard {
  events?: EspnEvent[];
}

interface EspnStat {
  name?: string;
  value?: number;
}
interface EspnEntry {
  team?: EspnTeam;
  stats?: EspnStat[];
}
interface EspnGroup {
  name?: string;
  standings?: { entries?: EspnEntry[] };
}
interface EspnStandings {
  children?: EspnGroup[];
}

// ---- Helpers ----

function teamLogo(team?: EspnTeam): string | null {
  return team?.logo ?? team?.logos?.[0]?.href ?? null;
}

/** Short code for a team: ESPN's abbreviation, else the name's first 3 letters. */
function teamAbbr(team?: EspnTeam): string {
  if (team?.abbreviation) return team.abbreviation.toUpperCase();
  return (team?.displayName ?? "").slice(0, 3).toUpperCase();
}

function scoreNum(value?: string): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * ESPN's pre / in / post as the mirror's states. A match is a result only
 * once ESPN calls it completed: a postponed or delayed one can be "post"
 * without having been played, and is kept upcoming — at whatever kickoff
 * ESPN now gives it — so it never shows a final score it doesn't have, and
 * the bar picks it up when it really starts.
 */
function espnState(type?: EspnStatusType): MatchState {
  if (type?.state === "in") return "live";
  if (type?.state === "post") {
    return type.completed === false ? "upcoming" : "finished";
  }
  return "upcoming";
}

/** What happened in a match, from a competition's `details`, attributed by
 *  team id: cards per side, and the goals in order. A card event carrying
 *  both flags counts as both (a second booking). */
function parseDetails(
  comp: EspnCompetition | undefined,
  homeId: string,
  awayId: string,
): {
  homeReds: number;
  awayReds: number;
  homeYellows: number;
  awayYellows: number;
  goals: GoalEvent[];
  /** Goals each side is credited with in the list (own goals to the side
   *  that gained, shootout kicks left out) — see liveScore(). */
  homeGoals: number;
  awayGoals: number;
} {
  const out = {
    homeReds: 0,
    awayReds: 0,
    homeYellows: 0,
    awayYellows: 0,
    goals: [] as GoalEvent[],
    homeGoals: 0,
    awayGoals: 0,
  };
  for (const d of comp?.details ?? []) {
    const id = d.team?.id ? String(d.team.id) : "";
    const side = id && id === homeId ? "home" : id && id === awayId ? "away" : null;
    if (!side) continue;
    if (d.redCard === true) out[`${side}Reds`] += 1;
    if (d.yellowCard === true) out[`${side}Yellows`] += 1;
    if (d.scoringPlay === true) {
      if (d.shootout !== true) out[`${side}Goals`] += 1;
      out.goals.push({
        side,
        scorer: d.athletesInvolved?.[0]?.displayName ?? "",
        clock: d.clock?.displayValue ?? "",
        at: d.clock?.value ?? 0,
        penalty: d.penaltyKick === true,
        ownGoal: d.ownGoal === true,
      });
    }
  }
  out.goals.sort((a, b) => a.at - b.at);
  return out;
}

/**
 * The score to show for one side while a match is under way: the feed's, or
 * the goals in its list of events if that is already ahead. ESPN puts a goal
 * into the events a poll before it moves the score, so the bar named the
 * scorer with the old score beside him for half a minute (Noah Jean Holm,
 * KFUM–Brann 3–4, 22 Nov 2026). Taking the higher of the two moves the score
 * in the same poll as the name. Only upward, and only live: a finished
 * match keeps the feed's final score as it is.
 */
function liveScore(
  score: number | null,
  counted: number,
  state: MatchState,
): number | null {
  if (state !== "live") return score;
  return counted > (score ?? -1) ? counted : score;
}

function statVal(entry: EspnEntry, name: string): number | null {
  const s = entry.stats?.find((x) => x.name === name);
  return typeof s?.value === "number" ? s.value : null;
}

/** From the standings, map team id -> group letter ("A".."L") and collect the
 *  set of real (qualified) team ids — used to drop not-yet-decided knockout
 *  fixtures, whose competitors are placeholders like "Group A 2nd Place". */
function buildGroupIndex(standings: EspnStandings): {
  groupByTeamId: Map<string, string>;
  realTeamIds: Set<string>;
} {
  const groupByTeamId = new Map<string, string>();
  const realTeamIds = new Set<string>();
  for (const g of standings.children ?? []) {
    const letter = (g.name ?? "").replace(/^Group\s+/i, "");
    for (const e of g.standings?.entries ?? []) {
      const id = e.team?.id ? String(e.team.id) : "";
      if (!id) continue;
      groupByTeamId.set(id, letter);
      realTeamIds.add(id);
    }
  }
  return { groupByTeamId, realTeamIds };
}

function toMatch(
  e: EspnEvent,
  groupByTeamId: Map<string, string>,
  realTeamIds: Set<string>,
  // Domestic-league mode: no groups or knockouts (stage "league", group null).
  leagueMode = false,
): WCMatch | null {
  const comp = e.competitions?.[0];
  const comps = comp?.competitors ?? [];
  const home = comps.find((c) => c.homeAway === "home") ?? comps[0];
  const away = comps.find((c) => c.homeAway === "away") ?? comps[1];
  const homeId = home?.team?.id ? String(home.team.id) : "";
  const awayId = away?.team?.id ? String(away.team.id) : "";
  // Skip undecided knockout fixtures (placeholder competitors).
  if (!realTeamIds.has(homeId) || !realTeamIds.has(awayId)) return null;

  const stage = leagueMode
    ? "league"
    : (e.season?.slug && SLUG_TO_STAGE[e.season.slug]) || "group";
  const state = espnState(e.status?.type);
  const cards = parseDetails(comp, homeId, awayId);
  return {
    id: e.id ?? "",
    group:
      !leagueMode && stage === "group"
        ? (groupByTeamId.get(homeId) ?? null)
        : null,
    stage,
    homeTeam: home?.team?.displayName ?? "",
    awayTeam: away?.team?.displayName ?? "",
    homeAbbr: teamAbbr(home?.team),
    awayAbbr: teamAbbr(away?.team),
    homeFlag: teamLogo(home?.team),
    awayFlag: teamLogo(away?.team),
    homeScore: liveScore(scoreNum(home?.score), cards.homeGoals, state),
    awayScore: liveScore(scoreNum(away?.score), cards.awayGoals, state),
    homeShootout: home?.shootoutScore ?? null,
    awayShootout: away?.shootoutScore ?? null,
    homeReds: cards.homeReds,
    awayReds: cards.awayReds,
    homeYellows: cards.homeYellows,
    awayYellows: cards.awayYellows,
    goals: cards.goals,
    state,
    kickoff: e.date ?? null,
    elapsed: null,
    // ESPN's ready-to-show clock, e.g. "62'", "HT", "45'+1'", "FT".
    clock:
      state === "live"
        ? (e.status?.type?.shortDetail ?? e.status?.displayClock ?? null)
        : null,
    homeStar: starOf(home),
    awayStar: starOf(away),
  };
}

const byKickoffAsc = (a: WCMatch, b: WCMatch) =>
  (a.kickoff ?? "").localeCompare(b.kickoff ?? "");

/** Every World Cup match, split into live, upcoming and finished. */
export async function fetchEspnMatches(): Promise<WorldCupMatches> {
  const [standings, events] = await Promise.all([
    getJSON<EspnStandings>(STANDINGS),
    scoreboardEvents(SCOREBOARD, WC_FROM, WC_TO),
  ]);
  const { groupByTeamId, realTeamIds } = buildGroupIndex(standings);

  const all: WCMatch[] = [];
  for (const e of events) {
    const m = toMatch(e, groupByTeamId, realTeamIds);
    if (m) all.push(m);
  }

  return {
    live: all.filter((m) => m.state === "live").sort(byKickoffAsc),
    upcoming: all.filter((m) => m.state === "upcoming").sort(byKickoffAsc),
    finished: all
      .filter((m) => m.state === "finished")
      .sort((a, b) => -byKickoffAsc(a, b)),
  };
}

/** Normalized standings from any ESPN soccer standings response. One child
 *  yields ungrouped rows; several children keep their group names. */
async function fetchEspnStandingsFor(
  slug: string,
  fallbackName: string,
): Promise<LeagueTable> {
  const standings = await getJSON<EspnStandings>(standingsPath(slug));
  const children = standings.children ?? [];
  const grouped = children.length > 1;
  const rows: StandingRow[] = [];
  for (const g of children) {
    const groupName = g.name ?? "";
    const entries = [...(g.standings?.entries ?? [])].sort(
      (a, b) => (statVal(a, "rank") ?? 99) - (statVal(b, "rank") ?? 99),
    );
    entries.forEach((e, i) => {
      rows.push({
        rank: statVal(e, "rank") ?? i + 1,
        team: e.team?.displayName ?? "",
        badge: teamLogo(e.team),
        group: grouped ? groupName : null,
        played: statVal(e, "gamesPlayed") ?? 0,
        win: statVal(e, "wins") ?? 0,
        draw: statVal(e, "ties") ?? 0,
        loss: statVal(e, "losses") ?? 0,
        goalsFor: statVal(e, "pointsFor") ?? 0,
        goalsAgainst: statVal(e, "pointsAgainst") ?? 0,
        goalDifference: statVal(e, "pointDifferential") ?? 0,
        points: statVal(e, "points") ?? 0,
        form: null,
        description: null,
      });
    });
  }
  // Single-table leagues carry the league name on the child (e.g. "2026
  // Norwegian Eliteserien"); the World Cup has many groups, so use the fallback.
  const league = !grouped && children[0]?.name ? children[0].name! : fallbackName;
  return { league, season: String(new Date().getFullYear()), rows };
}

/** The World Cup group tables. */
export function fetchEspnTable(): Promise<LeagueTable> {
  return fetchEspnStandingsFor("fifa.world", "FIFA World Cup 2026");
}

/** Standings for any ESPN soccer league slug (e.g. "nor.1" = Eliteserien). */
export function fetchEspnLeagueTable(slug: string): Promise<LeagueTable> {
  return fetchEspnStandingsFor(slug, slug);
}

/**
 * Results, live and upcoming fixtures for a domestic league slug (e.g.
 * "nor.1") over a rolling date window around now. `realTeamIds` from the
 * standings filters out non-league fixtures.
 */
export async function fetchEspnLeagueMatches(
  slug: string,
  daysBack = 21,
  daysAhead = 35,
): Promise<WorldCupMatches> {
  const now = new Date();
  const from = new Date(now.getTime() - daysBack * 86_400_000);
  const to = new Date(now.getTime() + daysAhead * 86_400_000);
  const [standings, events] = await Promise.all([
    getJSON<EspnStandings>(standingsPath(slug)),
    scoreboardEvents(scoreboardPath(slug), from, to),
  ]);
  const { realTeamIds } = buildGroupIndex(standings);

  const all: WCMatch[] = [];
  for (const e of events) {
    const m = toMatch(e, new Map(), realTeamIds, true /* leagueMode */);
    if (m) all.push(m);
  }
  return {
    live: all.filter((m) => m.state === "live").sort(byKickoffAsc),
    upcoming: all.filter((m) => m.state === "upcoming").sort(byKickoffAsc),
    finished: all
      .filter((m) => m.state === "finished")
      .sort((a, b) => -byKickoffAsc(a, b)),
  };
}

// ---- One club's fixtures in one competition ----
// The day's scoreboard is the wrong endpoint for one club: a European match
// day is ~500 KB and, capped at 100 events, may not contain it. The per-team
// schedule returns only that club's matches in one league (~15 KB). It takes
// TWO calls: the bare URL lists played matches, `?fixture=true` the scheduled.

const teamSchedulePath = (slug: string, teamId: string) =>
  `/apis/site/v2/sports/soccer/${slug}/teams/${teamId}/schedule`;

// The schedule endpoint's event shape differs from the scoreboard's: the score is
// an object (not a string), the status hangs off the competition, and the round
// comes from `seasonType.name` ("Second Round", "League Phase", …).
interface EspnScheduleScore {
  value?: number;
  displayValue?: string;
}
interface EspnScheduleCompetitor {
  homeAway?: string;
  winner?: boolean;
  score?: EspnScheduleScore;
  team?: EspnTeam;
}
interface EspnScheduleNote {
  type?: string;
  headline?: string;
}
interface EspnScheduleCompetition {
  competitors?: EspnScheduleCompetitor[];
  /** Two-legged ties carry e.g. "2nd Leg - SK Brann win 5-3 on aggregate". */
  notes?: EspnScheduleNote[];
  status?: EspnStatus;
}
interface EspnScheduleEvent {
  id?: string;
  date?: string;
  seasonType?: { name?: string };
  competitions?: EspnScheduleCompetition[];
}
interface EspnTeamSchedule {
  events?: EspnScheduleEvent[];
}

function scheduleScore(c?: EspnScheduleCompetitor): number | null {
  if (typeof c?.score?.value === "number") return c.score.value;
  return scoreNum(c?.score?.displayValue);
}

function scheduleToMatch(e: EspnScheduleEvent): WCMatch | null {
  const comp = e.competitions?.[0];
  const comps = comp?.competitors ?? [];
  const home = comps.find((c) => c.homeAway === "home") ?? comps[0];
  const away = comps.find((c) => c.homeAway === "away") ?? comps[1];
  if (!home || !away) return null;
  const state = espnState(comp?.status?.type);
  return {
    id: e.id ?? "",
    group: null,
    // The round as ESPN names it, lowercased ("second round", "league phase");
    // the UI maps it to a Norwegian label.
    stage: (e.seasonType?.name ?? "").toLowerCase(),
    homeTeam: home.team?.displayName ?? "",
    awayTeam: away.team?.displayName ?? "",
    homeAbbr: teamAbbr(home.team),
    awayAbbr: teamAbbr(away.team),
    homeFlag: teamLogo(home.team),
    awayFlag: teamLogo(away.team),
    homeScore: scheduleScore(home),
    awayScore: scheduleScore(away),
    // The schedule endpoint doesn't report shootout goals; the aggregate/leg
    // headline in `note` covers how a tie was settled.
    homeShootout: null,
    awayShootout: null,
    // Nor `details`, so cards and scorers are unknown here; a live match is
    // topped up from that date's scoreboard — see fromScoreboard().
    homeReds: 0,
    awayReds: 0,
    homeYellows: 0,
    awayYellows: 0,
    goals: [],
    state,
    kickoff: e.date ?? null,
    elapsed: null,
    clock:
      state === "live"
        ? (comp?.status?.type?.shortDetail ?? comp?.status?.displayClock ?? null)
        : null,
    note: comp?.notes?.find((n) => n.type === "event")?.headline ?? null,
  };
}

// How long past its kickoff time a schedule match still listed as upcoming
// is checked against the scoreboard — a kickoff put back two hours (KFUM–
// Brann, 22 Nov 2026) still falls inside it.
const SETTLE_WINDOW_MS = 3 * 60 * 60 * 1000;

/** A team-schedule match the scoreboard should settle: under way, or past
 *  its kickoff time but still listed upcoming — the schedule lags, and the
 *  kickoff may have been put back. */
function needsScoreboard(m: WCMatch, now: number): boolean {
  if (!m.kickoff) return false;
  if (m.state === "live") return true;
  const k = new Date(m.kickoff).getTime();
  return m.state === "upcoming" && k <= now && now - k < SETTLE_WINDOW_MS;
}

/**
 * Settle the matches around kickoff from that date's scoreboard, the timely
 * feed: its state, kickoff, score and clock replace the team schedule's
 * (which lags, and only guesses at a match in progress), and its `details`
 * add the cards and scorers the schedule lacks. ONE extra request per such
 * match only — a busy European match day is too big to fetch speculatively.
 * Failures are swallowed.
 */
async function fromScoreboard(
  matches: WCMatch[],
  slugById: Map<string, string>,
): Promise<void> {
  const now = Date.now();
  await Promise.all(
    matches
      .filter((m) => needsScoreboard(m, now) && slugById.has(m.id))
      .map(async (m) => {
        try {
          const slug = slugById.get(m.id)!;
          const sb = await getJSON<EspnScoreboard>(
            `${scoreboardPath(slug)}?dates=${ymd(new Date(m.kickoff!))}`,
          );
          const ev = (sb.events ?? []).find((e) => e.id === m.id);
          const comp = ev?.competitions?.[0];
          if (!ev || !comp) return;
          const comps = comp.competitors ?? [];
          const home = comps.find((c) => c.homeAway === "home") ?? comps[0];
          const away = comps.find((c) => c.homeAway === "away") ?? comps[1];
          // Where the match really is: started, still waiting (a kickoff put
          // back stays upcoming, at its new time), or over.
          const state = espnState(ev.status?.type);
          m.state = state;
          if (ev.date) m.kickoff = ev.date;
          m.clock =
            state === "live"
              ? (ev.status?.type?.shortDetail ?? ev.status?.displayClock ?? null)
              : null;
          if (state !== "upcoming") {
            m.homeScore = scoreNum(home?.score) ?? m.homeScore;
            m.awayScore = scoreNum(away?.score) ?? m.awayScore;
          }
          const cards = parseDetails(
            comp,
            home?.team?.id ? String(home.team.id) : "",
            away?.team?.id ? String(away.team.id) : "",
          );
          m.homeReds = cards.homeReds;
          m.awayReds = cards.awayReds;
          m.homeYellows = cards.homeYellows;
          m.awayYellows = cards.awayYellows;
          m.goals = cards.goals;
          m.homeScore = liveScore(m.homeScore, cards.homeGoals, m.state);
          m.awayScore = liveScore(m.awayScore, cards.awayGoals, m.state);
        } catch {
          /* discipline data unavailable — leave the counts at 0 */
        }
      }),
  );
}

/**
 * One club's fixtures across several ESPN league slugs — e.g. the Conference
 * League's qualifying rounds and main competition are separate feeds. A slug
 * the club isn't entered in contributes nothing; only an all-failed throws.
 */
export async function fetchEspnTeamSchedule(
  slugs: string[],
  teamId: string,
  /** Keep only the matches against these sides (ESPN team ids). */
  against?: string[],
): Promise<WorldCupMatches> {
  // Two requests per slug (played, then scheduled). The slug rides along so
  // fromScoreboard can find the right competition's scoreboard around kickoff.
  const requests = slugs.flatMap((slug) => [
    { slug, path: teamSchedulePath(slug, teamId) }, // played
    { slug, path: `${teamSchedulePath(slug, teamId)}?fixture=true` }, // scheduled
  ]);
  const settled = await Promise.allSettled(
    requests.map((r) => getJSON<EspnTeamSchedule>(r.path)),
  );

  // Merge by event id — a match can appear in both the played and fixture lists
  // around kickoff.
  const byId = new Map<string, EspnScheduleEvent>();
  const slugById = new Map<string, string>();
  let okCount = 0;
  settled.forEach((res, i) => {
    if (res.status !== "fulfilled") return;
    okCount += 1;
    for (const e of res.value.events ?? []) {
      if (!e.id) continue;
      if (against?.length) {
        const sides = e.competitions?.[0]?.competitors ?? [];
        if (!sides.some((c) => against.includes(String(c.team?.id ?? "")))) {
          continue;
        }
      }
      byId.set(e.id, e);
      slugById.set(e.id, requests[i].slug);
    }
  });
  if (okCount === 0) throw new Error(`ESPN team schedule failed (${teamId})`);

  const all: WCMatch[] = [];
  for (const [id, e] of byId) {
    const m = scheduleToMatch(e);
    if (!m) continue;
    // ESPN names a UEFA qualifying round and an English cup round alike
    // ("third round"). Only a `_qual` feed's is a qualifier, so a cup's is
    // marked here and gets its own label (EXTRA_ROUND_LABELS in
    // modules/WorldCupMatches.tsx).
    if (
      !slugById.get(id)?.endsWith("_qual") &&
      /^(first|second|third|fourth|fifth|sixth) round$/.test(m.stage)
    ) {
      m.stage = `cup ${m.stage}`;
    }
    all.push(m);
  }
  await fromScoreboard(all, slugById);
  return {
    live: all.filter((m) => m.state === "live").sort(byKickoffAsc),
    upcoming: all.filter((m) => m.state === "upcoming").sort(byKickoffAsc),
    finished: all
      .filter((m) => m.state === "finished")
      .sort((a, b) => -byKickoffAsc(a, b)),
  };
}

// ---- Knockout bracket ----

/** Shorten an ESPN feeder label, e.g. "Round of 32 1 Winner" -> "R32-1". */
function shortenFeeder(label: string): string {
  // Norwegian round names, matching the LiveScoreBar abbreviations.
  return label
    .replace(/Round of 32/i, "16-DEL")
    .replace(/Round of 16/i, "8-DEL")
    .replace(/Quarterfinal/i, "KVARTF")
    .replace(/Semifinal/i, "SEMIF")
    .replace(/\s*Winner\s*/i, "") // "Winner" dropped (advancing winner is implied)
    .replace(/\s*Loser\s*/i, " TAPER") // 3rd-place feeders: "Loser" → "TAPER"
    .replace(/\s+/g, " ")
    .trim();
}

function bracketSide(c: EspnCompetitor | undefined, realTeamIds: Set<string>): BracketSide {
  const id = c?.team?.id ? String(c.team.id) : "";
  const isTeam = realTeamIds.has(id);
  const name = c?.team?.displayName ?? "";
  return {
    name: isTeam ? name : shortenFeeder(name),
    abbr: isTeam ? teamAbbr(c?.team) : "",
    flag: isTeam ? teamLogo(c?.team) : null,
    score: scoreNum(c?.score),
    shootout: c?.shootoutScore ?? null,
    isTeam,
  };
}

// ---- Bracket tree reconstruction ----
// ESPN gives each knockout match either its two teams or two feeder
// placeholders ("Round of 16 5 Winner"), and neither event order nor kickoff
// reflects the draw's TREE. So the tree is rebuilt here, each match sitting
// between its two feeders.

/** One knockout match plus the metadata needed to link it to its feeders. */
interface KnockoutNode {
  /** ESPN event id — ascending id == the draw's canonical 1..N slot per round. */
  id: number;
  match: BracketMatch;
  homeId: string;
  awayId: string;
  /** Feeder slot parsed from a placeholder ("… 5 Winner" → 5); null for a real team. */
  homeFeeder: number | null;
  awayFeeder: number | null;
  espnHomeWinner: boolean;
  espnAwayWinner: boolean;
}

/** The 1-based feeder slot a placeholder points at ("Round of 16 5 Winner" → 5), else null. */
function feederSlot(c: EspnCompetitor | undefined, realTeamIds: Set<string>): number | null {
  const id = c?.team?.id ? String(c.team.id) : "";
  if (realTeamIds.has(id)) return null; // a real, qualified team — not a feeder
  const m = /(\d+)\s*(?:Winner|Loser)/i.exec(c?.team?.displayName ?? "");
  return m ? Number(m[1]) : null;
}

/** The team id that advanced from a node (ESPN flag, else derived from score/pens). */
function advancingId(k: KnockoutNode): string {
  if (k.espnHomeWinner) return k.homeId;
  if (k.espnAwayWinner) return k.awayId;
  const h = k.match.home;
  const a = k.match.away;
  if (k.match.state === "finished" && h.score != null && a.score != null) {
    if (h.score > a.score) return k.homeId;
    if (a.score > h.score) return k.awayId;
    if ((h.shootout ?? 0) > (a.shootout ?? 0)) return k.homeId;
    if ((a.shootout ?? 0) > (h.shootout ?? 0)) return k.awayId;
  }
  return "";
}

/**
 * Order each round as [left half, right half] by an in-order walk of the
 * tree, so the caller's split-in-half yields a two-sided bracket. Null if the
 * data is incomplete or inconsistent.
 */
function orderBracket(byStage: Record<string, KnockoutNode[]>): Record<string, BracketMatch[]> | null {
  const prevOf: Record<string, string> = { r16: "r32", qf: "r16", sf: "qf", final: "sf" };
  const expected: Record<string, number> = { r32: 16, r16: 8, qf: 4, sf: 2, final: 1 };
  const stages = ["r32", "r16", "qf", "sf", "final"];

  // Canonical 1-based slots per round, by ascending event id.
  const slot: Record<string, KnockoutNode[]> = {};
  for (const s of stages) {
    const arr = [...(byStage[s] ?? [])].sort((a, b) => a.id - b.id);
    if (arr.length !== expected[s]) return null;
    slot[s] = arr;
  }
  // advancing team id → slot, per feeder round (to resolve decided matches).
  const advSlot: Record<string, Map<string, number>> = {};
  for (const s of ["r32", "r16", "qf", "sf"]) {
    const map = new Map<string, number>();
    slot[s].forEach((k, i) => {
      const id = advancingId(k);
      if (id) map.set(id, i + 1);
    });
    advSlot[s] = map;
  }

  const feederOf = (stage: string, k: KnockoutNode, side: "home" | "away"): number | null => {
    const teamSide = side === "home" ? k.match.home : k.match.away;
    if (teamSide.isTeam) {
      const tid = side === "home" ? k.homeId : k.awayId;
      return advSlot[prevOf[stage]]?.get(tid) ?? null;
    }
    return side === "home" ? k.homeFeeder : k.awayFeeder;
  };

  const out: Record<string, BracketMatch[]> = { r32: [], r16: [], qf: [], sf: [], final: [] };
  let ok = true;
  const walk = (stage: string, position: number) => {
    if (!ok) return;
    const k = slot[stage]?.[position - 1];
    if (!k) {
      ok = false;
      return;
    }
    const prev = prevOf[stage];
    if (!prev) {
      out[stage].push(k.match); // R32 leaf
      return;
    }
    const fh = feederOf(stage, k, "home");
    const fa = feederOf(stage, k, "away");
    if (fh == null || fa == null) {
      ok = false;
      return;
    }
    walk(prev, Math.min(fh, fa)); // top feeder's subtree
    out[stage].push(k.match); // this match sits between its feeders
    walk(prev, Math.max(fh, fa)); // bottom feeder's subtree
  };
  walk("final", 1);
  if (!ok) return null;
  for (const s of stages) if (out[s].length !== expected[s]) return null;
  return out;
}

/**
 * The full knockout bracket (R32 → Final + 3rd place), keeping undecided ties
 * as feeder placeholders (unlike fetchEspnMatches, which drops them).
 */
export async function fetchEspnBracket(): Promise<WorldCupBracket> {
  const [standings, events] = await Promise.all([
    getJSON<EspnStandings>(STANDINGS),
    scoreboardEvents(SCOREBOARD, WC_FROM, WC_TO),
  ]);
  const { realTeamIds } = buildGroupIndex(standings);

  const nodes: Record<string, KnockoutNode[]> = { r32: [], r16: [], qf: [], sf: [], final: [], third: [] };
  let groupPending = 0;

  for (const e of events) {
    const slug = e.season?.slug;
    const stage = (slug && SLUG_TO_STAGE[slug]) || "group";
    const state = espnState(e.status?.type);
    if (stage === "group") {
      if (state !== "finished") groupPending++;
      continue;
    }
    if (!(stage in nodes)) continue;
    const comps = e.competitions?.[0]?.competitors ?? [];
    const home = comps.find((c) => c.homeAway === "home") ?? comps[0];
    const away = comps.find((c) => c.homeAway === "away") ?? comps[1];
    nodes[stage].push({
      id: Number(e.id) || 0,
      match: {
        stage,
        home: bracketSide(home, realTeamIds),
        away: bracketSide(away, realTeamIds),
        state,
        kickoff: e.date ?? null,
      },
      homeId: home?.team?.id ? String(home.team.id) : "",
      awayId: away?.team?.id ? String(away.team.id) : "",
      homeFeeder: feederSlot(home, realTeamIds),
      awayFeeder: feederSlot(away, realTeamIds),
      espnHomeWinner: Boolean(home?.winner),
      espnAwayWinner: Boolean(away?.winner),
    });
  }

  // Fall back to a kickoff sort if the tree can't be reconstructed.
  const ordered = orderBracket(nodes);
  const byKickoff = (a: BracketMatch, b: BracketMatch) =>
    (a.kickoff ?? "").localeCompare(b.kickoff ?? "");
  const fallback = (stage: string) => nodes[stage].map((k) => k.match).sort(byKickoff);

  return {
    groupComplete: groupPending === 0,
    r32: ordered?.r32 ?? fallback("r32"),
    r16: ordered?.r16 ?? fallback("r16"),
    qf: ordered?.qf ?? fallback("qf"),
    sf: ordered?.sf ?? fallback("sf"),
    final: ordered?.final ?? fallback("final"),
    third: fallback("third"),
  };
}

// ---- Top scorers (golden boot) ----
// Season leaders live on ESPN's core API, which sends
// `access-control-allow-origin: *` — so fetch it DIRECTLY, not through the
// proxy, whose request fingerprint that host WAF-blocks. Each leader
// references its player by $ref: one fetch per player for name, photo, flag.

const CORE_BASE = "https://sports.core.api.espn.com";
const SCORERS_LEADERS =
  "/v2/sports/soccer/leagues/fifa.world/seasons/2026/types/1/leaders";

interface CoreLeader {
  value?: number;
  athlete?: { $ref?: string };
  statistics?: { $ref?: string };
}
interface CoreLeaders {
  categories?: { name?: string; leaders?: CoreLeader[] }[];
}
interface CoreAthlete {
  displayName?: string;
  headshot?: { href?: string };
  flag?: { href?: string };
}
interface CoreStats {
  splits?: { categories?: { name?: string; stats?: { name?: string; value?: number }[] }[] };
}

/** Core $refs come back as http:// — use https:// so an https page can fetch them. */
function refHttps(ref: string): string {
  return ref.replace(/^http:/, "https:");
}

/** Pull a single stat value out of a player's statistics splits. */
function statValue(stats: CoreStats | null, category: string, name: string): number {
  const c = stats?.splits?.categories?.find((x) => x.name === category);
  const s = c?.stats?.find((x) => x.name === name);
  return Math.round(s?.value ?? 0);
}

/** ESPN has headshots for only a few players; fall back to the player's
 *  Wikipedia thumbnail (free, CORS-enabled) by name. Null if none found. */
async function wikipediaPhoto(name: string): Promise<string | null> {
  if (!name) return null;
  const title = encodeURIComponent(name.replace(/ /g, "_"));
  try {
    const d = await cachedJSON<{ thumbnail?: { source?: string } }>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`,
    );
    return d.thumbnail?.source ?? null;
  } catch {
    return null;
  }
}

/** Top `limit` World Cup goal scorers, with name, headshot, flag, goals & assists. */
export async function fetchEspnScorers(limit = 8): Promise<Scorer[]> {
  const leaders = await cachedJSON<CoreLeaders>(`${CORE_BASE}${SCORERS_LEADERS}`);
  const cat = leaders.categories?.find((c) => c.name === "goalsLeaders");
  const top = (cat?.leaders ?? []).slice(0, limit);

  const scorers = await Promise.all(
    top.map(async (l): Promise<Scorer | null> => {
      const ref = l.athlete?.$ref;
      if (!ref) return null;
      try {
        // Athlete (name/photo/flag) + season stats (assists) in parallel.
        const [a, stats] = await Promise.all([
          cachedJSON<CoreAthlete>(refHttps(ref)),
          l.statistics?.$ref
            ? cachedJSON<CoreStats>(refHttps(l.statistics.$ref)).catch(() => null)
            : Promise.resolve(null),
        ]);
        const name = a.displayName ?? "";
        const image = a.headshot?.href ?? (await wikipediaPhoto(name));
        return {
          name,
          image,
          flag: a.flag?.href ?? null,
          goals: Math.round(l.value ?? 0),
          assists: statValue(stats, "offensive", "goalAssists"),
        };
      } catch {
        return null;
      }
    }),
  );
  return scorers.filter((s): s is Scorer => s !== null);
}
