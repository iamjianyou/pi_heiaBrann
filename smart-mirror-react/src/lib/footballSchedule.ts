import { useEffect, useState } from "react";
import type { WCMatch, WorldCupMatches } from "./worldcup";

type Feed = "league" | "lane" | "extra" | "conference";

const feeds: Record<Feed, WCMatch[] | null> = {
  league: null,
  lane: null,
  extra: null,
  conference: null,
};
// Feeds are NOT cleared when their module unmounts: sleep unmounts every
// module, and dropping back to "unknown" would wake the mirror (22:00 fallback),
// remount the feeds, and put it back to sleep in a loop.
const listeners = new Set<() => void>();

export function publishFootballFeed(
  feed: Feed,
  matches: WorldCupMatches | WCMatch[] | null,
): void {
  feeds[feed] = matches
    ? Array.isArray(matches)
      ? matches
      : [...matches.live, ...matches.upcoming]
    : null;
  for (const listener of listeners) listener();
}

function overnightBounds(now: Date): { start: number; end: number } {
  const start = new Date(now);
  start.setHours(21, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  end.setHours(6, 30, 0, 0);
  // Before 06:30 we are still in the night that began yesterday evening.
  if (now.getHours() < 6 || (now.getHours() === 6 && now.getMinutes() < 30)) {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  }
  return { start: start.getTime(), end: end.getTime() };
}

function hasGameDuringOvernight(now: Date): boolean | null {
  const snapshots = Object.values(feeds);
  if (snapshots.some((matches) => matches === null)) return null;

  const { start, end } = overnightBounds(now);
  const nowMs = now.getTime();
  return snapshots.some((matches) =>
    (matches ?? []).some((match) => {
      if (match.state === "live") return true;
      if (!match.kickoff) return false;
      const kickoff = new Date(match.kickoff).getTime();
      return (
        (kickoff >= start && kickoff < end) ||
        (kickoff <= nowMs && nowMs - kickoff < 3 * 60 * 60 * 1000)
      );
    }),
  );
}

export function useFootballGameDuringOvernight(now: Date): boolean | null {
  const [, setRevision] = useState(0);
  useEffect(() => {
    const update = () => setRevision((revision) => revision + 1);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return hasGameDuringOvernight(now);
}
