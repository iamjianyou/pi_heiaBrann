import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { fetchEspnTeamSchedule } from "../lib/espn";
import LiveScoreBar from "./LiveScoreBar";
import {
  activityFromMatches,
  awaitingKickoffLabel,
  worldCupPollDelay,
  type WCMatch,
  type WorldCupMatches as MatchesData,
} from "../lib/worldcup";
import { isLowActivityActive, lowActivityPollDelay } from "../lib/lowActivity";
import { publishBrannLive } from "../lib/brannLive";
import { phaseOf, publishMatchPhase } from "../lib/matchBreak";
import { publishFootballFeed } from "../lib/footballSchedule";
import { isSameClub, translateTeamName } from "../lib/teamNames";
import { tieWinner } from "../lib/tieNote";
import type { ConferenceLeagueConfig } from "../types";

interface Props {
  config: ConferenceLeagueConfig;
  /** Element to portal the live bar into; null/omitted keeps it in place. */
  barSlot?: HTMLElement | null;
  /** Match ids whose live bar the parent already draws. */
  skipMatchIds?: string[];
}

// ESPN splits the competition into two feeds (qualifying, main); merge both.
const CONF_SLUGS = ["uefa.europa.conf_qual", "uefa.europa.conf"];

const DEFAULTS = {
  /** Empty by default: embedded in the match strip. Set for standalone use. */
  title: "",
  /** SK Brann's ESPN team id. */
  teamId: "620",
  team: "SK Brann",
  updateInterval: 30 * 1000,
  idleInterval: 30 * 60 * 1000,
  /** Hide the row once the last European match is this many days old. */
  resultsMaxAgeDays: 21,
};

// ESPN's Conference League logo (league id 20296) in both inks: the white
// "500-dark" variant for the mirror's black, the default one for the live
// bar's near-white centre chip.
const CL_LOGO_ON_DARK =
  "https://a.espncdn.com/i/leaguelogos/soccer/500-dark/20296.png";
const CL_LOGO_ON_LIGHT =
  "https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png";

// Show the live bar (and poll fast) from this long before kickoff.
const PRE_LIVE_MS = 10 * 60 * 1000;
// A match past its kickoff time and still not under way counts as waiting to
// start for this long (a kickoff can be put back hours); past it, stale.
const KICKOFF_LAG_MS = 3 * 60 * 60 * 1000;

/**
 * One compact row for a club's UEFA Conference League campaign: the live match
 * as a broadcast bar, then the matches played. Fixtures live in the panel's
 * first row, not here.
 */
export default function ConferenceLeague({
  config,
  barSlot,
  skipMatchIds,
}: Props) {
  const c = { ...DEFAULTS, ...config };
  const [data, setData] = useState<MatchesData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let running = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    publishFootballFeed("conference", null);
    const schedule = (delay: number) => {
      if (running) timer = setTimeout(load, delay);
    };
    const load = async () => {
      try {
        const d = await fetchEspnTeamSchedule(CONF_SLUGS, c.teamId);
        if (!running) return;
        setData(d);
        publishFootballFeed("conference", d);
        setFailed(false);
        // Poll fast while live, idle until shortly before the next kickoff.
        const activity = activityFromMatches(d);
        publishBrannLive("europe", activity.liveNow);
        // Half-time, so the globe can fill the pause. A match past its
        // kickoff that the feed has not moved to live yet is being played.
        publishMatchPhase(
          "europe",
          d.live.length > 0
            ? phaseOf(d.live)
            : activity.liveNow
              ? "playing"
              : "none",
        );
        const nextUpdate =
          isLowActivityActive(new Date(), d) && !activity.liveNow
            ? lowActivityPollDelay(
                new Date(),
                activity,
                c.updateInterval,
                PRE_LIVE_MS,
              )
            : worldCupPollDelay(
                activity,
                c.updateInterval,
                c.idleInterval,
                PRE_LIVE_MS,
              );
        schedule(nextUpdate);
      } catch {
        if (!running) return;
        publishFootballFeed("conference", null);
        setFailed(true);
        schedule(c.updateInterval);
      }
    };
    load();
    return () => {
      running = false;
      if (timer) clearTimeout(timer);
      publishMatchPhase("europe", "none");
    };
  }, [c.teamId, c.updateInterval, c.idleInterval]);

  const view = data ? buildView(data, c.team, c.resultsMaxAgeDays) : null;
  // Bars the parent isn't already drawing.
  const ownBars = view
    ? view.liveBars.filter(({ match }) => !skipMatchIds?.includes(match.id))
    : [];

  // Tick every second while a match is live so the bar's clock stays right.
  const [, setClockTick] = useState(0);
  const nearMatch = !!view && view.liveBars.length > 0;
  useEffect(() => {
    if (!nearMatch) return;
    const t = setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [nearMatch]);

  const rootStyle = c.accent
    ? ({ "--wcm-accent": c.accent } as CSSProperties)
    : undefined;

  if (!view) {
    // Nothing to show yet — stay silent unless the feed actually failed.
    if (!failed) return null;
    return (
      <div className="wcm wcm-league cl" style={rootStyle}>
        {c.title && <ClTitle title={c.title} />}
        <div className="wcm-status dimmed small">Kamper utilgjengelige</div>
      </div>
    );
  }
  if (view.stale) return null;
  // No live match and nothing to report — take no space.
  if (ownBars.length === 0 && !view.waiting) return null;

  const liveBars =
    ownBars.length > 0 ? (
      // Accent rides on the bar: portalled out, it no longer inherits it.
      <div className="wcm-livebars cl-livebars" style={rootStyle}>
        {ownBars.map(({ match, soon }) => (
          <LiveScoreBar
            key={match.id}
            match={match}
            soon={soon}
            centerIcon={c.centerIcon ?? CL_LOGO_ON_LIGHT}
            crest
          />
        ))}
      </div>
    ) : null;

  return (
    <>
      {barSlot && liveBars ? createPortal(liveBars, barSlot) : null}
      {/* Between rounds the caption line is the whole row. */}
      {view.waiting && (
        <div className="wcm wcm-league cl" style={rootStyle}>
          {c.title && <ClTitle title={c.title} />}
          {!barSlot && liveBars}
          <div className="wcm-row-label cl-label">
            <img
              className="cl-label-logo"
              src={CL_LOGO_ON_DARK}
              alt=""
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            {c.label ?? `${translateTeamName(c.team)} i Conference League`}
            <span className="cl-wait">{view.waiting}</span>
          </div>
        </div>
      )}
      {!barSlot && !view.waiting && liveBars}
    </>
  );
}

/** What the row shows; `next` only decides `waiting`/`stale`. */
interface RowView {
  liveBars: { match: WCMatch; soon: boolean }[];
  next: WCMatch | null;
  played: WCMatch[];
  /** Stand-in for the next-match card when no fixture is scheduled yet. */
  waiting: string | null;
  /** Campaign over: nothing scheduled and the last match is long past. */
  stale: boolean;
}

function buildView(
  data: MatchesData,
  team: string,
  maxAgeDays: number,
): RowView {
  const now = Date.now();
  // Past kickoff time but not yet called under way (ESPN lags a moment, or
  // the kickoff was put back) — within the lag window only.
  const pending = data.upcoming.filter((m) => {
    if (!m.kickoff) return false;
    const k = new Date(m.kickoff).getTime();
    return k <= now && now - k < KICKOFF_LAG_MS;
  });
  const future = data.upcoming.filter(
    (m) => m.kickoff && new Date(m.kickoff).getTime() > now,
  );
  const liveBars: RowView["liveBars"] = [
    ...data.live.map((m) => ({ match: m, soon: false })),
    // "Avspark", then "Forsinket" — never a minute counted from the
    // timetable, which runs ahead of the match when the kickoff is late.
    ...pending.map((m) => ({
      match: { ...m, clock: awaitingKickoffLabel(m.kickoff, now) },
      soon: true,
    })),
  ];
  if (liveBars.length === 0) {
    // Pre-live: only inside the 10-minute window before kickoff.
    for (const m of future) {
      if (new Date(m.kickoff!).getTime() <= now + PRE_LIVE_MS) {
        liveBars.push({ match: { ...m, clock: "Kommer snart" }, soon: true });
      }
    }
  }

  const next = future[0] ?? null;
  const latest = data.finished[0] ?? null;
  const stale =
    !next &&
    liveBars.length === 0 &&
    (!latest ||
      !latest.kickoff ||
      now - new Date(latest.kickoff).getTime() > maxAgeDays * 86_400_000);

  // Between rounds: no opponent drawn yet, or the club is out.
  const tieWon = latest ? tieWinner(latest.note) : null;
  const waiting =
    !next && liveBars.length === 0
      ? tieWon
        ? isSameClub(tieWon, team)
          ? "Videre – venter på trekning"
          : "Ute av turneringen"
        : "Neste kamp ikke satt ennå"
      : null;

  return {
    liveBars,
    next,
    played: data.finished,
    waiting,
    stale,
  };
}

/** Panel title with the competition logo after it (standalone use). */
function ClTitle({ title }: { title: string }) {
  return (
    <div className="wcm-title bright small">
      {title}
      <img
        className="wcm-title-trophy"
        src={CL_LOGO_ON_DARK}
        alt=""
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
    </div>
  );
}

