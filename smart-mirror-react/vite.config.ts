import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { espnProxyPlugin } from "./vite/espnProxy";
import { systemStatsPlugin } from "./vite/systemStats";

// The dev server is how the mirror runs on the Pi (npm start), so its
// plugins are part of the app: the football feeds' ESPN hop (vite/espnProxy)
// and the Pi box's readings (vite/systemStats).
// The proxies below are the rest of the outside world the browser cannot
// reach on its own.

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), espnProxyPlugin(), systemStatsPlugin()],
  // Pre-bundle the single "with-locales" moment build: separate
  // moment/locale/* imports inline private copies under esbuild and lose the
  // locale data, leaving weekday names in English.
  optimizeDeps: {
    include: ["moment/min/moment-with-locales"]
  },
  server: {
    port: 3000,
    host: true,
    proxy: {
      // TheSportsDB: the player cut-outs on a match preview
      // (lib/playerImages) — proxied so Electron doesn't block it.
      "/api-sportsdb": {
        target: "https://www.thesportsdb.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-sportsdb/, "")
      },
      // NOTE: ESPN (/api-espn) is NOT proxied here — see vite/espnProxy.ts.
      // MET Norway: proxied because it requires a descriptive User-Agent that
      // browsers cannot set, and to dodge CORS.
      "/api-met": {
        target: "https://api.met.no",
        changeOrigin: true,
        headers: {
          "User-Agent": "magic-mirror smart-mirror (github.com/iamjianyou)"
        },
        rewrite: (path) => path.replace(/^\/api-met/, "")
      }
    }
  }
});
