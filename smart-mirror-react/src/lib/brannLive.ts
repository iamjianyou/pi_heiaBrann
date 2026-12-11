// Is the followed club playing right now? A tiny store rather than a second
// ESPN poller: the match rows publish what their poll saw, subscribers (the
// background, which swaps photo album for the match) are handed it.
import { useEffect, useState } from "react";

/** The two competitions a club's matches can turn up in, published separately. */
type Source = "league" | "europe";

const playing: Record<Source, boolean> = { league: false, europe: false };
const listeners = new Set<(live: boolean) => void>();

const anyLive = () => playing.league || playing.europe;

/**
 * Report what a competition's latest poll saw — including the polls that see
 * nothing, since dropping back to `false` is how a match ending is noticed.
 */
export function publishBrannLive(source: Source, live: boolean): void {
  if (playing[source] === live) return;
  playing[source] = live;
  const combined = anyLive();
  for (const listener of listeners) listener(combined);
}

/** Current value, plus updates. Fires immediately so a late subscriber isn't blind. */
export function useBrannLive(): boolean {
  const [live, setLive] = useState(anyLive);
  useEffect(() => {
    listeners.add(setLive);
    setLive(anyLive());
    return () => {
      listeners.delete(setLive);
    };
  }, []);
  return live;
}
