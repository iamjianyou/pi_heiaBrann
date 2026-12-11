import os from "node:os";
import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

// GET /api/system — host stats for the SystemInfo module. Read from the Pi the
// dev server runs on; non-Pi hosts report tempC: null.
export function systemStatsPlugin(): Plugin {
  // Last CPU snapshot: usage is averaged since the previous request.
  // The first call returns null.
  let prevCpu: { idle: number; total: number } | null = null;
  const snapshot = () => {
    let idle = 0;
    let total = 0;
    for (const c of os.cpus()) {
      for (const v of Object.values(c.times)) total += v;
      idle += c.times.idle;
    }
    return { idle, total };
  };
  const cpuPct = (): number | null => {
    const cur = snapshot();
    const prev = prevCpu;
    prevCpu = cur;
    if (!prev) return null;
    const idleDiff = cur.idle - prev.idle;
    const totalDiff = cur.total - prev.total;
    if (totalDiff <= 0) return null;
    return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
  };
  const readTempC = async (): Promise<number | null> => {
    try {
      const raw = await readFile("/sys/class/thermal/thermal_zone0/temp", "utf8");
      const milli = Number.parseInt(raw.trim(), 10);
      if (Number.isFinite(milli)) return Math.round(milli / 100) / 10; // 1 decimal °C
    } catch {
      /* not a Pi (or no thermal zone) — temp unavailable */
    }
    return null;
  };
  // MemAvailable counts reclaimable cache; os.freemem() reads misleadingly
  // low on Linux.
  const readMem = async () => {
    const total = os.totalmem();
    try {
      const info = await readFile("/proc/meminfo", "utf8");
      const avail = /MemAvailable:\s+(\d+)\s*kB/.exec(info);
      if (avail) {
        const availBytes = Number(avail[1]) * 1024;
        return { total, used: Math.max(0, total - availBytes) };
      }
    } catch {
      /* not Linux — fall back to os.freemem() */
    }
    return { total, used: total - os.freemem() };
  };

  return {
    name: "system-stats",
    configureServer(server) {
      server.middlewares.use("/api/system", async (_req, res) => {
        try {
          const [tempC, mem] = await Promise.all([readTempC(), readMem()]);
          const body = JSON.stringify({
            tempC,
            cpuPct: cpuPct(),
            load: os.loadavg(),
            cores: os.cpus().length,
            memUsedMB: Math.round(mem.used / 1048576),
            memTotalMB: Math.round(mem.total / 1048576),
            memPct: Math.round((mem.used / mem.total) * 100),
            uptimeSec: Math.round(os.uptime()),
            hostname: os.hostname(),
            platform: os.platform(),
          });
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(body);
        } catch {
          res.statusCode = 500;
          res.end("{}");
        }
      });
    },
  };
}
