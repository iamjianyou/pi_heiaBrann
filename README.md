# pi_heiaBrann — smart mirror

A Raspberry Pi smart mirror with two things on screen: the **football panel**
(Eliteserien, Brann in Europe, Nations League) in the middle and **Bergen's
clock and weather** (the time and date, the weather now, the 90-minute rain
strip, the 10-day forecast and the next 24 hours) down the left, with a small
**Pi box** at its foot (the Pi's CPU temperature and load, memory, uptime).
Every 15 minutes the **live webcam on Fløyen** fills the background for 2
minutes (Ulriken is ready to take turns with it, switched off for now). A trimmed copy of `../pi_nordboveien`: same app, same deploy, no
photos and no other modules.

The app is in `smart-mirror-react/` (React + TypeScript + Vite, shown in an
Electron kiosk). As on the other mirrors, the Pi runs the Vite dev server
(`npm start`), because the weather and football feeds go through its proxies.

## Change what is on screen

| What | Where |
| --- | --- |
| The modules and their order | `smart-mirror-react/src/config/index.ts` |
| Football: league, clubs, Brann's Conference League bar | `smart-mirror-react/src/config/modules/eliteserien.ts` |
| Clock: date format | `smart-mirror-react/src/config/modules/norwayClock.ts` |
| Weather: place (`lat`/`lon`), headings, wind limits | `smart-mirror-react/src/config/modules/norwayWeather*.ts`, `norwayRainNowcast.ts` |
| The whole mirror, the Fløyen webcam or the fire (peis) alone, or the fire and the webcam by turns (`SHOW`) | `smart-mirror-react/src/config/switches.ts` |
| The fire: which YouTube video, and the clip it falls back on | `smart-mirror-react/src/config/modules/fireplace.ts` |
| Webcam: Fløyen, Ulriken (off for now), how often (`everyMs`), how long (`showMs`) | `smart-mirror-react/src/config/modules/liveCam.ts` |
| Night sleep (22:00–06:30, 21:00 with no football) | `smart-mirror-react/src/config/switches.ts` |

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

# 4. The services: the kiosk, and the poll that deploys every push
mkdir -p ~/.config/systemd/user
cp ~/Documents/pi_heiaBrann/deploy/*.service ~/Documents/pi_heiaBrann/deploy/*.timer \
   ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now smart-mirror.service
systemctl --user enable --now smart-mirror-update.timer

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
