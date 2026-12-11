import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { momentInZone } from "../lib/moment";
import {
  fetchEspnMatches,
  fetchEspnLeagueMatches,
  fetchEspnLeagueTable,
  fetchEspnTeamSchedule,
} from "../lib/espn";
import { playerImage, type PlayerImage } from "../lib/playerImages";
import type { LeagueTable } from "../lib/leaguetable";
import GoalCelebration from "./GoalCelebration";
import LiveScoreBar from "./LiveScoreBar";
import WorldCupScorers from "./WorldCupScorers";
import ConferenceLeague from "./ConferenceLeague";
import {
  activityFromMatches,
  awaitingKickoffLabel,
  marqueeCopy,
  scorerLines,
  worldCupPollDelay,
  type GoalEvent,
  type StarPlayer,
  type WCMatch,
  type WorldCupMatches as MatchesData,
} from "../lib/worldcup";
import {
  isLowActivityActive,
  isLowActivityWindow,
  lowActivityPollDelay,
} from "../lib/lowActivity";
import { inWindow } from "../lib/timeOfDay";
import { publishBrannLive } from "../lib/brannLive";
import { publishFootballFeed } from "../lib/footballSchedule";
import { publishLiveAlbum } from "../lib/liveAlbum";
import { phaseOf, publishMatchPhase } from "../lib/matchBreak";
import { involvesClub, isSameClub, translateTeamName } from "../lib/teamNames";
import { aggregateLabel } from "../lib/tieNote";
import type {
  ExtraTeamConfig,
  TimeWindow,
  WorldCupMatchesConfig,
} from "../types";

interface Props {
  config: WorldCupMatchesConfig;
  language: string;
}

const DEFAULTS = {
  // 15s while a match is live; otherwise idle until the next kickoff.
  updateInterval: 15 * 1000,
  idleInterval: 30 * 60 * 1000,
  maxUpcoming: 8,
  maxFinished: 4,
};

const OSLO = "Europe/Oslo";

// ESPN's official FIFA World Cup trophy graphic (replaces the ⚽ in the title).
const WC_TROPHY = "https://a.espncdn.com/i/leaguelogos/soccer/500/4.png";

/** The panel title, optionally with the World Cup trophy icon after it. */
function WcmTitle({
  title,
  showTrophy,
  inline = false,
}: {
  title: string;
  showTrophy: boolean;
  /** On the first row caption's line, at its right end, rather than on a
   *  line of its own over the panel. */
  inline?: boolean;
}) {
  return (
    <div className={`wcm-title${inline ? " wcm-title-inline" : ""}`}>
      {title}
      {showTrophy && (
        <img
          className="wcm-title-trophy"
          src={WC_TROPHY}
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}

// Live bar lead-in before kickoff; also the poll lead, so the Pi wakes in time.
const PRE_LIVE_MS = 10 * 60 * 1000;

/** True when the quiet window gives way to this match (all, if no club list). */
function isLiveException(m: WCMatch, clubs?: string[]): boolean {
  return !clubs?.length || clubs.some((t) => involvesClub(m, t));
}

/**
 * Next poll delay for a match feed. Fast while a followed club is live or about
 * to be; throttled only when the window is quiet and no `exceptionTeams` are on.
 */
function matchPollDelay(
  data: MatchesData,
  exceptionTeams: string[] | undefined,
  liveInterval: number,
  idleInterval: number,
): number {
  const now = new Date();
  const activity = activityFromMatches(data);
  const exceptionActivity = exceptionTeams?.length
    ? activityFromMatches({
        live: data.live.filter((m) => isLiveException(m, exceptionTeams)),
        upcoming: data.upcoming.filter((m) => isLiveException(m, exceptionTeams)),
        finished: data.finished.filter((m) => isLiveException(m, exceptionTeams)),
      })
    : activity;
  if (isLowActivityActive(now, data, exceptionTeams) && !exceptionActivity.liveNow) {
    return lowActivityPollDelay(now, activity, liveInterval, PRE_LIVE_MS);
  }
  return worldCupPollDelay(activity, liveInterval, idleInterval, PRE_LIVE_MS);
}

// ESPN can still list a kicked-off match as "upcoming"; past this it's stale.
const KICKOFF_LAG_MS = 3 * 60 * 60 * 1000;

const STATE_RANK: Record<WCMatch["state"], number> = {
  upcoming: 0,
  live: 1,
  finished: 2,
};

/**
 * ESPN's team schedules (`extraTeams`) lag its scoreboards: a match can still
 * be listed there as upcoming while it is being played — no score, no
 * scorers, only an estimated clock. Where a scoreboard feed (the lane's, the
 * league's) has the same match as far along or further, its copy is used
 * instead, keeping the extra feed's competition tag and tie note.
 */
function preferBoardCopy(
  extra: WCMatch[],
  boards: (MatchesData | null)[],
): WCMatch[] {
  const onBoard = new Map<string, WCMatch>();
  for (const d of boards) {
    if (!d) continue;
    for (const m of [...d.live, ...d.upcoming, ...d.finished]) {
      if (!onBoard.has(m.id)) onBoard.set(m.id, m);
    }
  }
  return extra.map((m) => {
    const b = onBoard.get(m.id);
    if (!b || STATE_RANK[b.state] < STATE_RANK[m.state]) return m;
    return {
      ...b,
      competition: m.competition,
      competitionLogo: m.competitionLogo,
      note: b.note ?? m.note,
    };
  });
}

/** Medal tier for a league position, so the top three are marked as such. */
function rankTier(rank: number): string {
  return rank === 1
    ? "gold"
    : rank === 2
      ? "silver"
      : rank === 3
        ? "bronze"
        : "rest";
}

/**
 * A one-off window to try today's preview in (config `todayPreview`),
 * supplied as VITE_PREVIEW_TEST="HH:MM,HH:MM" (local time, end exclusive):
 *
 *   VITE_PREVIEW_TEST="$(date -v+1M +%H:%M),$(date -v+3M +%H:%M)" npm start
 *
 * Inside it the preview holds the panel the whole time, its pages turning,
 * and on a day with no kickoff it shows the next fixtures instead, so it can
 * be tried any day. Before and after, the rows rotate as normal. Unset in
 * every normal run, so it changes nothing on the Pi.
 */
function previewTestWindow(): TimeWindow | null {
  const raw = String(import.meta.env.VITE_PREVIEW_TEST ?? "").trim();
  if (!raw) return null;
  const [start, end] = raw.split(",").map((part) => part.trim());
  const isTime = (t?: string) => !!t && /^\d{1,2}:\d{2}$/.test(t);
  if (!isTime(start) || !isTime(end)) return null;
  return { start: start as string, end: end as string };
}
const PREVIEW_TEST = previewTestWindow();

// Default hold for a view in the rotating row (config `rotateMs`).
const ROTATE_MS = 12000;

/**
 * Which view is up, and how long is left of its turn. Views hold for different
 * spans — a competition lane can be given a longer look than the rest — so the
 * cycle is the sum of them and the clock is read modulo that, keeping the
 * rotation a pure function of the time with no state to drift.
 */
function rotationAt(
  now: number,
  views: RowView[],
  spanOf: (v: RowView) => number,
): { view: RowView | null; remaining: number } {
  const cycle = views.reduce((sum, v) => sum + Math.max(1, spanOf(v)), 0);
  if (views.length === 0 || cycle <= 0)
    return { view: null, remaining: ROTATE_MS };
  let pos = now % cycle;
  for (const v of views) {
    const span = Math.max(1, spanOf(v));
    if (pos < span) return { view: v, remaining: span - pos };
    pos -= span;
  }
  // Unreachable while `cycle` is the sum above; keeps the return total.
  return { view: views[views.length - 1], remaining: ROTATE_MS };
}

// Cards a carousel copy is padded out to (see marqueeCopy). Six ~160px cards
// cover a panel column under 500px without giving the Pi cards it never shows.
const MARQUEE_MIN_CARDS = 6;

/** The views that take turns in the rotating row, in rotation order. */
type RowView =
  | "preview"
  | "next"
  | "lane"
  | "laneResults"
  | "played"
  | "upcoming"
  | "scorers";

const VIEW_LABELS: Record<RowView, string> = {
  preview: "Dagens kamper",
  next: "Neste klubbkamper",
  lane: "", // set per panel from config `competitionLane.title`
  laneResults: "", // ... and from `competitionLane.resultsTitle`
  played: "Nylig spilt",
  upcoming: "Kommende kamper",
  scorers: "", // WorldCupScorers draws its own heading
};

const STAGE_LABELS: Record<string, string> = {
  r32: "16-delsfinale",
  r16: "8-delsfinale",
  qf: "Kvartfinale",
  sf: "Semifinale",
  third: "Tredjeplass",
  final: "Finale",
};

// Rounds as ESPN's per-team schedule names them (lowercased `seasonType.name`).
// The league feed uses the codes above instead, so the two maps never overlap.
const EXTRA_ROUND_LABELS: Record<string, string> = {
  "first round": "1. kval.",
  "second round": "2. kval.",
  "third round": "3. kval.",
  "play-off round": "Playoff",
  "playoff round": "Playoff",
  "league phase": "Ligafase",
  // Nations League group games; its knockout rounds reuse the entries below.
  "group stage": "Gruppespill",
  "knockout round playoffs": "KO-playoff",
  // A domestic cup's early rounds (FA Cup, Ligacupen, Copa del Rey). ESPN
  // calls them what it calls the UEFA qualifiers, so lib/espn.ts marks them
  // "cup …" to keep them from reading "kval.".
  "cup first round": "1. runde",
  "cup second round": "2. runde",
  "cup third round": "3. runde",
  "cup fourth round": "4. runde",
  "cup fifth round": "5. runde",
  "cup sixth round": "6. runde",
  "round of 32": "16-delsfinale",
  "round of 16": "8-delsfinale",
  quarterfinals: "Kvartfinale",
  semifinals: "Semifinale",
  final: "Finale",
  // Domestic fixtures carry no round.
  league: "",
};

// Competition badges for `extraTeams` cards, keyed by ESPN league slug. ESPN's
// "500-dark" path is the white-ink mark, for the card's dark fill. Qualifying
// rounds are a separate slug with no logo, so they map to the main badge.
const LEAGUE_LOGOS: Record<string, string> = {
  "uefa.champions": "2",
  "uefa.champions_qual": "2",
  "uefa.europa": "2310",
  "uefa.europa_qual": "2310",
  "uefa.europa.conf": "20296",
  "uefa.europa.conf_qual": "20296",
  // National-team competition, so it rides the same `extraTeams` path as the
  // club ones — the sides are ESPN's square country roundels, not crests.
  "uefa.nations": "2395",
  // Where the big clubs meet at home (config `extraTeams` in
  // config/modules/eliteserien.ts): El Clásico and the Manchester derby.
  "esp.1": "15", // La Liga
  "esp.copa_del_rey": "80",
  "eng.1": "23", // Premier League
  "eng.fa": "40", // FA Cup
  "eng.league_cup": "41", // Carabao Cup
  // The Supercopa ("esp.super_cup") is left out: ESPN has no white-ink badge
  // for it at this path, so its entry names its own `logo`.
};

/** ESPN badge for the first of a club's slugs that has one; null if none do. */
function competitionLogoFor(slugs: string[]): string | null {
  for (const s of slugs) {
    const id = LEAGUE_LOGOS[s];
    if (id)
      return `https://a.espncdn.com/i/leaguelogos/soccer/500-dark/${id}.png`;
  }
  return null;
}

/** Same badge in default (dark) ink, for the live bar's near-white chip. */
function competitionBarLogoFor(slugs: string[]): string | null {
  for (const s of slugs) {
    const id = LEAGUE_LOGOS[s];
    if (id) return `https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`;
  }
  return null;
}

/** How an extra club's live bar is dressed: centre logo and club accent. */
interface ExtraBarStyle {
  centerIcon: string | null;
  accent?: string;
}

/**
 * Horizontal strip of match cards (results, live, upcoming) from ESPN, with
 * kickoff times in Norway local time.
 */
export default function WorldCupMatches({ config, language }: Props) {
  const c = { ...DEFAULTS, ...config };
  // Domestic-league mode (e.g. Eliteserien): drops the World Cup chrome.
  const league = c.league;
  const showTrophy = !league;
  const scorersEnabled = c.showScorers ?? !league;
  // Competition logo for the live bar's center (defaults to the WC trophy).
  const centerIcon = c.centerIcon;
  // League matches use square club crests; the World Cup uses country flags.
  const crest = !!league;
  // Which clubs are worth breaking a quiet window for (settings.lowActivity).
  const exceptionTeams = c.liveExceptionTeams;
  const exceptionKey = (exceptionTeams ?? []).join("|");
  // In a low-activity window the panel goes quiet and the marquees freeze, so
  // the Pi spends nothing on a wall no-one is at. Checked once a minute.
  const [quiet, setQuiet] = useState(() => isLowActivityWindow(new Date()));
  useEffect(() => {
    const t = setInterval(
      () => setQuiet(isLowActivityWindow(new Date())),
      60_000,
    );
    return () => clearInterval(t);
  }, []);
  const rootClass = [
    "wcm",
    league && "wcm-league",
    quiet && "wcm-quiet",
  ]
    .filter(Boolean)
    .join(" ");
  const rootStyle =
    league && c.accent
      ? ({ "--wcm-accent": c.accent } as CSSProperties)
      : undefined;
  const [data, setData] = useState<MatchesData | null>(null);
  const [failed, setFailed] = useState(false);
  // State, not a ref: the European row portals into this node after mount.
  const [clBarSlot, setClBarSlot] = useState<HTMLDivElement | null>(null);
  // Ids seen live/pending, and when each first turned up finished — for the
  // just-ended match's lingering final-score bar.
  const seenLiveRef = useRef<Set<string>>(new Set());
  const finishedAtRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    publishFootballFeed("league", null);
    const schedule = (delay: number) => {
      if (active) timer = setTimeout(load, delay);
    };
    const load = async () => {
      try {
        const d = league
          ? await fetchEspnLeagueMatches(league)
          : await fetchEspnMatches();
        if (!active) return;
        setData(d);
        publishFootballFeed("league", d);
        setFailed(false);

        // Publish whether the followed club is playing, so the background can
        // dress for the match. A World Cup instance has no club to report.
        const club = c.conference?.team;
        if (club) {
          const kickedOff = (m: WCMatch) => {
            if (!m.kickoff) return false;
            const since = Date.now() - new Date(m.kickoff).getTime();
            return since >= 0 && since < KICKOFF_LAG_MS;
          };
          const onNow = [...d.live, ...d.upcoming.filter(kickedOff)].filter(
            (m) => involvesClub(m, club),
          );
          publishBrannLive("league", onNow.length > 0);
          // And whether it is half-time, so the globe can fill the pause.
          publishMatchPhase("league", phaseOf(onNow));
        }

        // Fast while a followed club is live, even during quiet hours; the
        // rest of the division stays throttled inside a quiet window.
        schedule(
          matchPollDelay(d, exceptionTeams, c.updateInterval, c.idleInterval),
        );
      } catch {
        if (!active) return;
        publishFootballFeed("league", null);
        setFailed(true);
        schedule(c.updateInterval); // retry soon on error
      }
    };
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      publishMatchPhase("league", "none");
    };
  }, [c.updateInterval, c.idleInterval, league, c.conference?.team, exceptionKey]);

  // The lane's own feed (config `competitionLane.slug`): a whole competition's
  // fixtures, not just the followed side's. Separate from `extraTeams` because
  // that path is per-team by design — this one wants everyone's matches, so it
  // reads the competition scoreboard the same way the league feed does.
  const laneSlug = c.competitionLane?.slug;
  const laneLabel = c.competitionLane?.label;
  // While a pinned side is on, the background wears the competition's album
  // (config `competitionLane.liveAlbum`). Serialised so the effect below only
  // restarts when the sides really change.
  const laneAlbum = c.competitionLane?.liveAlbum ?? null;
  const lanePinsKey = JSON.stringify(c.competitionLane?.pinTeams ?? []);
  const EMPTY_FEED: MatchesData = { live: [], upcoming: [], finished: [] };
  const [laneFeed, setLaneFeed] = useState<MatchesData>(EMPTY_FEED);
  useEffect(() => {
    if (!laneSlug) {
      setLaneFeed({ live: [], upcoming: [], finished: [] });
      publishFootballFeed("lane", []);
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    publishFootballFeed("lane", null);
    const schedule = (delay: number) => {
      if (active) timer = setTimeout(load, delay);
    };
    const logo = competitionLogoFor([laneSlug]);
    const load = async () => {
      try {
        const d = await fetchEspnLeagueMatches(laneSlug);
        if (!active) return;
        publishFootballFeed("lane", d);
        // Tagged like an `extraTeams` match, so the cards carry the same badge.
        // All three states are kept: live matches belong in the lane with their
        // running score, and the finished ones feed "Nylig spilt" — without
        // them the row could only ever show the side `extraTeams` follows.
        const tag = (m: WCMatch): WCMatch => ({
          ...m,
          competition: laneLabel ?? null,
          competitionLogo: logo || null,
        });
        setLaneFeed({
          live: d.live.map(tag),
          upcoming: d.upcoming.map(tag),
          finished: d.finished.map(tag),
        });

        // A pinned side playing right now puts the album on the background.
        // ESPN can still list a match as upcoming minutes after kickoff, so a
        // recently-started one counts too — the same allowance the league feed
        // makes for Brann.
        const pins: string[] = JSON.parse(lanePinsKey);
        const started = (m: WCMatch) => {
          if (!m.kickoff) return false;
          const since = Date.now() - new Date(m.kickoff).getTime();
          return since >= 0 && since < KICKOFF_LAG_MS;
        };
        const pinnedNow = [...d.live, ...d.upcoming.filter(started)].filter(
          (m) => pins.some((t) => involvesClub(m, t)),
        );
        const onNow = pinnedNow.length > 0;
        publishLiveAlbum(laneAlbum && onNow ? laneAlbum : null);
        // At half-time the album stays named, but the globe takes the
        // background for the pause (see lib/matchBreak).
        publishMatchPhase("lane", phaseOf(pinnedNow));
        schedule(
          matchPollDelay(d, exceptionTeams, c.updateInterval, c.idleInterval),
        );
      } catch {
        if (!active) return;
        publishFootballFeed("lane", null);
        schedule(c.updateInterval); // retry soon; the lane keeps the last list
      }
    };
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      publishLiveAlbum(null);
      publishMatchPhase("lane", "none");
    };
  }, [
    laneSlug,
    laneLabel,
    laneAlbum,
    lanePinsKey,
    exceptionKey,
    c.updateInterval,
    c.idleInterval,
  ]);

  // Extra clubs' matches from another competition (config `extraTeams`), folded
  // into the rotating row. Own poll loop: a different ESPN endpoint (one request
  // pair per slug), and a European tie can be live with no league match on.
  const [extra, setExtra] = useState<WCMatch[]>([]);
  // Live-bar dressing for those matches, keyed by match id.
  const [extraBarStyle, setExtraBarStyle] = useState<
    Record<string, ExtraBarStyle>
  >({});
  // Serialized so the effect has a stable dependency.
  const extraKey = JSON.stringify(c.extraTeams ?? []);
  useEffect(() => {
    const teams: ExtraTeamConfig[] = JSON.parse(extraKey);
    if (teams.length === 0) {
      setExtra([]);
      publishFootballFeed("extra", []);
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    publishFootballFeed("extra", null);
    const schedule = (delay: number) => {
      if (active) timer = setTimeout(load, delay);
    };
    const load = async () => {
      const settled = await Promise.allSettled(
        teams.map((t) => fetchEspnTeamSchedule(t.slugs, t.teamId, t.against)),
      );
      if (!active) return;
      const at = Date.now();
      const merged: WCMatch[] = [];
      const styles: Record<string, ExtraBarStyle> = {};
      settled.forEach((res, i) => {
        // A club whose feeds all failed contributes nothing this round.
        if (res.status !== "fulfilled") return;
        const t = teams[i];
        const maxAge = (t.resultsMaxAgeDays ?? 14) * 86_400_000;
        const maxAhead = (t.fixturesMaxAheadDays ?? 35) * 86_400_000;
        // An explicit "" logo means "no badge"; omitting it uses ESPN's.
        const logo =
          t.logo !== undefined ? t.logo : competitionLogoFor(t.slugs);
        // Bar logo (dark ink) and accent, so the bar reads as its competition.
        const barLogo =
          t.centerIcon !== undefined
            ? t.centerIcon
            : competitionBarLogoFor(t.slugs);
        const tag = (m: WCMatch): WCMatch => {
          styles[m.id] = { centerIcon: barLogo || null, accent: t.accent };
          return {
            ...m,
            competition: t.label ?? null,
            competitionLogo: logo || null,
          };
        };
        const ms = (m: WCMatch) =>
          m.kickoff ? new Date(m.kickoff).getTime() : null;
        for (const m of res.value.live) merged.push(tag(m));
        for (const m of res.value.upcoming) {
          const k = ms(m);
          if (k != null && k - at <= maxAhead) merged.push(tag(m));
        }
        for (const m of res.value.finished) {
          const k = ms(m);
          // Between seasons ESPN still serves the last one, so cap by age.
          if (k != null && at - k <= maxAge) merged.push(tag(m));
        }
      });
      publishFootballFeed(
        "extra",
        settled.every((res) => res.status === "fulfilled") ? merged : null,
      );
      setExtra(merged);
      setExtraBarStyle(styles);
      // Same quiet-hour rule as the league feed: a European night still polls.
      schedule(
        matchPollDelay(
          {
            live: merged.filter((m) => m.state === "live"),
            upcoming: merged.filter((m) => m.state === "upcoming"),
            finished: merged.filter((m) => m.state === "finished"),
          },
          exceptionTeams,
          c.updateInterval,
          c.idleInterval,
        ),
      );
    };
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [extraKey, exceptionKey, c.updateInterval, c.idleInterval]);

  // The extra clubs' matches as shown: a scoreboard's copy wherever one has
  // the match further along (see preferBoardCopy) — so Norway's live bar,
  // goal banner and result card carry the real score and scorers even while
  // ESPN's team schedule still calls the match upcoming.
  const extraSeen = useMemo(
    () => preferBoardCopy(extra, [laneFeed, data]),
    [extra, laneFeed, data],
  );

  useEffect(() => {
    if (!c.conference) publishFootballFeed("conference", []);
  }, [c.conference]);

  // The league's standings for row 2. Polled every 10 min — a table only moves
  // when a match finishes.
  const [table, setTable] = useState<LeagueTable | null>(null);
  useEffect(() => {
    if (!league) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const t = await fetchEspnLeagueTable(league);
        if (active) setTable(t);
      } catch {
        /* keep the last table on screen; the next poll may succeed */
      }
      if (active) timer = setTimeout(load, 10 * 60 * 1000);
    };
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [league]);

  // Wall-clock ticker: 1s re-render so the live bar's minute advances between
  // polls. Runs only around match times, so the Pi is idle the rest of the day.
  const [, setClockTick] = useState(0);
  useEffect(() => {
    if (!data && extraSeen.length === 0) return;
    const tNow = Date.now();
    // European matches count too: a Champions League night may have no league
    // match, and the bar's clock would then only move on that feed's re-poll.
    const live = [...(data?.live ?? []), ...extraSeen.filter((m) => m.state === "live")];
    const rest = [
      ...(data?.upcoming ?? []),
      ...(data?.finished ?? []),
      ...extraSeen.filter((m) => m.state !== "live"),
    ];
    // In quiet hours only the exception clubs need a ticking clock.
    const counts = (m: WCMatch) => !quiet || isLiveException(m, exceptionTeams);
    const nearMatch =
      live.some(counts) ||
      rest.some((m) => {
        if (!m.kickoff || !counts(m)) return false;
        const k = new Date(m.kickoff).getTime();
        // Imminent kickoff, or within 3h of it (covers the post-match linger).
        return k <= tNow + 15 * 60 * 1000 && tNow - k < 3 * 60 * 60 * 1000;
      });
    if (!nearMatch) return;
    const t = setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [data, extraSeen, quiet, exceptionKey]);

  // Goals are watched across every feed this panel puts a live bar up for, not
  // the league alone: a Norway goal in the Nations League, or a Glimt one in
  // the Champions League, fires the same "MAL for ..." banner an Eliteserien
  // goal does. Deduped by id, since a tie can arrive from both a qualifying
  // and a main-draw slug.
  const goalWatch = useMemo<MatchesData>(
    () => ({
      live: [
        ...(data?.live ?? []),
        ...extraSeen.filter((m) => m.state === "live"),
      ].filter((m, i, all) => all.findIndex((o) => o.id === m.id) === i),
      upcoming: [],
      finished: [],
    }),
    [data, extraSeen],
  );

  // Re-render exactly on each rotation boundary so the view change is on time.
  // How long that is depends on which views are up and what each one holds for,
  // and both are only known once the fixtures below have been sorted out — so
  // the render leaves the figure here for this effect, which runs after it.
  const nextRotateMs = useRef(ROTATE_MS);
  const [, setRotateTick] = useState(0);
  useEffect(() => {
    const t = setTimeout(
      () => setRotateTick((x) => x + 1),
      nextRotateMs.current + 30,
    );
    return () => clearTimeout(t);
  });

  if (!data) {
    return (
      <div className={rootClass} style={rootStyle}>
        {c.title && <WcmTitle title={c.title} showTrophy={showTrophy} />}
        <div className="wcm-status dimmed small">
          {failed ? "Kamper utilgjengelige" : "Laster…"}
        </div>
      </div>
    );
  }

  // The live bar shows ONE set at a time: live (or kicked-off) matches if any,
  // else every upcoming match sharing the next kickoff, as "Kommer snart".
  const now = Date.now();
  // Past its kickoff time but not yet called under way by ESPN: about to
  // start, or kicking off late. Within the lag window only, so a stale
  // fixture does not hold the bar.
  const pending = data.upcoming.filter((m) => {
    if (!m.kickoff) return false;
    const k = new Date(m.kickoff).getTime();
    return k <= now && now - k < KICKOFF_LAG_MS;
  });
  const future = data.upcoming.filter(
    (m) => m.kickoff && new Date(m.kickoff).getTime() > now,
  );

  // Stamp when a witnessed match first turns up finished, so matches already
  // over at first load don't linger. A match under way (again) drops any
  // stamp, so one wrongly called over and then played still gets its final
  // score when it really ends.
  [...data.live, ...pending].forEach((m) => {
    seenLiveRef.current.add(m.id);
    finishedAtRef.current.delete(m.id);
  });
  for (const m of data.finished) {
    if (seenLiveRef.current.has(m.id) && !finishedAtRef.current.has(m.id)) {
      finishedAtRef.current.set(m.id, now);
    }
  }
  // How long a just-finished match keeps its final-score bar.
  const FINISHED_LINGER_MS = 15 * 60 * 1000;
  const recentlyFinished = data.finished.filter((m) => {
    const ts = finishedAtRef.current.get(m.id);
    return ts != null && now - ts < FINISHED_LINGER_MS;
  });

  let liveBars: { match: WCMatch; soon: boolean }[];
  if (data.live.length > 0 || pending.length > 0) {
    liveBars = [
      ...data.live.map((m) => ({ match: m, soon: false })),
      // Past kickoff time but not yet under way: "Avspark", then
      // "Forsinket" — never a minute counted from the timetable, which runs
      // ahead of the match when the kickoff is put back.
      ...pending.map((m) => ({
        match: { ...m, clock: awaitingKickoffLabel(m.kickoff, now) },
        soon: true,
      })),
    ];
  } else if (recentlyFinished.length > 0) {
    liveBars = recentlyFinished.map((m) => ({
      match: { ...m, clock: "Slutt" },
      soon: true,
    }));
  } else {
    // Pre-live: "Kommer snart" within PRE_LIVE_MS of kickoff.
    liveBars = future
      .filter((m) => new Date(m.kickoff!).getTime() <= now + PRE_LIVE_MS)
      .map((m) => ({ match: { ...m, clock: "Kommer snart" }, soon: true }));
  }

  // A match leaves the card rows only once it has actually started; a "Kommer
  // snart" bar keeps its card until kickoff.
  const startedIds = new Set([
    ...data.live.map((m) => m.id),
    ...pending.map((m) => m.id),
  ]);
  const upcomingOnly = data.upcoming.filter((m) => !startedIds.has(m.id));

  // The extra clubs' matches take their place among the league's own by
  // kickoff. One under way goes to the live bar and nowhere else.
  const kickoffMs = (m: WCMatch) =>
    m.kickoff ? new Date(m.kickoff).getTime() : null;
  const extraNow = extraSeen
    .filter((m) => {
      if (m.state === "live") return true;
      // Kicked off but ESPN still says "upcoming": under way unless stale.
      const k = kickoffMs(m);
      return (
        m.state === "upcoming" &&
        k != null &&
        k <= now &&
        now - k < KICKOFF_LAG_MS
      );
    })
    .map((m) =>
      m.state === "live"
        ? m
        : {
            ...m,
            state: "live" as const,
            clock: awaitingKickoffLabel(m.kickoff, now),
          },
    );
  // Those of them not yet under way, for a bar without a running line.
  const extraAwaiting = new Set(
    extraSeen.filter((m) => m.state !== "live").map((m) => m.id),
  );
  const extraFuture = extraSeen.filter(
    (m) => m.state === "upcoming" && (kickoffMs(m) ?? 0) > now,
  );
  const extraPlayed = extraSeen.filter((m) => m.state === "finished");

  // Same three bar states as the league feed (under way → final score
  // lingering → kicking off soon), but decided from THIS feed alone: the two
  // competitions can be at different points of the evening.
  extraNow.forEach((m) => {
    seenLiveRef.current.add(m.id);
    finishedAtRef.current.delete(m.id);
  });
  for (const m of extraPlayed) {
    if (seenLiveRef.current.has(m.id) && !finishedAtRef.current.has(m.id)) {
      finishedAtRef.current.set(m.id, now);
    }
  }
  let extraBars: { match: WCMatch; soon: boolean }[] = [];
  if (extraNow.length > 0) {
    // extraNow carries ESPN's clock, or "Avspark"/"Forsinket" if not started.
    extraBars = extraNow.map((m) => ({
      match: m,
      soon: extraAwaiting.has(m.id),
    }));
  } else {
    const lingering = extraPlayed.filter((m) => {
      const ts = finishedAtRef.current.get(m.id);
      return ts != null && now - ts < FINISHED_LINGER_MS;
    });
    extraBars =
      lingering.length > 0
        ? lingering.map((m) => ({ match: { ...m, clock: "Slutt" }, soon: true }))
        : extraFuture
            .filter((m) => new Date(m.kickoff!).getTime() <= now + PRE_LIVE_MS)
            .map((m) => ({
              match: { ...m, clock: "Kommer snart" },
              soon: true,
            }));
  }

  // The lane's competition and the sides this panel follows in it. An empty
  // `teams` list means the whole competition, which is how the lane began.
  const lane = c.competitionLane;
  const inLane = (m: WCMatch) => !!lane && m.competition === lane.label;
  const laneTeams = lane?.teams ?? [];
  const laneFollows = (m: WCMatch) =>
    laneTeams.length === 0 || laneTeams.some((t) => involvesClub(m, t));

  // The lane puts bars up of its own, so a Nations League night shows every
  // followed nation playing — not only the one side `extraTeams` tracks.
  // Listed after the extra bars below, which means a match both feeds carry
  // (Norway's) keeps the extra one's accent and badge when the two are merged.
  const laneLive = laneFeed.live.filter(laneFollows);
  const laneFuture = laneFeed.upcoming.filter(laneFollows);
  const laneFinished = laneFeed.finished.filter(laneFollows);
  const laneStripFuture = laneFuture;
  // Kicked off, but ESPN still lists it as upcoming — under way unless stale.
  const lanePending = laneFuture.filter((m) => {
    const k = kickoffMs(m);
    return k != null && k <= now && now - k < KICKOFF_LAG_MS;
  });
  // Stamp when a witnessed match first turns up finished, so a round that was
  // already over when the mirror booted does not linger on arrival.
  [...laneLive, ...lanePending].forEach((m) => {
    seenLiveRef.current.add(m.id);
    finishedAtRef.current.delete(m.id);
  });
  for (const m of laneFinished) {
    if (seenLiveRef.current.has(m.id) && !finishedAtRef.current.has(m.id)) {
      finishedAtRef.current.set(m.id, now);
    }
  }
  const laneRecentlyFinished = laneFinished.filter((m) => {
    const ts = finishedAtRef.current.get(m.id);
    return ts != null && now - ts < FINISHED_LINGER_MS;
  });

  // The same three states the league feed steps through, decided from the
  // lane's own feed: under way → final score lingering → kicking off soon.
  let laneBarMatches: { match: WCMatch; soon: boolean }[];
  if (laneLive.length > 0 || lanePending.length > 0) {
    laneBarMatches = [
      ...laneLive.map((m) => ({ match: m, soon: false })),
      ...lanePending.map((m) => ({
        match: {
          ...m,
          state: "live" as const,
          clock: awaitingKickoffLabel(m.kickoff, now),
        },
        soon: true,
      })),
    ];
  } else if (laneRecentlyFinished.length > 0) {
    laneBarMatches = laneRecentlyFinished.map((m) => ({
      match: { ...m, clock: "Slutt" },
      soon: true,
    }));
  } else {
    laneBarMatches = laneFuture
      .filter((m) => (kickoffMs(m) ?? Infinity) <= now + PRE_LIVE_MS)
      .map((m) => ({ match: { ...m, clock: "Kommer snart" }, soon: true }));
  }
  // A "Kommer snart" match keeps its lane card until kickoff; once it is under
  // way the bar is the only place it shows.
  const laneStartedIds = new Set(
    [...laneLive, ...lanePending].map((m) => m.id),
  );
  const laneBarLogo = laneSlug ? competitionBarLogoFor([laneSlug]) : null;
  const laneBars = laneBarMatches.map((b) => ({
    ...b,
    centerIcon: laneBarLogo || undefined,
    // Same square-crest treatment the Nations League bar already had, so the
    // bars on a matchday read as one row rather than two styles.
    crest: true,
    accent: undefined as string | undefined,
  }));

  // One bar row for the panel: league matches first, then European ones, then
  // the lane's. Merged so the compact treatment counts all.
  const bars = [
    ...liveBars.map((b) => ({
      ...b,
      centerIcon,
      crest,
      accent: undefined as string | undefined,
    })),
    ...extraBars.map((b) => ({
      ...b,
      centerIcon: extraBarStyle[b.match.id]?.centerIcon ?? undefined,
      // Extra clubs are always clubs, so their sides are crests.
      crest: true,
      accent: extraBarStyle[b.match.id]?.accent,
    })),
    ...laneBars,
    // A club's qualifier and main-draw feeds can both carry the same tie, and
    // Norway's Nations League match arrives from `extraTeams` AND the lane.
  ].filter((b, i, all) => all.findIndex((o) => o.match.id === b.match.id) === i);

  const byKickoff = (a: WCMatch, b: WCMatch) =>
    (a.kickoff ?? "").localeCompare(b.kickoff ?? "");
  const mergedUpcoming = [...upcomingOnly, ...extraFuture].sort(byKickoff);

  // A competition with a lane of its own (config `competitionLane`) is taken
  // out of the shared fixture rows here, so each match is in exactly one place:
  // "NL" leaves "Neste kamper" and the carousel and gets the "lane" view.
  const sharedUpcoming = lane
    ? mergedUpcoming.filter((m) => !inLane(m))
    : mergedUpcoming;

  // "next" view: the soonest fixtures, left-to-right, clipped at the panel edge.
  const FIRST_ROW = 12;
  const nextUp = sharedUpcoming.slice(0, FIRST_ROW);
  // The lane's strip. With a `slug` it is the whole competition's fixtures
  // (own feed above); without one it is just the followed side's, pulled out
  // of the shared pool. `pinTeams` lead, in config order, and the rest follow
  // by kickoff — so Norway sit left however far off their match is.
  // Fixtures only, exactly like the club row beside it. A match under way is
  // not here — it has a live bar above with the running score and the clock —
  // and neither is a finished one: every result belongs in "Nylig spilt",
  // which scrolls now and so has room for the lot. The three rows each do one
  // job: what is on (bar), what is coming (this), what was played (that).
  const lanePool = lane
    ? laneSlug
      ? laneStripFuture.filter((m) => !laneStartedIds.has(m.id))
      : mergedUpcoming.filter(inLane)
    : [];
  const lanePins = lane?.pinTeams ?? [];
  const laneRank = (m: WCMatch) => {
    const i = lanePins.findIndex((t) => involvesClub(m, t));
    return i === -1 ? lanePins.length : i;
  };
  // Everything the lane will show, soonest first, capped.
  const laneUp = [...lanePool]
    .sort(byKickoff)
    .slice(0, lane?.maxCards ?? FIRST_ROW);
  // Held still on the left: the matches kicking off today (the ones wearing
  // the AVSPARK tag), with the pinned side's leading even when another game
  // starts earlier. A pinned side's LATER fixtures are not held — Norway's
  // match next week is just another fixture until its own day comes. The
  // stable sort keeps today's matches in kickoff order behind Norway's.
  const laneStill = laneUp
    .filter(kicksOffByTomorrowMorning)
    .sort((a, b) => laneRank(a) - laneRank(b));
  // Every other fixture scrolls right to left behind them, in date order.
  const laneScroll = marqueeCopy(
    laneUp.filter((m) => !laneStill.includes(m)),
    MARQUEE_MIN_CARDS,
  );

  // The competition's own results lane (config `resultsTitle`): the latest
  // round, newest first, with the pinned sides still leading. "Nylig spilt"
  // carries these too — that row is every competition at once, while this one
  // is the international window on its own, at the full width of the panel.
  const laneResultsUp = lane?.resultsTitle
    ? [...laneFinished]
        .sort((a, b) => -byKickoff(a, b))
        .sort((a, b) => laneRank(a) - laneRank(b))
        .slice(0, lane.resultsMaxCards ?? lane.maxCards ?? FIRST_ROW)
    : [];
  // The followed club's next match is pinned left, drawn from the FULL upcoming
  // pool so it survives even when it's beyond the twelve the strip shows. The
  // rest is a still strip, soonest first.
  const followed = c.conference?.team;
  const nextBrannMatch = followed
    ? sharedUpcoming.find((m) => involvesClub(m, followed))
    : undefined;
  const pinned = nextBrannMatch ? [nextBrannMatch] : [];
  const nextRest = nextUp.filter((m) => !pinned.includes(m));

  // "upcoming" view: all upcoming matches as a right-to-left carousel (config
  // `showUpcomingCarousel`).
  const carouselEnabled = c.showUpcomingCarousel ?? true;
  const allUpcoming = carouselEnabled
    ? marqueeCopy(sharedUpcoming, MARQUEE_MIN_CARDS)
    : [];
  // Seconds per card — higher = slower (config `marqueeSpeed`). Derived per
  // carousel from its own card count, so all of them scroll at one speed.
  const perCard = c.marqueeSpeed ?? 5;
  const scrollSeconds = (cards: unknown[]) =>
    Math.max(perCard * MARQUEE_MIN_CARDS, cards.length * perCard);

  // ROW 2 — played matches, newest-first: the league's results with the extra
  // clubs' European ones merged in by kickoff. Window is the last 7 days,
  // extended back to two days before the last league matchday so a Fri–Sun
  // round stays together. The ESPN league feed reaches ~21 days and each extra
  // club has its own `resultsMaxAgeDays`, so this cap is what bounds the row.
  // Today's results are partitioned to the front rather than left to the sort.
  const sevenDaysAgoMs = momentInZone(OSLO)
    .subtract(7, "days")
    .startOf("day")
    .valueOf();
  const latestLeagueMs = data.finished
    .map(kickoffMs)
    .filter((k): k is number => k != null)
    .reduce((best, k) => Math.max(best, k), 0);
  const lastRoundMs = latestLeagueMs
    ? momentInZone(OSLO, new Date(latestLeagueMs))
        .subtract(2, "days")
        .startOf("day")
        .valueOf()
    : sevenDaysAgoMs;
  const playedSinceMs = Math.min(sevenDaysAgoMs, lastRoundMs);
  // The domestic window bounds the LEAGUE results only. Every other
  // competition keeps its own calendar — a month between Nations League
  // windows, a fortnight or more between European rounds — so measuring them
  // against the Norwegian week is what left this row showing Eliteserien and
  // nothing else. They arrive already capped by each entry's
  // `resultsMaxAgeDays`, which is the cap that is meant to bound them.
  // The lane's competition contributes its whole round, not just the followed
  // side's match: on a Nations League night that is every nation's result, and
  // without it the row shows Norway and nothing else. No age cap by default —
  // a result stays for as long as the feed carries it (ESPN reaches back about
  // three weeks), which is what keeps a round readable right through to the
  // next one. The row scrolls, so the length costs nothing.
  const laneResultsMs =
    lane?.resultsMaxAgeDays != null
      ? lane.resultsMaxAgeDays * 86_400_000
      : Infinity;
  const laneNow = Date.now();
  const lanePlayed = laneFeed.finished.filter((m) => {
    const k = kickoffMs(m);
    return k != null && laneNow - k <= laneResultsMs && laneFollows(m);
  });
  const played = [
    ...data.finished.filter((m) => {
      const k = kickoffMs(m);
      return k != null && k >= playedSinceMs;
    }),
    ...extraPlayed.filter((m) => kickoffMs(m) != null),
    ...lanePlayed,
  ]
    // Same tie from two feeds. The `extraTeams` copy is listed first and wins,
    // and it is the better one — the team schedule names the stage properly
    // ("group stage" -> Gruppespill) where the scoreboard just says "league".
    // Cards and scorers are the exception: only a scoreboard carries
    // `details`, and espn.ts backfills a team schedule for LIVE matches alone
    // (one request each, so a busy match day is not fetched speculatively).
    // So a finished match keeps the team feed's copy but takes its events
    // from whichever copy actually has them — no extra request, since the
    // lane already fetched that scoreboard.
    .reduce<WCMatch[]>((keep, m) => {
      const at = keep.findIndex((o) => o.id === m.id);
      if (at === -1) return [...keep, m];
      const held = keep[at];
      const eventsOf = (x: WCMatch) =>
        x.homeReds + x.awayReds + x.homeYellows + x.awayYellows + x.goals.length;
      // Only from a copy that lists the sides the same way round.
      if (
        eventsOf(held) === 0 &&
        eventsOf(m) > 0 &&
        isSameClub(held.homeTeam, m.homeTeam)
      ) {
        keep[at] = {
          ...held,
          homeReds: m.homeReds,
          awayReds: m.awayReds,
          homeYellows: m.homeYellows,
          awayYellows: m.awayYellows,
          goals: m.goals,
        };
      }
      return keep;
    }, [])
    .sort((a, b) => -byKickoff(a, b));
  // "Nylig spilt" holds no card still: every result scrolls right to left,
  // newest first (`played` arrives sorted that way), across the row's whole
  // width.
  const playedScroll = marqueeCopy(played, MARQUEE_MIN_CARDS);
  // Standings: a still strip of six. The followed club is pinned first, then
  // the table's top five, skipping that club so it isn't drawn twice.
  const STANDINGS_TOP = 5;
  const standingsRows = c.showStandings === false ? [] : (table?.rows ?? []);
  const standingsPinnedRow = followed
    ? standingsRows.find((r) => isSameClub(r.team, followed))
    : undefined;
  const standingsTop = [...standingsRows]
    .sort((a, b) => a.rank - b.rank)
    .filter((r) => r !== standingsPinnedRow)
    .slice(0, STANDINGS_TOP);
  const standingsStill = standingsPinnedRow
    ? [standingsPinnedRow, ...standingsTop]
    : standingsTop.slice(0, STANDINGS_TOP + 1);

  // The club row is home. Another lane only takes turns with it when its next
  // match is close (config `rotateWithinDays`): a Nations League window three
  // days off joins the rotation, one in March does not, and the row stays put
  // on the club matches rather than flicking to fixtures months away. Its
  // results lane follows while a round is coming up or has just been played.
  const withinMs =
    c.rotateWithinDays != null ? c.rotateWithinDays * 86_400_000 : Infinity;
  const kickoffs = (ms: WCMatch[]) =>
    ms.map(kickoffMs).filter((k): k is number => k != null);
  // How long until the lane's next kickoff, and since its latest result.
  const laneNextInMs = Math.min(Infinity, ...kickoffs(laneUp)) - now;
  const laneLastAgoMs = now - Math.max(-Infinity, ...kickoffs(laneResultsUp));
  // A match of the lane's under way or just over (it has a bar up) counts too.
  const laneDue = laneNextInMs <= withinMs || laneBars.length > 0;
  // Today's kickoffs as big preview cards (config `todayPreview`): the ones
  // wearing the AVSPARK tag in the rows, still to start — the followed sides
  // (Norway, the club) first, then by kickoff. They take the place of both
  // rows for a turn, three at a time; more take a turn per three.
  const PREVIEW_PER_PAGE = 3;
  const previewHoldMs = c.todayPreview?.holdMs ?? 8000;
  // Inside the VITE_PREVIEW_TEST window the preview is on whatever the
  // config says, and holds the panel (see previewTestWindow).
  const previewTest =
    PREVIEW_TEST != null && inWindow(new Date(now), PREVIEW_TEST);
  const followsSide = (m: WCMatch) =>
    involvesNorway(m) || (!!followed && involvesClub(m, followed));
  const todayMatches =
    c.todayPreview || previewTest
      ? [...laneStill, ...pinned, ...nextRest]
          .filter(
            (m, i, all) =>
              all.findIndex((o) => o.id === m.id) === i &&
              kicksOffByTomorrowMorning(m) &&
              (kickoffMs(m) ?? 0) > now,
          )
          .sort(
            (a, b) =>
              Number(followsSide(b)) - Number(followsSide(a)) ||
              byKickoff(a, b),
          )
      : [];
  // Under the test, a day without a kickoff shows the next fixtures.
  const previewMatches =
    previewTest && todayMatches.length === 0
      ? [...laneUp, ...nextUp]
          .filter(
            (m, i, all) =>
              all.findIndex((o) => o.id === m.id) === i &&
              (kickoffMs(m) ?? 0) > now,
          )
          .sort(byKickoff)
          .slice(0, PREVIEW_PER_PAGE)
      : todayMatches;
  const previewPages = Math.ceil(previewMatches.length / PREVIEW_PER_PAGE);

  const views: RowView[] = [];
  if (previewPages > 0) views.push("preview");
  if (nextUp.length > 0) views.push("next");
  if (laneUp.length > 0 && (laneDue || nextUp.length === 0)) views.push("lane");
  if (
    laneResultsUp.length > 0 &&
    (laneDue || laneLastAgoMs <= withinMs || nextUp.length === 0)
  ) {
    views.push("laneResults");
  }
  if (allUpcoming.length > 0) views.push("upcoming");
  if (scorersEnabled) views.push("scorers");
  // The lane may hold longer than the rest, so each view brings its own span.
  const holdMs = c.rotateMs ?? ROTATE_MS;
  const laneHoldMs = lane?.holdMs ?? holdMs;
  const rotation = rotationAt(
    Date.now(),
    previewTest && previewPages > 0 ? ["preview"] : views,
    (v) => {
      if (v === "preview") return previewPages * previewHoldMs;
      if (v === "lane") return laneHoldMs;
      if (v === "laneResults") return lane?.resultsHoldMs ?? laneHoldMs;
      return holdMs;
    },
  );
  const view = rotation.view;
  nextRotateMs.current = rotation.remaining;
  // While the preview is up, the rows stay laid out underneath (hidden) on
  // the view that follows it, so nothing moves when it hands back. Its pages
  // turn on the same clock.
  const previewing = view === "preview";
  const rowView = previewing
    ? (views.find((v) => v !== "preview") ?? null)
    : view;
  let previewPage = 0;
  if (previewing) {
    const elapsed = previewPages * previewHoldMs - rotation.remaining;
    previewPage = Math.min(
      previewPages - 1,
      Math.floor(elapsed / previewHoldMs),
    );
    nextRotateMs.current = Math.min(
      rotation.remaining,
      previewHoldMs - (elapsed % previewHoldMs),
    );
  }

  if (
    bars.length === 0 &&
    nextUp.length === 0 &&
    laneUp.length === 0 &&
    laneResultsUp.length === 0 &&
    allUpcoming.length === 0 &&
    played.length === 0
  ) {
    return (
      <div className={rootClass} style={rootStyle}>
        {c.title && <WcmTitle title={c.title} showTrophy={showTrophy} />}
        <div className="wcm-status dimmed small">Ingen kamper</div>
      </div>
    );
  }

  return (
    <div className={rootClass} style={rootStyle}>
      <GoalCelebration matches={goalWatch} />

      {/* LIVE BAR — above the rotating row, visible in every view */}
      {bars.length > 0 && (
        <div
          className={`wcm-livebars${bars.length >= 3 ? " wcm-livebars-compact" : ""}`}
        >
          {bars.map(
            ({ match, soon, centerIcon: icon, crest: barCrest, accent }) => (
              <LiveScoreBar
                key={match.id}
                match={match}
                soon={soon}
                centerIcon={icon}
                crest={barCrest}
                accent={accent}
              />
            ),
          )}
        </div>
      )}

      {/* Portal target for the European row's bar; empty otherwise */}
      <div ref={setClBarSlot} />

      {/* Both rows, with today's preview over them on its turn: the rows
          fade out underneath (keeping their place) and the cards fade in. */}
      <div className={`wcm-rows${previewing ? " wcm-rows-preview" : ""}`}>
      {/* The title rides on the first caption's line ("Neste klubbkamper"
          at the left, the title at the right) instead of taking a line of
          its own. It sits here, under the live bars, so a match on never
          pushes the bar into it. */}
      {c.title && <WcmTitle title={c.title} showTrophy={showTrophy} inline />}
      {/* ROW 1 — one slot rotating every ROTATE_MS: next fixtures → upcoming
          carousel → scorers. All views stay MOUNTED and toggle by class;
          rebuilding ~80 cards each rotation makes the swap stutter on a Pi. */}
      <div className="wcm-rotate">
        {/* Soonest fixtures: followed club pinned, then kickoff order */}
        <RotateView label={VIEW_LABELS.next} active={rowView === "next"}>
          <div className="wcm-next-row">
            {pinned.length > 0 && (
              <div className="wcm-strip wcm-next-pinned">
                {pinned.map((m) => (
                  <MatchCard
                    key={`s-${m.id}`}
                    match={m}
                    language={language}
                    crest={crest}
                    highlightSoon={kicksOffByTomorrowMorning(m)}
                  />
                ))}
              </div>
            )}
            {nextRest.length > 0 && (
              <div className="wcm-strip wcm-next-rest">
                {nextRest.map((m) => (
                  <MatchCard
                    key={`n-${m.id}`}
                    match={m}
                    language={language}
                    crest={crest}
                    highlightSoon={kicksOffByTomorrowMorning(m)}
                  />
                ))}
              </div>
            )}
          </div>
        </RotateView>

        {/* One competition's own lane: today's kickoffs held still, the
            rest scrolling behind them (paused while another view is up) */}
        {lane && laneUp.length > 0 && (
          <RotateView label={lane.title} active={rowView === "lane"}>
            <div className="wcm-next-row">
              {laneStill.length > 0 && (
                <div className="wcm-strip wcm-next-pinned">
                  {laneStill.map((m) => (
                    <MatchCard
                      key={`l-${m.id}`}
                      match={m}
                      language={language}
                      crest={crest}
                      highlightSoon
                    />
                  ))}
                </div>
              )}
              {laneScroll.length > 0 && (
                <div className="wcm-marquee wcm-marquee-lane">
                  <div
                    className="wcm-marquee-track"
                    style={{
                      animationDuration: `${scrollSeconds(laneScroll)}s`,
                    }}
                  >
                    {/* Rendered twice so the loop is seamless */}
                    {laneScroll.map((m, i) => (
                      <MatchCard
                        key={`la-${i}-${m.id}`}
                        match={m}
                        language={language}
                        crest={crest}
                        highlightSoon={kicksOffByTomorrowMorning(m)}
                      />
                    ))}
                    {laneScroll.map((m, i) => (
                      <MatchCard
                        key={`lb-${i}-${m.id}`}
                        match={m}
                        language={language}
                        crest={crest}
                        highlightSoon={kicksOffByTomorrowMorning(m)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </RotateView>
        )}

        {/* The same competition's latest results, on their own turn */}
        {lane?.resultsTitle && laneResultsUp.length > 0 && (
          <RotateView
            label={lane.resultsTitle}
            active={rowView === "laneResults"}
          >
            <div className="wcm-next-row">
              <div className="wcm-strip wcm-next-rest">
                {laneResultsUp.map((m) => (
                  <PlayedCard
                    key={`lr-${m.id}`}
                    match={m}
                    language={language}
                    crest={crest}
                  />
                ))}
              </div>
            </div>
          </RotateView>
        )}

        {carouselEnabled && (
          <RotateView label={VIEW_LABELS.upcoming} active={rowView === "upcoming"}>
            <div className="wcm-marquee wcm-marquee-all">
              <div
                className="wcm-marquee-track"
                style={{ animationDuration: `${scrollSeconds(allUpcoming)}s` }}
              >
                {/* Rendered twice so the loop is seamless */}
                {allUpcoming.map((m, i) => (
                  <MatchCard
                    key={`a-${i}-${m.id}`}
                    match={m}
                    language={language}
                    crest={crest}
                    weekHighlight
                  />
                ))}
                {allUpcoming.map((m, i) => (
                  <MatchCard
                    key={`b-${i}-${m.id}`}
                    match={m}
                    language={language}
                    crest={crest}
                    weekHighlight
                  />
                ))}
              </div>
            </div>
          </RotateView>
        )}

        {/* Kept mounted so the scorers never re-fetch on a rotation */}
        {scorersEnabled && (
          <WorldCupScorers config={{}} active={rowView === "scorers"} />
        )}
      </div>

      {/* ROW 2 — results (left) and standings (right), side by side. With
          `showStandings: false` the results are the only child and take the
          full width, since both halves are flex: 1. */}
      {(played.length > 0 || standingsRows.length > 0) && (
        <div className="wcm-played-row">
          {played.length > 0 && (
            <div className="wcm-played-half">
              <div className="wcm-row-label">{VIEW_LABELS.played}</div>
              {/* Every result scrolling, none held still */}
              <div className="wcm-next-row">
                {playedScroll.length > 0 && (
                  <div className="wcm-marquee wcm-marquee-played">
                    <div
                      className="wcm-marquee-track"
                      style={{
                        animationDuration: `${scrollSeconds(playedScroll)}s`,
                      }}
                    >
                      {/* Rendered twice so the loop is seamless */}
                      {playedScroll.map((m, i) => (
                        <PlayedCard
                          key={`pa-${i}-${m.id}`}
                          match={m}
                          language={language}
                          crest={crest}
                        />
                      ))}
                      {playedScroll.map((m, i) => (
                        <PlayedCard
                          key={`pb-${i}-${m.id}`}
                          match={m}
                          language={language}
                          crest={crest}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          {standingsStill.length > 0 && (
            <div className="wcm-standings-half">
              <div className="wcm-row-label">Stillingen</div>
              <div className="wcm-strip wcm-standings wcm-standings-still">
                {standingsStill.map((r) => (
                  <ClubCard
                    row={r}
                    key={`sd-${r.team}`}
                    pinned={r === standingsPinnedRow}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {previewMatches.length > 0 && (
        <TodayPreview
          matches={previewMatches.slice(
            previewPage * PREVIEW_PER_PAGE,
            (previewPage + 1) * PREVIEW_PER_PAGE,
          )}
          active={previewing}
          language={language}
          // The lane's matches carry its short tag ("NL"); the poster spells
          // the competition out.
          titles={lane ? { [lane.label]: lane.title } : {}}
        />
      )}
      </div>

      {/* ROW 3 — European campaign (config `conference`) */}
      {c.conference && (
        <ConferenceLeague
          config={c.conference}
          barSlot={clBarSlot}
          // Prevents a duplicate bar when extraTeams already covers this match.
          skipMatchIds={extraBars.map((b) => b.match.id)}
        />
      )}
    </div>
  );
}

/**
 * One club card in the standings strip: crest + name, points top-right, rank
 * watermarked behind.
 */
function ClubCard({
  row,
  pinned = false,
}: {
  row: {
    rank: number;
    team: string;
    badge: string | null;
    points: number;
  };
  pinned?: boolean;
}) {
  return (
    <div className={`wcm-club${pinned ? " wcm-club-pinned" : ""}`}>
      <span className={`wcm-club-rank wcm-club-rank-${rankTier(row.rank)}`}>
        {row.rank}
      </span>
      <div className="wcm-club-id">
        {row.badge ? (
          <img
            className="wcm-club-badge"
            src={row.badge}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className="wcm-club-badge" />
        )}
        <span className="wcm-club-name">{translateTeamName(row.team)}</span>
      </div>
      <span className="wcm-club-pts">
        {row.points}
        <span className="wcm-club-unit">p</span>
      </span>
    </div>
  );
}

/**
 * One view of the rotating row: caption plus strip. Stays mounted; only
 * `active` flips (see .wcm-view in styles/modules/football/match-strip.css).
 */
function RotateView({
  label,
  active,
  children,
}: {
  label: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`wcm-view${active ? " wcm-view-active" : ""}`}
      aria-hidden={!active}
    >
      <div className="wcm-row-label">{label}</div>
      {children}
    </div>
  );
}

/**
 * Today's kickoffs, big — a match-day poster for each: the two sides' names
 * large, each flag (or club crest) in a diamond, the kickoff on a blue tag.
 * Up to three side by side, over both rows for its turn of the rotation
 * (config `todayPreview`). Stays mounted; only `active` flips, so the swap
 * is a crossfade like the rows' own.
 */
function TodayPreview({
  matches,
  active,
  language,
  titles,
}: {
  matches: WCMatch[];
  active: boolean;
  language: string;
  /** Competition names by short tag, e.g. { NL: "NATIONS LEAGUE" }. */
  titles: Record<string, string>;
}) {
  return (
    <div
      className={`wcm-preview${active ? " wcm-preview-active" : ""}`}
      aria-hidden={!active}
    >
      <div className="wcm-row-label">{VIEW_LABELS.preview}</div>
      <div className="wcm-preview-cards">
        {matches.map((m) => (
          <PreviewCard
            key={`pv-${m.id}`}
            match={m}
            language={language}
            title={m.competition ? titles[m.competition] : undefined}
          />
        ))}
      </div>
    </div>
  );
}

/** A team's name sized to fit the middle of a preview card: big for
 *  "ITALIA", smaller for "BOSNIA-HERCEGOVINA". */
function previewNameStyle(name: string): React.CSSProperties {
  const px = Math.max(14, Math.min(30, 196 / (name.length * 0.78)));
  return { fontSize: `${Math.round(px)}px` };
}

function PreviewCard({
  match,
  language,
  title,
}: {
  match: WCMatch;
  language: string;
  /** The competition spelled out, under the names beside its badge. */
  title?: string;
}) {
  const when = topLabel(match, language).text;
  const home = translateTeamName(match.homeTeam);
  const away = translateTeamName(match.awayTeam);
  const stage = [title, stageLabel(match)].filter(Boolean).join(" · ");
  return (
    <div
      className={`wcm-pv-card${involvesNorway(match) ? " wcm-pv-norway" : ""}`}
    >
      <div className="wcm-pv-tag">
        <span className="wcm-pv-when">
          {when.charAt(0).toUpperCase() + when.slice(1)}
        </span>
        {match.competition && (
          <span className="wcm-pv-comp">{match.competition}</span>
        )}
      </div>
      <PreviewSide
        flag={match.homeFlag}
        star={match.homeStar}
        team={match.homeTeam}
        side="home"
      />
      <div className="wcm-pv-mid">
        <div className="wcm-pv-name" style={previewNameStyle(home)}>
          {home}
        </div>
        <div className="wcm-pv-vs">vs.</div>
        <div className="wcm-pv-name" style={previewNameStyle(away)}>
          {away}
        </div>
        {(match.competitionLogo || stage) && (
          <div className="wcm-pv-meta">
            {match.competitionLogo && (
              <img
                className="wcm-pv-logo"
                src={match.competitionLogo}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            {stage && <span>{stage}</span>}
          </div>
        )}
      </div>
      <PreviewSide
        flag={match.awayFlag}
        star={match.awayStar}
        team={match.awayTeam}
        side="away"
      />
    </div>
  );
}

/** A main player's picture (see lib/playerImages), once it has been found. */
function usePlayerImage(
  name: string | undefined,
  team: string,
): PlayerImage | null {
  const [image, setImage] = useState<PlayerImage | null>(null);
  useEffect(() => {
    let live = true;
    setImage(null);
    if (name) {
      playerImage(name, team).then((found) => {
        if (live) setImage(found);
      });
    }
    return () => {
      live = false;
    };
  }, [name, team]);
  return image;
}

/** One side of a preview card, its main player (its top scorer in the
 *  competition) standing in front of its flag, as on a TV guide's match
 *  poster: his cut-out stands up from the foot of the card with a big flag
 *  diamond behind his shoulder. No cut-out: the flag on its own. */
function PreviewSide({
  flag,
  star,
  team,
  side,
}: {
  flag: string | null;
  star?: StarPlayer | null;
  team: string;
  side: "home" | "away";
}) {
  const image = usePlayerImage(star?.name, team);
  const [failed, setFailed] = useState(false);
  const shown = !!image && !failed && !!star;
  const kind = shown ? " wcm-pv-has-cutout" : "";
  return (
    <div className={`wcm-pv-side wcm-pv-${side}${kind}`}>
      <PreviewDiamond src={flag} />
      {shown && (
        <>
          <img
            className="wcm-pv-player"
            src={image.src}
            alt=""
            onError={() => setFailed(true)}
          />
          <span className="wcm-pv-player-name">
            {star.short}
            {star.goals > 0 && (
              <span className="wcm-pv-player-goals"> · {star.goals} mål</span>
            )}
          </span>
        </>
      )}
    </div>
  );
}

/** A flag in a diamond, upright inside it and filling it edge to edge —
 *  ESPN's country flags sit in a dark frame on a square, so the picture is
 *  drawn well past the diamond and the frame falls outside it. A club crest
 *  is shown whole instead, on a light diamond. */
function PreviewDiamond({ src }: { src: string | null }) {
  const flag = !!src && /\/countries\//.test(src);
  return (
    <div className={`wcm-pv-diamond${flag ? "" : " wcm-pv-crest"}`}>
      {src && <img src={src} alt="" loading="lazy" />}
    </div>
  );
}

function MatchCard({
  match,
  language,
  crest = false,
  weekHighlight = false,
  highlightSoon = false,
  highlightRecent = false,
  highlightOlder = false,
  showScorers = false,
}: {
  match: WCMatch;
  language: string;
  /** Square club crests (contained) instead of rectangular country flags. */
  crest?: boolean;
  weekHighlight?: boolean;
  highlightSoon?: boolean;
  highlightRecent?: boolean;
  highlightOlder?: boolean;
  /** A line under each side that scored: the scorers and their minutes. */
  showScorers?: boolean;
}) {
  const top = topLabel(match, language);
  const thisWeek =
    weekHighlight && match.state === "upcoming" && isThisWeek(match);
  const norway = involvesNorway(match);
  const className = [
    "wcm-card",
    `wcm-${match.state}`,
    thisWeek && "wcm-thisweek",
    norway && "wcm-norway",
    // Merged from another competition: badge + longer round line, wider card.
    (match.competition || match.competitionLogo) && "wcm-multi",
    highlightSoon && "wcm-soon",
    highlightRecent && "wcm-recent",
    highlightOlder && "wcm-older",
  ]
    .filter(Boolean)
    .join(" ");
  // Finished: emphasise the winner, recede the loser. A level score is decided
  // by the shootout tally.
  const decided =
    match.state === "finished" &&
    match.homeScore != null &&
    match.awayScore != null;
  const homeWon =
    decided &&
    (match.homeScore! > match.awayScore! ||
      (match.homeScore! === match.awayScore! &&
        (match.homeShootout ?? 0) > (match.awayShootout ?? 0)));
  const awayWon =
    decided &&
    (match.awayScore! > match.homeScore! ||
      (match.awayScore! === match.homeScore! &&
        (match.awayShootout ?? 0) > (match.homeShootout ?? 0)));
  const homeResult = decided
    ? homeWon
      ? "won"
      : awayWon
        ? "lost"
        : null
    : null;
  const awayResult = decided
    ? awayWon
      ? "won"
      : homeWon
        ? "lost"
        : null
    : null;
  return (
    <div data-match-id={match.id} className={className}>
      {(highlightRecent || highlightOlder) && (
        <span className="wcm-slutt">SLUTT</span>
      )}
      {/* Competition badge as a faint watermark across the card */}
      {(match.competition || match.competitionLogo) &&
        (match.competitionLogo ? (
          <img
            className="wcm-comp-mark"
            src={match.competitionLogo}
            alt=""
            aria-hidden="true"
            onError={(e) => {
              // No badge to print: fall back to the short tag.
              e.currentTarget.replaceWith(
                Object.assign(document.createElement("span"), {
                  className: "wcm-comp-tag",
                  textContent: match.competition ?? "",
                }),
              );
            }}
          />
        ) : (
          <span className="wcm-comp-tag">{match.competition}</span>
        ))}
      {norway && <VikingHat />}
      {norway && (
        <img
          className="wcm-haaland"
          src="/haaland.png"
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="wcm-card-body">
        {highlightSoon && <div className="wcm-avspark">AVSPARK</div>}
        <div className="wcm-top xsmall">
          {top.live && <span className="wcm-live-dot" />}
          <span className={top.live ? "bright" : "dimmed"}>{top.text}</span>
        </div>
        <div className="wcm-stage xsmall dimmed">{stageLabel(match)}</div>
        <TeamLine
          name={match.homeTeam}
          flag={match.homeFlag}
          score={match.homeScore}
          shootout={match.homeShootout}
          state={match.state}
          result={homeResult}
          reds={match.homeReds}
          crest={crest}
        />
        {showScorers && (
          <CardScorers goals={match.goals} side="home" crest={crest} />
        )}
        <TeamLine
          name={match.awayTeam}
          flag={match.awayFlag}
          score={match.awayScore}
          shootout={match.awayShootout}
          state={match.state}
          result={awayResult}
          reds={match.awayReds}
          crest={crest}
        />
        {showScorers && (
          <CardScorers goals={match.goals} side="away" crest={crest} />
        )}
      </div>
    </div>
  );
}

function TeamLine({
  name,
  flag,
  score,
  shootout,
  state,
  result,
  reds,
  crest = false,
}: {
  name: string;
  flag: string | null;
  score: number | null;
  /** Penalty-shootout goals (knockout tie decided on pens); else null. */
  shootout?: number | null;
  state: WCMatch["state"];
  /** Finished-match outcome for this side: highlights winner / dims loser. */
  result?: "won" | "lost" | null;
  /** Dismissals for this side. A red card is what explains a scoreline, so it
   *  sits on the team that got it rather than on the card as a whole — "who
   *  went down to ten" is the half worth reading. 0 means none AND means the
   *  feed carried no discipline data, so nothing is drawn either way. */
  reds?: number;
  /** Square club crest (contained) instead of a rectangular country flag. */
  crest?: boolean;
}) {
  const flagCls = `wcm-flag${crest ? " wcm-flag-crest" : ""}`;
  // Only once there is something to explain: never on a fixture.
  const dismissals = state === "upcoming" ? 0 : (reds ?? 0);
  return (
    <div
      className={`wcm-team${result ? ` wcm-team-${result}` : ""}`}
      title={name}
    >
      {flag ? (
        <img className={flagCls} src={flag} alt="" loading="lazy" />
      ) : (
        <span className={flagCls} />
      )}
      <span className="wcm-team-name">{translateTeamName(name)}</span>
      {dismissals > 0 && (
        <span
          className="wcm-team-reds"
          title={`${dismissals} rødt kort`}
          aria-label={`${dismissals} rødt kort`}
        >
          <span className="wcm-team-red-card" />
          {dismissals > 1 && (
            <span className="wcm-team-red-count">×{dismissals}</span>
          )}
        </span>
      )}
      <span className="wcm-score">
        {state === "upcoming" || score === null ? "" : score}
        {state !== "upcoming" && shootout != null && (
          <span className="wcm-pens"> ({shootout})</span>
        )}
      </span>
    </div>
  );
}

/** True if the match kicks off before this week ends (Norway, Mon–Sun). */
function isThisWeek(m: WCMatch): boolean {
  if (!m.kickoff) return false;
  const kickoff = momentInZone(OSLO, new Date(m.kickoff));
  const endOfWeek = momentInZone(OSLO).endOf("isoWeek");
  return kickoff.isSameOrBefore(endOfWeek);
}

/** Upcoming match kicking off before 07:00 tomorrow (Norway time). */
function kicksOffByTomorrowMorning(m: WCMatch): boolean {
  if (m.state !== "upcoming" || !m.kickoff) return false;
  const kickoff = momentInZone(OSLO, new Date(m.kickoff));
  const deadline = momentInZone(OSLO)
    .add(1, "day")
    .startOf("day")
    .add(7, "hours");
  return kickoff.isSameOrBefore(deadline);
}

/** Finished match played today, up to 07:00 tomorrow; highlights row 2. */
function playedTodayOrEarlyTomorrow(m: WCMatch): boolean {
  if (m.state !== "finished" || !m.kickoff) return false;
  const kickoff = momentInZone(OSLO, new Date(m.kickoff));
  const startOfToday = momentInZone(OSLO).startOf("day");
  const start = startOfToday.clone(); // today 00:00
  const end = startOfToday.clone().add(1, "day").add(7, "hours"); // tomorrow 07:00
  return kickoff.isSameOrAfter(start) && kickoff.isBefore(end);
}

/** A "Nylig spilt" card. Today's results read bright, older ones recede — the
 *  same either side of the split between the still cards and the scroll. */
function PlayedCard({
  match,
  language,
  crest,
  scorers = false,
}: {
  match: WCMatch;
  language: string;
  crest: boolean;
  /** Who scored, under each side. Only the held cards have the width. */
  scorers?: boolean;
}) {
  const recent = playedTodayOrEarlyTomorrow(match);
  return (
    <MatchCard
      match={match}
      language={language}
      crest={crest}
      highlightRecent={recent}
      highlightOlder={!recent}
      showScorers={scorers}
    />
  );
}

/** One side's scorers under its team line, as the scoreboard reads them:
 *  "Esposito 26', 75' (str.) · Frattesi 63'". Nothing when the side did not
 *  score, so a card only grows by the lines it needs. One line, cut with an
 *  ellipsis if a side ran up a cricket score. */
function CardScorers({
  goals,
  side,
  crest,
}: {
  goals: GoalEvent[];
  side: "home" | "away";
  /** Indent past a square crest rather than a flag. */
  crest: boolean;
}) {
  const lines = scorerLines(goals, side);
  if (lines.length === 0) return null;
  const text = lines.map((l) => `${l.name} ${l.times}`).join(" · ");
  return (
    <div
      className={`wcm-card-goals${crest ? " wcm-card-goals-crest" : ""}`}
      title={text}
    >
      {lines.map((l, i) => (
        <span key={l.name} className="wcm-card-goal">
          {i > 0 && <span className="wcm-card-goal-sep"> · </span>}
          <span className="wcm-card-goal-name">{l.name}</span>{" "}
          <span className="wcm-card-goal-time">{l.times}</span>
        </span>
      ))}
    </div>
  );
}

/** True if either team is Norway. */
function involvesNorway(m: WCMatch): boolean {
  return (
    m.homeTeam.toLowerCase() === "norway" ||
    m.awayTeam.toLowerCase() === "norway"
  );
}

/** A small horned Viking helmet, pinned to a card's top-right corner. */
function VikingHat() {
  return (
    <svg className="wcm-viking" viewBox="0 0 28 20" aria-hidden="true">
      {/* horns */}
      <path
        d="M7 13 C2 12 0 7 1.5 2 C4 5 6 9 9 12 Z"
        fill="#efe7d3"
        stroke="#cdbf9e"
        strokeWidth="0.5"
      />
      <path
        d="M21 13 C26 12 28 7 26.5 2 C24 5 22 9 19 12 Z"
        fill="#efe7d3"
        stroke="#cdbf9e"
        strokeWidth="0.5"
      />
      {/* helmet dome + band + center ridge */}
      <path d="M6 14 a8 8 0 0 1 16 0 Z" fill="#8f9aa6" />
      <rect x="5" y="13.2" width="18" height="2.8" rx="1.2" fill="#6f7a86" />
      <rect x="13.2" y="6.5" width="1.6" height="7" rx="0.8" fill="#b9c2cc" />
    </svg>
  );
}

/**
 * Minutes played for a live match: ESPN's figure if it has one, else estimated
 * from wall-clock time since kickoff. Capped at 130'; null when unknown.
 */
function liveMinutes(m: WCMatch): number | null {
  if (m.elapsed != null && m.elapsed > 0) return Math.min(m.elapsed, 130);
  if (!m.kickoff) return null;
  const diffMs = Date.now() - new Date(m.kickoff).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 0) return null;
  return Math.min(mins + 1, 130); // +1 so kickoff reads "1'", not "0'"
}

/**
 * The card's second line: the round, plus — for a merged-in competition — the
 * tie's aggregate ("3. kval. · 6–5 sammenlagt").
 */
function stageLabel(m: WCMatch): string {
  const round =
    m.stage === "group" && m.group
      ? `GRUPPE ${m.group}`
      : (STAGE_LABELS[m.stage] ??
        EXTRA_ROUND_LABELS[m.stage] ??
        (m.group ? `GRUPPE ${m.group}` : ""));
  if (!m.competition) return round;
  // Abbreviated: the round and the aggregate share one line.
  return [round, aggregateLabel(m.note, true)].filter(Boolean).join(" · ");
}

/** Top line: "Pågår" when live, kickoff date for results, date/time else. */
function topLabel(
  m: WCMatch,
  language: string,
): { text: string; live: boolean } {
  if (m.state === "live") {
    // ESPN gives a ready-made clock ("62'", "HT", "45'+1'"); estimate if not.
    if (m.clock) return { text: `Pågår ${m.clock}`, live: true };
    const mins = liveMinutes(m);
    return { text: mins != null ? `Pågår ${mins}'` : "Pågår", live: true };
  }
  if (!m.kickoff) return { text: "", live: false };

  const k = momentInZone(OSLO, new Date(m.kickoff)).locale(language);
  if (m.state === "finished") return { text: k.format("D. MMM"), live: false };

  const today = momentInZone(OSLO).locale(language).startOf("day");
  const dayDiff = k.clone().startOf("day").diff(today, "days");
  if (dayDiff === 0) return { text: `i dag ${k.format("HH:mm")}`, live: false };
  if (dayDiff === 1)
    return { text: `i morgen ${k.format("HH:mm")}`, live: false };
  return { text: k.format("ddd D. MMM HH:mm"), live: false };
}
