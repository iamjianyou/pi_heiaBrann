// Is the football being followed in a break — half-time — right now? A tiny
// store like brannLive: the match feeds publish what their polls saw, and the
// globe takes the background for the pause and hands it back for the second
// half.
import { useEffect, useState } from "react";
import type { WCMatch } from "./worldcup";

/** The feeds that follow a match live, published separately: Brann in the
 *  league and in Europe, and the pinned side of the competition lane. */
type Source = "league" | "europe" | "lane";

/** What a feed's followed matches are doing: none on, at least one being
 *  played, or every one of them paused. */
export type MatchPhase = "none" | "playing" | "break";

const phases: Record<Source, MatchPhase> = {
  league: "none",
  europe: "none",
  lane: "none",
};
const listeners = new Set<(onBreak: boolean) => void>();

// A break only while nothing followed is being played: Norway at half-time
// while Brann are mid-half is still a match on.
const onBreak = () => {
  const all = Object.values(phases);
  return all.includes("break") && !all.includes("playing");
};

/** True while a live match is paused between halves — half-time, or the
 *  break before extra time — read from the feed's clock ("HT"). */
export function isMatchBreak(m: WCMatch): boolean {
  if (m.state !== "live") return false;
  return /\bHT\b|\bPAUSE\b|half-?time/i.test((m.clock ?? "").trim());
}

/** The phase of the followed matches on now (live, or kicked off by the clock
 *  while the feed still lists them as upcoming). */
export function phaseOf(onNow: WCMatch[]): MatchPhase {
  if (onNow.length === 0) return "none";
  return onNow.every(isMatchBreak) ? "break" : "playing";
}

/**
 * Report what a feed's latest poll saw — including the polls that see nothing,
 * since dropping back to "none" is how the end of a match is noticed.
 */
export function publishMatchPhase(source: Source, phase: MatchPhase): void {
  if (phases[source] === phase) return;
  const before = onBreak();
  phases[source] = phase;
  const after = onBreak();
  if (before !== after) for (const listener of listeners) listener(after);
}

/** Whether the followed football is in a break, plus updates. Fires
 *  immediately so a late subscriber isn't blind to a pause under way. */
export function useMatchBreak(): boolean {
  const [paused, setPaused] = useState(onBreak);
  useEffect(() => {
    listeners.add(setPaused);
    setPaused(onBreak());
    return () => {
      listeners.delete(setPaused);
    };
  }, []);
  return paused;
}
