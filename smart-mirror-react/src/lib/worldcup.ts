// Shared World Cup 2026 domain types and poll-cadence helpers.
// Data fetching lives in espn.ts; this module is provider-agnostic.

export type MatchState = "live" | "finished" | "upcoming";

/** One goal, as the feed reports it. */
export interface GoalEvent {
  /** The side credited with the goal (an own goal counts for the other
   *  side, as on the scoreboard). */
  side: "home" | "away";
  /** The scorer's name as the feed gives it, e.g. "Kevin De Bruyne";
   *  empty when the feed names nobody. */
  scorer: string;
  /** Ready-to-show minute, e.g. "27'" or "45'+2'". */
  clock: string;
  /** Seconds into the match, for ordering. */
  at: number;
  penalty: boolean;
  ownGoal: boolean;
}

export interface WCMatch {
  id: string;
  /** Group letter ("A"–"L") for group games; null for knockout ties. */
  group: string | null;
  /** Stage code: "group", "r32", "r16", "qf", "sf", "third", "final". */
  stage: string;
  homeTeam: string;
  awayTeam: string;
  /** Short code (e.g. "ESP", "KSA") for compact displays like the live bar. */
  homeAbbr: string;
  awayAbbr: string;
  homeFlag: string | null;
  awayFlag: string | null;
  homeScore: number | null;
  awayScore: number | null;
  /** Shootout goals when a tie was decided on penalties; else null. */
  homeShootout: number | null;
  awayShootout: number | null;
  /** Cards per side. 0 both for none and when the feed carries no
   *  discipline data at all (see espn.ts). */
  homeReds: number;
  awayReds: number;
  homeYellows: number;
  awayYellows: number;
  /** Who scored and when, in order. Empty both for a goalless match and when
   *  the feed carries no events at all (see espn.ts). */
  goals: GoalEvent[];
  state: MatchState;
  /** Kickoff as a UTC ISO instant. */
  kickoff: string | null;
  /** Minutes played as a number, when the provider reports one; else null. */
  elapsed: number | null;
  /** Ready-to-show live clock label from the provider, e.g. "62'", "HT",
   *  "45'+1'". null when none is available, so the UI estimates from kickoff. */
  clock: string | null;
  /** Provider headline, e.g. "2nd Leg - SK Brann win 5-3 on aggregate".
   *  Only the team-schedule feed supplies it; undefined elsewhere. */
  note?: string | null;
  /** Short competition tag, e.g. "CL", set only where a strip mixes them. */
  competition?: string | null;
  /** That competition's badge; set alongside `competition`. */
  competitionLogo?: string | null;
  /** Each side's main player — its top scorer in the competition — where
   *  the scoreboard names one; for the match-day previews. */
  homeStar?: StarPlayer | null;
  awayStar?: StarPlayer | null;
}

/** A side's main player for a match preview: its top scorer in the
 *  competition so far, as the feed names him. */
export interface StarPlayer {
  name: string;
  /** Short form for a tight line, e.g. "H. Kane". */
  short: string;
  /** Goals in the competition so far. */
  goals: number;
}

/** A player's name cut for a tight line: the given name goes, the rest stays
 *  ("Kevin De Bruyne" → "De Bruyne"; "Rodrygo" stays). */
export function shortPlayerName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : name.trim();
}

/** A goal's scorer as a scoreline names them: the short name, an own goal
 *  marked (sm) after it, "Mål" where the feed names nobody. */
function scorerLabel(g: GoalEvent): string {
  const who = g.scorer ? shortPlayerName(g.scorer) : "Mål";
  return g.ownGoal ? `${who} (sm)` : who;
}

/** A goal's minute as a scoreline gives it, a penalty marked (str.). */
const goalMinute = (g: GoalEvent) => g.clock + (g.penalty ? " (str.)" : "");

/** One side's goals as a scoreline reads them: one entry per scorer, in the
 *  order of their first goal, with all their minutes — "Haaland" "12', 55'".
 *  A penalty is marked (str.), an own goal (sm) after the name. */
export function scorerLines(
  goals: GoalEvent[],
  side: "home" | "away",
): { name: string; times: string }[] {
  const byName = new Map<string, string[]>();
  for (const g of goals) {
    if (g.side !== side) continue;
    const name = scorerLabel(g);
    const times = byName.get(name);
    if (times) times.push(goalMinute(g));
    else byName.set(name, [goalMinute(g)]);
  }
  return [...byName].map(([name, times]) => ({ name, times: times.join(", ") }));
}

/** One scorer's turn on a line that shows one scorer at a time. */
export interface ScorerTurn {
  side: "home" | "away";
  name: string;
  /** All their minutes, as in `scorerLines`: "12', 55'". */
  times: string;
}

/** Both sides' scorers as one list, for the live bar's line that shows them
 *  one at a time (LiveScoreBar.tsx): an entry per scorer as in `scorerLines`,
 *  in the order of their first goal in the match — and which of them scored
 *  the latest goal, as that is the one to show when a goal goes in. */
export function scorerTurns(goals: GoalEvent[]): {
  turns: ScorerTurn[];
  latest: number;
} {
  // A Map keeps the order its keys were first set in, and the feed gives the
  // goals in the order they were scored (lib/espn.ts).
  const scorers = new Map<
    string,
    { side: "home" | "away"; name: string; minutes: string[]; last: number }
  >();
  goals.forEach((g, i) => {
    const name = scorerLabel(g);
    const had = scorers.get(`${g.side} ${name}`);
    if (had) {
      had.minutes.push(goalMinute(g));
      had.last = i;
    } else {
      scorers.set(`${g.side} ${name}`, {
        side: g.side,
        name,
        minutes: [goalMinute(g)],
        last: i,
      });
    }
  });
  const all = [...scorers.values()];
  return {
    turns: all.map(({ side, name, minutes }) => ({
      side,
      name,
      times: minutes.join(", "),
    })),
    latest: Math.max(0, all.findIndex((s) => s.last === goals.length - 1)),
  };
}

export interface WorldCupMatches {
  live: WCMatch[];
  upcoming: WCMatch[];
  finished: WCMatch[];
}

// ---- Knockout bracket ----
// One side of a tie: a qualified team, or a feeder placeholder
// (e.g. "R32-1" = winner of Round-of-32 match 1).
export interface BracketSide {
  /** Team name, or a short feeder label like "R32-1" when undecided. */
  name: string;
  /** Short team code (e.g. "NOR"); empty for placeholders. */
  abbr: string;
  flag: string | null;
  score: number | null;
  /** Penalty-shootout goals when the tie was decided on penalties; else null. */
  shootout: number | null;
  /** True for a decided, qualified team; false for a feeder placeholder. */
  isTeam: boolean;
}

export interface BracketMatch {
  stage: string; // "r32" | "r16" | "qf" | "sf" | "final" | "third"
  home: BracketSide;
  away: BracketSide;
  state: MatchState;
  kickoff: string | null;
}

/** A top scorer (golden-boot leaderboard entry). */
export interface Scorer {
  name: string;
  /** Player headshot URL. */
  image: string | null;
  /** Country flag URL. */
  flag: string | null;
  goals: number;
  assists: number;
}

export interface WorldCupBracket {
  /** True once every group-stage match is finished. */
  groupComplete: boolean;
  r32: BracketMatch[];
  r16: BracketMatch[];
  qf: BracketMatch[];
  sf: BracketMatch[];
  final: BracketMatch[];
  third: BracketMatch[];
}

// ---- Poll cadence ----
// Refresh fast only while a match is live; otherwise idle and wake
// near the next kickoff.

export interface WorldCupActivity {
  /** A match is in progress right now. */
  liveNow: boolean;
  /** Epoch ms of the soonest upcoming kickoff, or null if none is scheduled. */
  nextKickoff: number | null;
}

// How long a kicked-off-but-still-"upcoming" ESPN match counts as live
// for polling; past it, assume stale data rather than a real game.
const KICKOFF_LAG_WINDOW_MS = 3 * 60 * 60 * 1000; // 3 hours

// How long past its kickoff time a match not yet under way reads as about
// to start rather than delayed: ESPN takes a minute or two to flip.
const KICKOFF_GRACE_MS = 5 * 60 * 1000;

/**
 * The live bar's word for a match past its kickoff time that the feed has
 * not yet called under way: "Avspark" for the first minutes, then
 * "Forsinket" — the kickoff is late (KFUM–Brann, 22 Nov 2026: floodlight
 * failure, 17:00 became 19:00). No minute is made up from the timetable;
 * the bar's clock only ever runs on the feed's own, so it follows the real
 * start however late that is.
 */
export function awaitingKickoffLabel(
  kickoff: string | null,
  now = Date.now(),
): string {
  if (!kickoff) return "Avspark";
  return now - new Date(kickoff).getTime() > KICKOFF_GRACE_MS
    ? "Forsinket"
    : "Avspark";
}

/** Derive {liveNow, nextKickoff} from an already-fetched matches snapshot. */
export function activityFromMatches(m: WorldCupMatches): WorldCupActivity {
  const now = Date.now();
  let nextKickoff: number | null = null;
  let kickedOffPending = false;
  for (const game of m.upcoming) {
    if (!game.kickoff) continue;
    const t = new Date(game.kickoff).getTime();
    if (t > now) {
      if (nextKickoff === null || t < nextKickoff) nextKickoff = t;
    } else if (now - t < KICKOFF_LAG_WINDOW_MS) {
      // ESPN hasn't flipped the state yet — keep polling fast.
      kickedOffPending = true;
    }
  }
  return { liveNow: m.live.length > 0 || kickedOffPending, nextKickoff };
}

/**
 * Next poll delay: `liveInterval` while live or within `leadMs` of kickoff,
 * else sleep until `leadMs` before kickoff, capped at `idleInterval`.
 */
export function worldCupPollDelay(
  activity: WorldCupActivity,
  liveInterval: number,
  idleInterval: number,
  leadMs = 0,
): number {
  if (activity.liveNow) return liveInterval;
  if (activity.nextKickoff === null) return idleInterval;
  const until = activity.nextKickoff - Date.now();
  if (until <= leadMs) return liveInterval; // within the pre-live lead — poll fast
  return Math.min(idleInterval, until - leadMs);
}

// ---- Top-center panel rotation (group tables ↔ knockout bracket) ----
// Both views derive their phase from this clock, so they alternate in
// lock-step with no shared state.
export const GROUPS_MS = 9_000;
export const BRACKET_MS = 9_000;
const CYCLE_MS = GROUPS_MS + BRACKET_MS;

export function worldCupPanelPhase(_now = Date.now()): "groups" | "bracket" {
  // Group play is finished — bracket only. To restore the rotation:
  //   return now % CYCLE_MS < GROUPS_MS ? "groups" : "bracket";
  return "bracket";
}

/** Milliseconds until the next groups↔bracket switch. */
export function msToNextPanelPhase(now = Date.now()): number {
  const pos = now % CYCLE_MS;
  return pos < GROUPS_MS ? GROUPS_MS - pos : CYCLE_MS - pos;
}

// ---- Match-card carousels ----
// A scrolling row is one list rendered twice, sliding by half the track
// width. Seamless only while one copy is at least as wide as the panel,
// so callers pass the card count their own card width needs.

/**
 * One copy of a carousel track: `items` repeated in whole laps until there
 * are at least `minItems`, keeping the sequence periodic (seamless).
 */
export function marqueeCopy<T>(items: T[], minItems: number): T[] {
  if (items.length === 0 || items.length >= minItems) return items;
  const laps = Math.ceil(minItems / items.length);
  return Array.from({ length: laps }, () => items).flat();
}
