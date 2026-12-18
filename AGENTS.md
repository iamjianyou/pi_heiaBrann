# AGENTS.md — read this first

A smart mirror on a Raspberry Pi 3: a 1920×1080 screen with the football
panel in the middle (ESPN: Eliteserien, Brann in the Conference League,
Nations League) and Bergen's clock and weather down the left (MET Norway),
with the Pi box (the Pi's own temperature, CPU, memory) at its foot, and
the live webcam on Fløyen filling the background for 2 minutes every 15
(`config/modules/liveCam.ts`; Ulriken is there, commented out). In
December, "God Jul" over a Christmas tree on the right
(`config/modules/christmas.ts`), in every SHOW mode but "photos": the
Nordic lines among sparkling stars (a gold spiral is the other look); small
beside the football panel. An album of photos
(`src/assets/photos/<album>/`, `config/modules/photos.ts`), full screen,
one fading into the next: non-stop with SHOW "photos", or with
"fireplace+webcam+photos" over the fire for 2 minutes every 30, between
the webcam's turns. Nothing else: no globe. Setup and daily
use are in `README.md`.

It is a trimmed copy of the sibling repo `../pi_nordboveien` (the full Bergen
mirror), with the same architecture and file names. A fix made there to the
football panel or the weather usually applies here too. To bring a module
back from there, copy its component, its config file and its stylesheet,
then follow "Add a module" below.

## Deploying: pushing to `main` is a deploy

The Pi polls GitHub every minute (`deploy/auto-update.sh`). When `main` moves
it runs `git reset --hard`, then `npm install` if
`smart-mirror-react/package-lock.json` changed, then restarts the kiosk.

- **Never push to `main` unless the user asks.** It is live within a minute.
- Commit new files too. A new import left untracked breaks the Pi on restart.
- The Pi runs the **Vite dev server** (`npm start` = Vite on :3000 +
  Electron), not a build: the `/api-met` and `/api-sportsdb` proxies in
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
1920×1080. `?wind=11,22` forces a strong wind to see the wind warning.

## How it fits together

```
src/config/index.ts      the module list; order = stacking within a region
src/config/modules/*.ts  one file per module: position, schedule, config
src/config/switches.ts   SLEEP (night black screen), LOW_ACTIVITY
src/App.tsx              every 30 s: sleep check, which modules are due;
                         each module in an ErrorBoundary
src/components/Module.tsx  the registry: module name → component
src/modules/             WorldCupMatches (the football panel, with
                         LiveScoreBar, ConferenceLeague, GoalCelebration,
                         WorldCupScorers), Clock, Weather
                         (+ weatherView/), PrecipNowcast, SystemInfo,
                         LiveCam (the webcam; lib/glass.ts clears the
                         panes while it plays), Fireplace (a YouTube fire,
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
  big blurs and per-frame animations.
- **Pictures:** `public/eliteserien.svg` (the logo in the live bar) and the
  photo albums in `src/assets/photos/` are the only picture files. The
  Haaland picture on Norway's match cards (`/haaland.png`) is absent on
  purpose and hides itself. The repo is public: a photo pushed is anyone's
  to see.
- **Locales:** moment comes from `lib/moment.ts`; never import
  `moment/locale/*`. Weather labels per language are in `src/translations.ts`.
- **Glass:** the clock and weather panes and the football panel are panes of
  liquid glass (`components/GlassPane.tsx`, `lib/glassLayout.ts`,
  `styles/glass/`). Inside a pane, use `position: absolute`, never `fixed`.
