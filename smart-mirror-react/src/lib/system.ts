// Host (Raspberry Pi) health, served by the /api/system Vite middleware — see
// vite/systemStats.ts. Available whenever the mirror runs on the Vite dev server
// (the normal deployment); on a packaged build the endpoint is absent and the
// SystemInfo module simply renders nothing.

export interface SystemStats {
  /** CPU temperature in °C, or null when unavailable (non-Pi hosts). */
  tempC: number | null;
  /** CPU usage 0–100 over the last poll interval, or null on the first read. */
  cpuPct: number | null;
  /** Load average [1, 5, 15] minutes. */
  load: number[];
  cores: number;
  memUsedMB: number;
  memTotalMB: number;
  memPct: number;
  uptimeSec: number;
  hostname: string;
  platform: string;
}

export async function fetchSystemStats(): Promise<SystemStats> {
  const res = await fetch("/api/system", { cache: "no-store" });
  if (!res.ok) throw new Error(`system HTTP ${res.status}`);
  return (await res.json()) as SystemStats;
}
