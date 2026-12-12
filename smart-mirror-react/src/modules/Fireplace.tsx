import { useEffect, useRef, useState } from "react";
import type { FireplaceConfig } from "../types";

/** A clip that will not load is tried again after this long. */
const RETRY_MS = 60_000;

/**
 * A fire (peis) over the whole screen: a short video file playing without
 * sound, round and round. `SHOW: "fireplace"` in config/switches.ts puts it
 * on the mirror by itself.
 *
 * A plain video file rather than YouTube: YouTube's embedded player asks
 * the mirror to sign in to prove it is not a bot, and never plays. A clip of
 * a few MB is fetched once and then loops from memory, and at 720p the Pi 3
 * decodes it without hardware help.
 *
 * It fades in from black once it plays. If the clip cannot be fetched the
 * screen stays black and it is tried again a minute later.
 */
export default function Fireplace({ config }: { config: FireplaceConfig }) {
  const { src } = config;
  const [on, setOn] = useState(false);
  // A fresh <video> each time this moves on.
  const [attempt, setAttempt] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(retry.current), []);

  const failed = () => {
    setOn(false);
    clearTimeout(retry.current);
    retry.current = setTimeout(() => setAttempt((a) => a + 1), RETRY_MS);
  };

  return (
    <div className="fireplace" aria-hidden="true">
      <video
        key={`${src}#${attempt}`}
        className={`fireplace-video${on ? " is-on" : ""}`}
        src={src}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        onPlaying={() => setOn(true)}
        onError={failed}
      />
    </div>
  );
}
