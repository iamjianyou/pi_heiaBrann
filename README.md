# pi_heiaBrann — smart mirror

A Raspberry Pi smart mirror with two things on screen: the **football panel**
(Eliteserien, Brann in Europe, Nations League) in the middle and **Bergen's
clock and weather** (the time and date, the weather now, the 90-minute rain
strip, today's 08:00–16:00 hour by hour, the 10-day forecast and the next 24
hours) down the left, under the sky over Bergen now (a rain cloud over the
clock with drops on the glass, snow, or the sun), with a small
**Pi box** at its foot (the Pi's CPU temperature and load, memory, uptime).
Behind them the **Earth globe** from `../pi_nordboveien` turns for about 5
minutes, then the **live webcam on Fløyen** fills the background for 5
(Ulriken is ready to take turns with it, switched off for now), and the
globe again. A trimmed copy of
`../pi_nordboveien`: same app, same deploy, fewer modules.

The app is in `smart-mirror-react/` (React + TypeScript + Vite, shown in an
Electron kiosk). As on the other mirrors, the Pi runs the Vite dev server
(`npm start`), because the weather and football feeds go through its proxies.

## Change what is on screen

| What | Where |
| --- | --- |
| The modules and their order | `smart-mirror-react/src/config/index.ts` |
| Football: league, clubs, Brann's Conference League bar | `smart-mirror-react/src/config/modules/eliteserien.ts` |
| Clock: date format | `smart-mirror-react/src/config/modules/norwayClock.ts` |
| Weather: place (`lat`/`lon`), headings, today's hours (`coreHours`), wind limits | `smart-mirror-react/src/config/modules/norwayWeather*.ts`, `norwayRainNowcast.ts` |
| The sky over the weather: the rain cloud's look (`cloud`); `?weather=rain` (or `drizzle`, `snow`, `sunny`) to try it on a dry day | `smart-mirror-react/src/config/modules/norwayWeatherEffect.ts` |
| The whole mirror, the globe, the Fløyen webcam, the fire (peis) or the photos alone, the fire with the webcam (and the photos) by turns, or the clock and weather and the Christmas tree on black with the webcam by turns (`SHOW`, now `"weather+webcam"`; the clock and weather only from `WEATHER_FROM`, now 1 January 2027) | `smart-mirror-react/src/config/switches.ts` |
| The globe: its places and clocks, how big, how fast it turns (`secondsPerTurn`), how long it steps aside (`hiddenMs`), where it leans in (`focus`), the flights, how detailed (`detail`) | `smart-mirror-react/src/config/modules/earthGlobe.ts` |
| The fire: which YouTube video, and the clip it falls back on | `smart-mirror-react/src/config/modules/fireplace.ts` |
| The photos: drop pictures into an album (a folder, now `xMasTeam`) under `smart-mirror-react/src/assets/photos/`; which album, how long each stays, random order or A to Z, how often they come over the fire (`everyMs`, `showMs`, `offsetMs`) | `smart-mirror-react/src/config/modules/photos.ts` |
| Webcam: Fløyen, Ulriken (off for now), how long (`showMs`), how often with no globe (`everyMs`: with the globe it plays in its gaps) | `smart-mirror-react/src/config/modules/liveCam.ts` |
| Sleep (16:00–08:50 every day and all weekend, football or not) | `smart-mirror-react/src/config/switches.ts` |
| The Christmas greeting ("God Jul" over a tree on the right, 1–26 December: the Nordic lines among sparkling stars, or a gold spiral (`look`); `?show=christmas` to try it, `&christmas=spiral` for the other look) | `smart-mirror-react/src/config/modules/christmas.ts` |

Try it on a PC: `cd smart-mirror-react && npm install && npm run dev`, then
open <http://localhost:3000> at 1920×1080.

## Deploying: pushing to `main` is a deploy

The Pi polls GitHub every minute (`deploy/auto-update.sh`). When `main` moves
it runs `git reset --hard`, then `npm install` if
`smart-mirror-react/package-lock.json` changed, then restarts the kiosk. So
the Pi is a read-only copy of GitHub: change things on the PC and push.

## Setting up the Raspberry Pi 3

Works for any user (this Pi's is `brann`): the files in `deploy/` find the
clone at `~/Documents/pi_heiaBrann` and Node under `~/.nvm`. Clone it there,
spelled exactly so (capital B), or change the path in the three files in
`deploy/`.

Use the **64-bit** Raspberry Pi OS with desktop: Electron needs it, and the Pi 3
has only 1 GB of memory, so leave other programs closed.

```bash
# 1. Node 24 through nvm (the same version as the other mirrors; the kiosk
#    unit names this path)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 24.16.0

# 2. Passwordless git over SSH (the deploy runs unattended); add the printed
#    key on GitHub (Settings → SSH keys)
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
ssh -T git@github.com

# 3. Clone and install
mkdir -p ~/Documents && cd ~/Documents
git clone git@github.com:iamjianyou/pi_heiaBrann.git
cd pi_heiaBrann/smart-mirror-react && npm install

# 4. The services: the kiosk, the poll that deploys every push, and the
#    Wi-Fi watchdog that reconnects the Pi whenever it drops
mkdir -p ~/.config/systemd/user
cp ~/Documents/pi_heiaBrann/deploy/*.service ~/Documents/pi_heiaBrann/deploy/*.timer \
   ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now smart-mirror.service
systemctl --user enable --now smart-mirror-update.timer
systemctl --user enable --now wifi-watchdog.timer

# 5. Keep them running with nobody logged in
loginctl enable-linger "$USER"
```

Check: `echo $WAYLAND_DISPLAY` in a desktop terminal should print
`wayland-0`, as `deploy/smart-mirror.service` expects. If it prints nothing,
the desktop is X11: delete the `WAYLAND_DISPLAY` line from
`~/.config/systemd/user/smart-mirror.service` and run
`systemctl --user daemon-reload && systemctl --user restart smart-mirror.service`.

## Daily use

**Esc** in the mirror window quits to the desktop; it comes back by itself
after five minutes. For longer, stop it and start it again later:

```bash
systemctl --user stop smart-mirror.service            # mirror off
systemctl --user start smart-mirror.service           # mirror on
journalctl --user -u smart-mirror.service -e          # kiosk log
cat ~/.local/state/smart-mirror/update.log            # deploys so far
```

## Wi-Fi: reconnects by itself

`deploy/wifi-watchdog.sh` runs every minute (`wifi-watchdog.timer`) and keeps
the Pi online:

- **Once per boot**, on every saved Wi-Fi network: NetworkManager retries it
  forever (by default it gives up after 4 tries and leaves the Pi offline
  until someone reconnects it by hand), and Wi-Fi power save is off (a known
  cause of drops on the Pi).
- **Every minute** it checks that wlan0 is connected and traffic gets through
  (the router answers a ping, or a web request succeeds). After two failed
  checks it reconnects: radio on, rescan, NetworkManager's own pick, then each
  saved network in turn, then the radio off and on. It does this on every
  run until the Pi is back.
- **Still offline after 15 minutes:** it reboots the Pi, at most once an hour,
  so a router that stays off all day does not cause a reboot loop. Online
  through Ethernet: it does nothing.

The script runs from the repo, so a push updates it; the two unit files are
copied once. On a Pi set up before the watchdog existed:

```bash
cp ~/Documents/pi_heiaBrann/deploy/wifi-watchdog.service \
   ~/Documents/pi_heiaBrann/deploy/wifi-watchdog.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now wifi-watchdog.timer
```

```bash
cat ~/.local/state/smart-mirror/wifi-watchdog.log        # reconnects, reboots (quiet while online)
systemctl --user list-timers wifi-watchdog.timer         # is it scheduled?
touch ~/.local/state/smart-mirror/wifi-watchdog.disabled # pause it (rm to resume)
# see what it would do, changing nothing:
WIFI_WATCHDOG_DRY_RUN=1 WIFI_WATCHDOG_TEST_LINK_DOWN=1 ~/Documents/pi_heiaBrann/deploy/wifi-watchdog.sh
```

A new Wi-Fi network: `nmcli device wifi connect <SSID> --ask`. The watchdog
tries it from the next run, and sets its retries and power save at the next
boot. If the log says a setting was "not allowed", set it once by hand:
`sudo nmcli connection modify <SSID> connection.autoconnect-retries 0 802-11-wireless.powersave 2`.
