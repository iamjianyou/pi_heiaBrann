import { useEffect, useState } from "react";
import { fetchSystemStats, type SystemStats } from "../lib/system";
import type { SystemInfoConfig } from "../types";

interface Props {
  config: SystemInfoConfig;
}

const DEFAULTS = {
  title: "Raspberry Pi",
  updateInterval: 5000, // stats poll; light enough to run continuously
  showHost: true,
  warnTempC: 65, // amber above this
  hotTempC: 75, // red above this
};

/**
 * Raspberry Pi health: CPU temp and usage, memory, uptime, hostname. Reads
 * /api/system (Vite middleware); renders nothing when that isn't reachable.
 */
export default function SystemInfo({ config }: Props) {
  const c = { ...DEFAULTS, ...config };
  const [s, setS] = useState<SystemStats | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const d = await fetchSystemStats();
        if (active) setS(d);
      } catch {
        /* endpoint unavailable — keep the last good reading (or stay hidden) */
      }
    };
    load();
    const t = setInterval(load, c.updateInterval);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [c.updateInterval]);

  if (!s) return null;

  const tempClass =
    s.tempC == null
      ? ""
      : s.tempC >= c.hotTempC
        ? " si-hot"
        : s.tempC >= c.warnTempC
          ? " si-warn"
          : " si-ok";

  return (
    <div className="si">
      <div className="si-title xsmall dimmed">{c.title}</div>

      {s.tempC != null && (
        <Row
          icon="🌡️"
          label="Temp"
          value={`${s.tempC.toFixed(1)}°C`}
          pct={clampPct(s.tempC, 30, 85)}
          valueClass={tempClass}
        />
      )}
      {s.cpuPct != null && (
        <Row icon="🖥️" label="CPU" value={`${s.cpuPct}%`} pct={s.cpuPct} />
      )}
      <Row
        icon="🧠"
        label="Minne"
        value={`${s.memPct}%`}
        sub={`${fmtMB(s.memUsedMB)} / ${fmtMB(s.memTotalMB)}`}
        pct={s.memPct}
      />
      <Row icon="⏱️" label="Oppetid" value={formatUptime(s.uptimeSec)} />

      {c.showHost && (
        <div className="si-host xsmall dimmed">
          {s.hostname} · last {s.load[0].toFixed(2)}
        </div>
      )}
    </div>
  );
}

function Row({
  icon,
  label,
  value,
  sub,
  pct,
  valueClass = "",
}: {
  icon: string;
  label: string;
  value: string;
  sub?: string;
  pct?: number;
  valueClass?: string;
}) {
  return (
    <div className="si-row">
      <span className="si-icon" aria-hidden>
        {icon}
      </span>
      <span className="si-label">{label}</span>
      <span className={`si-value${valueClass}`}>
        {value}
        {sub && <span className="si-sub"> {sub}</span>}
      </span>
      {pct != null && (
        <span className="si-bar" aria-hidden>
          <span className="si-bar-fill" style={{ width: `${clamp(pct)}%` }} />
        </span>
      )}
    </div>
  );
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, n));
}

/** Map a value in [min,max] to a 0–100 bar fill (e.g. temperature). */
function clampPct(v: number, min: number, max: number): number {
  return clamp(((v - min) / (max - min)) * 100);
}

function fmtMB(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}

/** e.g. "3d 4t", "4t 12m", "12m". */
function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}t`;
  if (h > 0) return `${h}t ${m}m`;
  return `${m}m`;
}
