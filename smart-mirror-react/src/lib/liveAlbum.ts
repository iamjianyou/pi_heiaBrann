// "Put this album on the background — there's a match on."
//
// Same idea as brannLive.ts, one step more general: that store answers a
// yes/no about one club and the background knows which folder that means, so
// a second club, or a second competition, would need a second store and
// another hardcoded folder. This one carries the ALBUM NAME instead, so who
// triggers it and what gets shown are both the caller's business — the
// competition lane names its own folder in config, and the background just
// renders whatever it is handed.
import { useEffect, useState } from "react";

let current: string | null = null;
const listeners = new Set<(album: string | null) => void>();

/**
 * Name the album to show, or null to hand the rotation back. Publish on every
 * poll, including the ones that see nothing: dropping back to null is how the
 * end of a match is noticed.
 */
export function publishLiveAlbum(album: string | null): void {
  if (current === album) return;
  current = album;
  for (const listener of listeners) listener(current);
}

/** The album on air, plus updates. Fires immediately so a late subscriber
 *  isn't blind to a match that is already under way. */
export function useLiveAlbum(): string | null {
  const [album, setAlbum] = useState(current);
  useEffect(() => {
    listeners.add(setAlbum);
    setAlbum(current);
    return () => {
      listeners.delete(setAlbum);
    };
  }, []);
  return album;
}
