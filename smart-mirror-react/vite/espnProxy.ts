import type { Plugin } from "vite";

// Proxies /api-espn/* to https://site.api.espn.com (see src/lib/espn.ts).
// Hand-rolled rather than a `server.proxy` entry: ESPN's WAF 403s Node's
// http/https client (what Vite's http-proxy uses) but accepts global fetch
// (undici). The renderer cannot call ESPN directly either, so this hop is
// required. Symptom if it regresses: Kamper/Tabell show "utilgjengelig".
const ESPN_SITE_ORIGIN = "https://site.api.espn.com";

export function espnProxyPlugin(): Plugin {
  const handle = async (
    req: { url?: string },
    res: {
      statusCode: number;
      setHeader(name: string, value: string): void;
      end(chunk?: string | Uint8Array): void;
    },
  ) => {
    // middlewares.use() strips the prefix, so req.url is the upstream path +
    // query, e.g. "/apis/v2/sports/soccer/nor.1/standings".
    const path = req.url || "/";
    try {
      const upstream = await fetch(`${ESPN_SITE_ORIGIN}${path}`, {
        // An absent/empty User-Agent is itself a 403 from this WAF, so send one.
        headers: {
          "User-Agent": "magic-mirror smart-mirror (github.com/iamjianyou)",
          Accept: "application/json",
        },
      });
      const body = await upstream.text();
      res.statusCode = upstream.status;
      res.setHeader(
        "Content-Type",
        upstream.headers.get("content-type") ?? "application/json",
      );
      res.setHeader("Cache-Control", "no-store");
      res.end(body);
    } catch (err) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: String(err) }));
    }
  };

  return {
    name: "espn-proxy",
    configureServer(server) {
      server.middlewares.use("/api-espn", handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use("/api-espn", handle);
    },
  };
}
