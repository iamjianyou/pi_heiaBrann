import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { isLowActivityWindow } from "../lib/lowActivity";
import {
  scorerTurns,
  type GoalEvent,
  type ScorerTurn,
  type WCMatch,
} from "../lib/worldcup";
import { translateTeamName } from "../lib/teamNames";

// ESPN's FIFA World Cup league logo (the official trophy graphic).
const WC_TROPHY = "https://a.espncdn.com/i/leaguelogos/soccer/500/4.png";

const STAGE_LABELS: Record<string, string> = {
  r32: "16-DEL",
  r16: "8-DEL",
  qf: "KVARTF",
  sf: "SEMIF",
  third: "BRONSE",
  final: "FINALE",
};

/** How far into the match we are, in minutes, from the clock the feed gives
 *  ("62'", "45'+2'", "HT") — else the minutes the feed counted, else the time
 *  since kickoff. Null when there is nothing to go on. */
function minutesPlayed(m: WCMatch): number | null {
  const clock = (m.clock ?? "").trim().toUpperCase();
  if (clock === "HT" || clock === "PAUSE") return 45;
  if (clock === "FT" || clock === "AET" || clock === "SLUTT") return 90;
  const digits = /^(\d+)'/.exec(clock);
  if (digits) return Number(digits[1]);
  if (m.elapsed != null && m.elapsed > 0) return m.elapsed;
  if (!m.kickoff) return null;
  const mins = Math.floor((Date.now() - new Date(m.kickoff).getTime()) / 60000);
  return mins >= 0 ? mins : null;
}

/** How long one scorer stands on the line under the bar before the next
 *  flips in, ms. The flip itself is the 0.5s of the wcm-goal-flip keyframes
 *  in styles/modules/football/live-bar.css. */
const SCORER_HOLD_MS = 4000;

/** Short competition label for the live bar: group letter, else knockout stage. */
function groupLabel(m: WCMatch): string {
  if (m.group) return `GRUPPE ${m.group}`;
  return STAGE_LABELS[m.stage] ?? "";
}

/**
 * Broadcast-style scoreline for the ongoing match: time box · home
 * flag/dot/abbr · home score · center icon · away score · away abbr/dot/flag,
 * and under it who scored and when: one line, a scorer at a time, under
 * their own side (ScorerFlip).
 * Keeps `data-match-id` so the goal celebration can anchor to it.
 */
export default function LiveScoreBar({
  match,
  soon = false,
  centerIcon,
  crest = false,
  accent,
}: {
  match: WCMatch;
  soon?: boolean;
  /** Center logo URL. Defaults to the FIFA World Cup trophy. */
  centerIcon?: string;
  /** Side images are square club crests (contained), not country flags. */
  crest?: boolean;
  /** Accent for THIS bar's score boxes; omit to inherit the panel's. */
  accent?: string;
}) {
  const custom = !!centerIcon;
  // The line under the bar fills over the 90 minutes; stoppage time and
  // extra time hold it full. Not drawn before kickoff or after the whistle.
  const played = soon ? null : minutesPlayed(match);
  const progress = played == null ? null : Math.min(100, (played / 90) * 100);
  const wrapRef = useRef<HTMLDivElement>(null);
  useSidesForScorers(wrapRef);
  return (
    <div
      ref={wrapRef}
      className="wcm-livebar-wrap"
      style={accent ? ({ "--wcm-accent": accent } as CSSProperties) : undefined}
    >
    <div className="wcm-livebar" data-match-id={match.id}>
      <div className={`wcm-livebar-time${soon ? " soon" : ""}`}>
        {/* Live dot only while the match is actually live */}
        {!soon && <span className="wcm-livebar-dot" />}
        {match.clock ?? "LIVE"}
      </div>

      <div className="wcm-livebar-side" title={translateTeamName(match.homeTeam)}>
        <Flag src={match.homeFlag} crest={crest} />
        <span className="wcm-livebar-abbr">{match.homeAbbr}</span>
        <TeamCards
          yellows={match.homeYellows}
          reds={match.homeReds}
          side="home"
        />
      </div>

      <div className="wcm-livebar-score">{match.homeScore ?? 0}</div>
      <div className={`wcm-livebar-trophy${custom ? " wcm-livebar-center-logo" : ""}`}>
        <CenterIcon src={centerIcon ?? WC_TROPHY} custom={custom} />
        {groupLabel(match) && (
          <span className="wcm-livebar-group">{groupLabel(match)}</span>
        )}
      </div>
      <div className="wcm-livebar-score">{match.awayScore ?? 0}</div>

      <div className="wcm-livebar-side" title={translateTeamName(match.awayTeam)}>
        <TeamCards
          yellows={match.awayYellows}
          reds={match.awayReds}
          side="away"
        />
        <span className="wcm-livebar-abbr">{match.awayAbbr}</span>
        <Flag src={match.awayFlag} crest={crest} />
      </div>
    </div>
    {progress != null && (
      <div
        className="wcm-livebar-progress"
        title={`${Math.round(played ?? 0)} min spilt`}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
    )}
    {match.goals.length > 0 && <ScorerFlip goals={match.goals} />}
    </div>
  );
}

/**
 * Where each side's crest (or flag) stands in the bar, for that side's
 * scorers to stand under it (ScorerFlip): how far the home crest is from the
 * bar's left edge, and the away crest from its right edge, set on the bar's
 * wrapper as --goal-home-x and --goal-away-x (styles/modules/football/
 * live-bar.css). Measured rather than set in the stylesheet, as the time box
 * before the home side changes width with the clock ("5'", "HT", "45'+2'").
 * Measured again whenever the bar changes size, which it does with it.
 */
function useSidesForScorers(wrapRef: RefObject<HTMLDivElement>) {
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const bar = wrap?.querySelector<HTMLElement>(".wcm-livebar");
    if (!wrap || !bar) return;
    // Offsets, not screen boxes, so a scale on the panel changes nothing.
    const leftInBar = (el: HTMLElement) => {
      let x = 0;
      for (let e: HTMLElement | null = el; e && e !== bar; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
      }
      return x;
    };
    const place = () => {
      const [home, away] = bar.querySelectorAll<HTMLElement>(".wcm-livebar-flag");
      if (!home || !away) return;
      wrap.style.setProperty("--goal-home-x", `${leftInBar(home)}px`);
      wrap.style.setProperty(
        "--goal-away-x",
        `${bar.offsetWidth - leftInBar(away) - away.offsetWidth}px`,
      );
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(bar);
    return () => watch.disconnect();
  }, [wrapRef]);
}

/** What tells two turns apart, and the same scorer before and after another
 *  goal of theirs. */
const turnKey = (t: ScorerTurn) => `${t.side} ${t.name} ${t.times}`;

/**
 * Who scored and when, in one line under the bar however many goals there
 * are: one scorer at a time with all their minutes — "Heggheim 2', 43'" —
 * each standing for SCORER_HOLD_MS before the next flips in over it, round
 * and round in the order of their first goals. It
 * was a line per scorer, which made the bar taller with every new name and
 * pushed the rest of the panel down.
 *
 * Each scorer stands under their own side's crest (useSidesForScorers), the
 * home side's reading on from it and the away side's ending at it, which is
 * what says whose goal it was.
 *
 * A goal going in brings its scorer up at once. With one scorer there is
 * nothing to flip, and in the quiet hours (lib/lowActivity.ts) nothing
 * flips either: the latest scorer stands.
 */
function ScorerFlip({ goals }: { goals: GoalEvent[] }) {
  const { turns, latest } = useMemo(() => scorerTurns(goals), [goals]);
  // The feed hands over a new list at every poll; this changes only when
  // what the list says does.
  const said = turns.map(turnKey).join("|");
  const [at, setAt] = useState(latest);
  // A goal (or one taken back): its scorer, now.
  useEffect(() => setAt(latest), [said, latest]);
  useEffect(() => {
    if (turns.length < 2) return;
    const id = setInterval(
      () =>
        setAt((i) =>
          isLowActivityWindow(new Date()) ? latest : (i + 1) % turns.length,
        ),
      SCORER_HOLD_MS,
    );
    return () => clearInterval(id);
  }, [turns.length, latest]);

  // The turn on show and the one it took over from, which is kept for as
  // long as it takes to flip away. Set while rendering, not in an effect,
  // so the two are never a frame apart.
  const turn = turns[at % turns.length];
  const [shown, setShown] = useState<{ turn: ScorerTurn; was: ScorerTurn | null }>({
    turn,
    was: null,
  });
  if (turnKey(shown.turn) !== turnKey(turn)) setShown({ turn, was: shown.turn });

  return (
    <div className="wcm-livebar-goals">
      {/* Keyed by what they say, so each is a new element when it changes
          and its flip starts from the beginning. */}
      {shown.was && (
        <Scorer key={`out ${turnKey(shown.was)}`} turn={shown.was} flip="out" />
      )}
      <Scorer key={`in ${turnKey(shown.turn)}`} turn={shown.turn} flip="in" />
    </div>
  );
}

/** One scorer on the line: the name, then the minute(s). */
function Scorer({ turn, flip }: { turn: ScorerTurn; flip: "in" | "out" }) {
  return (
    <span
      className={`wcm-livebar-goal wcm-livebar-goal-${turn.side} wcm-livebar-goal-${flip}`}
      aria-hidden={flip === "out"}
    >
      <span className="wcm-livebar-goal-name">{turn.name}</span>{" "}
      <span className="wcm-livebar-goal-time">{turn.times}</span>
    </span>
  );
}

/**
 * A side's cards, tucked into the bar's top edge (see .wcm-livebar-cards). One
 * card per colour plus a count, never a row. Nothing when a side has no cards.
 */
function TeamCards({
  yellows,
  reds,
  side,
}: {
  yellows: number;
  reds: number;
  side: "home" | "away";
}) {
  if (yellows <= 0 && reds <= 0) return null;
  const label = [
    yellows > 0 && `${yellows} gult kort`,
    reds > 0 && `${reds} rødt kort`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <span
      className={`wcm-livebar-cards wcm-livebar-cards-${side}`}
      title={label}
      aria-label={label}
    >
      {yellows > 0 && (
        <>
          <span className="wcm-livebar-card wcm-livebar-card-yellow" />
          {yellows > 1 && (
            <span className="wcm-livebar-card-count">×{yellows}</span>
          )}
        </>
      )}
      {reds > 0 && (
        <>
          <span className="wcm-livebar-card wcm-livebar-card-red" />
          {reds > 1 && <span className="wcm-livebar-card-count">×{reds}</span>}
        </>
      )}
    </span>
  );
}

/** Competition logo (WC trophy by default), falling back to 🏆 on error. */
function CenterIcon({ src, custom }: { src: string; custom: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="wcm-livebar-trophy-emoji">🏆</span>;
  return (
    <img
      className={`wcm-livebar-logo${custom ? " wcm-livebar-logo-league" : ""}`}
      src={src}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

function Flag({ src, crest }: { src: string | null; crest: boolean }) {
  const cls = `wcm-livebar-flag${crest ? " wcm-livebar-flag-crest" : ""}`;
  if (!src) return <span className={cls} />;
  return (
    <img
      className={cls}
      src={src}
      alt=""
      onError={(e) => {
        e.currentTarget.style.visibility = "hidden";
      }}
    />
  );
}
