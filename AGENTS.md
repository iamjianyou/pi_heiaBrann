# AGENTS.md — read this first

A smart mirror on a Raspberry Pi 3: a 1920×1080 screen with the football
panel in the middle (ESPN: Eliteserien, Brann in the Conference League,
Nations League) and Bergen's clock and weather down the left (MET Norway),
under the sky over Bergen now (`config/modules/norwayWeatherEffect.ts`: a
rain cloud over the clock and drops on the glass, snow, or the sun), with
the Pi box (the Pi's own temperature, CPU, memory) at its foot. Behind
them with SHOW "all", the Earth globe from `../pi_nordboveien`
(`config/modules/earthGlobe.ts`: Bergen and Shanghai with their clocks, a
dot on Wenzhou, the flights between Europe and China, the flight out into
space)
turns for about 5 minutes, then steps aside for 5, filled by the live
webcam on Fløyen (`config/modules/liveCam.ts`; Ulriken is there, commented
out). SHOW "globe" is the globe alone; in the fire and photo modes there is
no globe, and the webcam keeps its own timer, 5 minutes in every 10, so
the fire and the webcam swap every 5. SHOW "weather+webcam" (on now) is
the same with black for the fire: the clock and weather down the left
(from `WEATHER_FROM` in `switches.ts`, 1 January 2027; off until then) and
the Christmas tree on the right, the webcam behind them on its timer; the
fire's code stays, for the fire's modes. In
December, "God Jul" over a Christmas tree on the right
(`config/modules/christmas.ts`), in every SHOW mode but "photos": the
Nordic lines among sparkling stars (a gold spiral is the other look); small
beside the football panel. An album of photos
(`src/assets/photos/<album>/`, `config/modules/photos.ts`), full screen,
one fading into the next: non-stop with SHOW "photos", or with
"fireplace+webcam+photos" over the fire for 2 minutes every 30, between
the webcam's turns. Setup and daily use are in `README.md`.

It is a trimmed copy of the sibling repo `../pi_nordboveien` (the full Bergen
mirror), with the same architecture and file names. A fix made there to the
football panel, the weather or the globe usually applies here too: the
globe (`modules/EarthGlobe.tsx`, `modules/globe/`, `lib/flights.ts`,
`lib/sky.ts`, `lib/liveClouds.ts`) is Nordboveien's file for file, but for
EarthGlobe importing `lib/glass.ts`, and so is the weather effect
(`modules/WeatherEffect.tsx`, `modules/weatherEffect/`, `lib/sunHeight.ts`,
`styles/modules/weather-effect.css`). Nordboveien's bike warning in the
weather (the tent) is left out here on purpose. To bring a module
back from there, copy its component, its config file and its stylesheet,
then follow "Add a module" below.

## Deploying: pushing to `main` is a deploy

The Pi polls GitHub every minute (`deploy/auto-update.sh`). When `main` moves
it runs `git reset --hard`, then `npm install` if
`smart-mirror-react/package-lock.json` changed, then restarts the kiosk.

- **Never push to `main` unless the user asks.** It is live within a minute.
- Commit new files too. A new import left untracked breaks the Pi on restart.
- The Pi runs the **Vite dev server** (`npm start` = Vite on :3000 +
  Electron), not a build: the `/api-met` and `/api-sportsdb` proxies and the
  globe's (`/clouds-live` for the live clouds; `/opensky`, `/adsbfi`,
  `/adsblol`, `/adsbdb` for the flights) in
  `vite.config.ts`, the ESPN hop in `vite/espnProxy.ts` and the Pi box's
  `/api/system` in `vite/systemStats.ts` exist only while Vite runs.
- The systemd units in `deploy/` were copied by hand to
  `~/.config/systemd/user/` on the Pi; editing them here changes nothing there.
  The scripts they run (`auto-update.sh`, `wifi-watchdog.sh`, which reconnects
  the Wi-Fi every minute and reboots after 15 min offline) run from the repo,
  so a push does change those.

## Commands (run in `smart-mirror-react/`)

```bash
npm run dev            # browser only, http://localhost:3000
npm start              # Vite + full-screen Electron (what the Pi runs)
npx tsc --noEmit -p .  # type check of src/ — the main correctness gate
npx tsc --noEmit --module ESNext --moduleResolution bundler --target ES2022 \
  --skipLibCheck --strict --noUnusedLocals --types node vite.config.ts
```

No unit tests and no linter: type-check, then look at it in a browser at
1920×1080. `?wind=11,22` forces a strong wind to see the wind warning;
`?weather=rain` (drizzle, snow, sunny, partlycloudy, thunderstorm) forces
the weather effect.
With SHOW "all", `?globe` keeps the globe up, `?globe=<lon>` holds it at a
longitude (5 Bergen, 120 Wenzhou), and `?globe&space=flight` plays the flight
out into space on a loop.

## How it fits together

```
src/config/index.ts      the module list; order = stacking within a region
src/config/modules/*.ts  one file per module: position, schedule, config
src/config/switches.ts   SHOW (what is on screen), SLEEP (night black
                         screen), LOW_ACTIVITY
src/App.tsx              every 30 s: sleep check, which modules are due;
                         each module in an ErrorBoundary
src/components/Module.tsx  the registry: module name → component
src/modules/             WorldCupMatches (the football panel, with
                         LiveScoreBar, ConferenceLeague, GoalCelebration,
                         WorldCupScorers), Clock, Weather
                         (+ weatherView/), PrecipNowcast, SystemInfo,
                         WeatherEffect (+ weatherEffect/: the sky over
                         the column: rain cloud, snow, sun; tells the
                         glass panes to collect drops, lib/glassRain.ts;
                         with the webcam only in the fire's modes),
                         EarthGlobe (+ globe/: the Earth in WebGL, lit by
                         the real sun, with live clouds and flights, the
                         sky, and the flight out into space; only with
                         SHOW "all" or "globe"; publishes its timetable in
                         lib/earthBackdrop.ts),
                         LiveCam (the webcam, in the globe's gaps, or on
                         its own timer with no globe; lib/glass.ts clears
                         the panes while it or the globe is up), Fireplace (a YouTube fire,
                         a clip if YouTube will not play; only with SHOW
                         "fireplace" or "fireplace+webcam", where it
                         pauses under the webcam; lib/youtube.ts),
                         Photos (an album from src/assets/photos, one
                         fading into the next; each drawn once onto one of
                         two canvases; only with SHOW "photos", non-stop,
                         or "fireplace+webcam+photos", on a timer, where
                         the fire pauses under them and the Christmas
                         greeting steps aside),
                         Christmas (+ christmas/: "God Jul" over a tree,
                         1–26 Dec, two looks; still SVGs, only the lights
                         and stars twinkle)
src/lib/                 data clients (espn, weather, system) and small stores
src/styles/main.css      ordered @import list — the ORDER IS THE CASCADE
```

**Add a module:** write `src/modules/Foo.tsx` and its config type in
`src/types/modules.ts`, add the name to `ModuleName` in `src/types/app.ts`,
add one line to `MODULES` in `Module.tsx` (the compiler insists on it), add
`src/config/modules/foo.ts` and list it in `src/config/index.ts`, and add
`src/styles/modules/foo.css` to `main.css`.

## Things that bite

- **The Pi 3 is slow, with 1 GB of memory.** Avoid extra full-screen layers,
  big blurs and per-frame animations. The globe is the exception, drawn every
  frame: it drops its own resolution and frame rate when the Pi cannot keep
  up, and steps its maps down from `detail: "ultra"` (about 240 MB of GPU
  memory) by itself when the GPU runs out. If it still judders or the Pi
  runs short of memory, set `detail: "standard"` in
  `config/modules/earthGlobe.ts`.
- **Pictures:** `public/eliteserien.svg` (the logo in the live bar), the
  photo albums in `src/assets/photos/`, and the globe's maps in
  `src/assets/earth/` and `src/assets/planets/` (about 25 MB, the same as
  `../pi_nordboveien`'s) are the only picture files. The
  Haaland picture on Norway's match cards (`/haaland.png`) is absent on
  purpose and hides itself. The repo is public: a photo pushed is anyone's
  to see.
- **Locales:** moment comes from `lib/moment.ts`; never import
  `moment/locale/*`. Weather labels per language are in `src/translations.ts`.
- **Glass:** the clock and weather panes and the football panel are panes of
  liquid glass (`components/GlassPane.tsx`, `lib/glassLayout.ts`,
  `styles/glass/`). Inside a pane, use `position: absolute`, never `fixed`.
