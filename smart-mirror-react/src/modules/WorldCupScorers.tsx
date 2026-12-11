import { useEffect, useState } from "react";
import { fetchEspnScorers } from "../lib/espn";
import type { Scorer } from "../lib/worldcup";
import type { WorldCupScorersConfig } from "../types";

interface Props {
  config: WorldCupScorersConfig;
  /** Stays mounted (so it doesn't re-fetch) but renders nothing when false. */
  active?: boolean;
}

const DEFAULTS = {
  title: "Toppscorere",
  count: 10,
  updateInterval: 10 * 60 * 1000, // scorers change slowly
};

/**
 * A World Cup top-scorers row: a card per scorer with headshot, flag, goals and
 * assists. Data from ESPN's core leaders API.
 */
export default function WorldCupScorers({ config, active = true }: Props) {
  const c = { ...DEFAULTS, ...config };
  const [scorers, setScorers] = useState<Scorer[]>([]);

  useEffect(() => {
    let isActive = true;
    const load = async () => {
      try {
        const s = await fetchEspnScorers(c.count);
        if (isActive) setScorers(s);
      } catch {
        /* keep last */
      }
    };
    load();
    const t = setInterval(load, c.updateInterval);
    return () => {
      isActive = false;
      clearInterval(t);
    };
  }, [c.count, c.updateInterval]);

  const list = scorers.slice(0, c.count);
  if (!active || list.length === 0) return null;

  return (
    <div className="wcs">
      <div className="wcm-row-label wcm-row-label-indent">{c.title}</div>
      <div className="wcs-strip">
        {list.map((s, i) => (
          <div className="wcs-card" key={i}>
            <span className="wcs-rank">{i + 1}</span>
            <div className="wcs-photo-wrap">
              {/* Initial shows through if the headshot is missing or fails. */}
              <span className="wcs-initial">{s.name.charAt(0)}</span>
              {s.image && (
                <img
                  className={`wcs-photo${s.image.includes("wikimedia") ? " wcs-photo-wiki" : ""}`}
                  src={s.image}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}
            </div>
            <div className="wcs-info">
              {s.flag ? (
                <img className="wcs-flag" src={s.flag} alt="" loading="lazy" />
              ) : (
                <span className="wcs-flag" />
              )}
              <span className="wcs-name">{s.name}</span>
            </div>
            <div className="wcs-stats">
              <span className="wcs-stat wcs-goals">
                <b>{s.goals}</b> mål
              </span>
              <span className="wcs-stat wcs-assists">
                <b>{s.assists}</b> assist
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
