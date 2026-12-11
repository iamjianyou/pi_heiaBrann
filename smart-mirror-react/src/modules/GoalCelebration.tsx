import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { translateTeamName } from "../lib/teamNames";
import {
  shortPlayerName,
  type WorldCupMatches as MatchesData,
} from "../lib/worldcup";

/**
 * Shows a full-screen "MÅL for {team}" celebration when a live score goes up
 * between polls, with the scorer and minute when the feed names them. Finds
 * the scoring card by `data-match-id`.
 */
export default function GoalCelebration({ matches }: { matches: MatchesData }) {
  // The scoring team + a sequence key so each new goal restarts the animation.
  const [goal, setGoal] = useState<{
    id: string;
    team: string;
    flag: string | null;
    scorer: string | null;
    key: number;
  } | null>(null);
  const prevScore = useRef<Map<string, { h: number; a: number }>>(new Map());
  const goalSeq = useRef(0);

  // Compare each poll's live scores to the last; the first poll only seeds
  // the baseline, so a match already in progress at startup won't fire.
  useEffect(() => {
    const next = new Map<string, { h: number; a: number }>();
    let scored: {
      id: string;
      team: string;
      flag: string | null;
      scorer: string | null;
    } | null = null;
    // The side's latest goal, as "De Bruyne 27'" — if the feed has it yet.
    const latest = (m: MatchesData["live"][number], side: "home" | "away") => {
      const g = [...m.goals].reverse().find((x) => x.side === side);
      if (!g?.scorer) return null;
      return `${shortPlayerName(g.scorer)} ${g.clock}`.trim();
    };
    for (const m of matches.live) {
      const h = m.homeScore ?? 0;
      const a = m.awayScore ?? 0;
      next.set(m.id, { h, a });
      const prev = prevScore.current.get(m.id);
      if (prev) {
        if (h > prev.h) {
          scored = {
            id: m.id,
            team: m.homeTeam,
            flag: m.homeFlag,
            scorer: latest(m, "home"),
          };
        } else if (a > prev.a) {
          scored = {
            id: m.id,
            team: m.awayTeam,
            flag: m.awayFlag,
            scorer: latest(m, "away"),
          };
        }
      }
    }
    prevScore.current = next;
    if (scored) {
      goalSeq.current += 1;
      setGoal({ ...scored, key: goalSeq.current });
    }
  }, [matches]);

  if (!goal) return null;
  return (
    <GoalBanner
      key={goal.key}
      matchId={goal.id}
      team={translateTeamName(goal.team)}
      flag={goal.flag}
      scorer={goal.scorer}
      onDone={() => setGoal(null)}
    />
  );
}

/**
 * The banner: one CSS animation zooming from the scoring card to full screen.
 * onDone fires when it ends.
 */
function GoalBanner({
  matchId,
  team,
  flag,
  scorer,
  onDone,
}: {
  matchId: string;
  team: string;
  flag: string | null;
  scorer: string | null;
  onDone: () => void;
}) {
  const textRef = useRef<HTMLDivElement>(null);

  // Anchor the animation's start point to the scoring match's centre.
  useLayoutEffect(() => {
    const el = textRef.current;
    const card = document.querySelector<HTMLElement>(
      `[data-match-id="${matchId}"]`,
    );
    if (!el || !card) return;
    const r = card.getBoundingClientRect();
    el.style.setProperty("--gx", `${r.left + r.width / 2 - window.innerWidth / 2}px`);
    el.style.setProperty("--gy", `${r.top + r.height / 2 - window.innerHeight / 2}px`);
  }, [matchId]);

  return (
    <div className="wcm-goal-overlay" aria-hidden="true">
      <div className="wcm-goal-backdrop" />
      <div ref={textRef} className="wcm-goal-text" onAnimationEnd={onDone}>
        <span
          className={`wcm-goal-mal${flag ? " wcm-goal-flag" : ""}`}
          style={flag ? { backgroundImage: `url(${flag})` } : undefined}
        >
          MÅL
        </span>
        <span className="wcm-goal-for">for {team}</span>
        {scorer && <span className="wcm-goal-scorer">{scorer}</span>}
      </div>
    </div>
  );
}
