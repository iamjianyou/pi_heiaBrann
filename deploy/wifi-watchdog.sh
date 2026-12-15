#!/usr/bin/env bash
# Keep the Pi on Wi-Fi: when it drops, reconnect, and keep trying every
# minute until it is back. Reboot if a long outage survives every reconnect.
# Driven by wifi-watchdog.timer (every minute). No sudo. Adapted from
# ../magicMirror_wenzhou/deploy/wifi-watchdog.sh; this one finds the saved
# Wi-Fi networks itself instead of naming them.
#
# Why NetworkManager alone is not enough
#   NetworkManager retries a profile connection.autoconnect-retries times
#   (default 4) and then leaves it down until someone brings it up by hand, so
#   a router restart or a long outage leaves the Pi offline for good. And
#   Wi-Fi power save on the Pi's chip is a known cause of random drops.
#
# What one run does
#   1. Once per boot, on every saved Wi-Fi profile: autoconnect retries -> 0
#      (forever) and power save -> off. Stored in the profile, so it holds.
#   2. Checks wlan0: NetworkManager calls it connected, it has a default route,
#      the radio is associated, and traffic passes (the router answers a ping,
#      or a web request gets through).
#   3. Offline (two failed checks in a row, then every run until it is back):
#      radio on, rescan, let NetworkManager pick a network, then try each saved
#      Wi-Fi profile; if none comes up, power-cycle the radio and try again.
#   4. Still offline after WIFI_WATCHDOG_REBOOT_AFTER (15 min): reboot, at most
#      once per WIFI_WATCHDOG_REBOOT_COOLDOWN (1 h), so a router that stays off
#      all day cannot turn into a reboot loop. Reconnecting goes on regardless.
#   Online through another interface (Ethernet)? Then it does nothing.
#
# Log:        ~/.local/state/smart-mirror/wifi-watchdog.log (quiet while online)
# Off switch: touch ~/.local/state/smart-mirror/wifi-watchdog.disabled
#
# Settings (environment, all optional):
#   WIFI_WATCHDOG_REBOOT_AFTER     seconds offline before a reboot (default 900;
#                                  0 = never reboot)
#   WIFI_WATCHDOG_REBOOT_COOLDOWN  least seconds between reboots (default 3600)
#   WIFI_WATCHDOG_DRY_RUN=1        log what it would do, change nothing
#   WIFI_WATCHDOG_TEST_LINK_DOWN=1 pretend wlan0 is offline (for testing)
set -u

# A user service's PATH may lack /usr/sbin, where iw lives.
export PATH="$PATH:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

IFACE=wlan0
MISS_LIMIT=2       # failed checks in a row before acting (~2 min at 1/min)
PASS_BUDGET=420    # seconds one run may spend reconnecting (unit allows 600)
REBOOT_AFTER="${WIFI_WATCHDOG_REBOOT_AFTER:-900}"
REBOOT_COOLDOWN="${WIFI_WATCHDOG_REBOOT_COOLDOWN:-3600}"
DRY_RUN="${WIFI_WATCHDOG_DRY_RUN:-0}"
TEST_DOWN="${WIFI_WATCHDOG_TEST_LINK_DOWN:-0}"
# Any HTTP answer from here proves the Wi-Fi passes traffic. The Pi already
# polls GitHub every minute for deploys.
WEB_PROBE=https://github.com

STATE_DIR="$HOME/.local/state/smart-mirror"
LOG="$STATE_DIR/wifi-watchdog.log"
FAIL_FILE="$STATE_DIR/wifi-watchdog.fail"
DOWN_FILE="$STATE_DIR/wifi-watchdog.down-since"
REBOOT_FILE="$STATE_DIR/wifi-watchdog.last-reboot"
TUNED_FILE="$STATE_DIR/wifi-watchdog.tuned-boot"
DISABLED="$STATE_DIR/wifi-watchdog.disabled"
mkdir -p "$STATE_DIR"

STARTED=$(date +%s)
now() { date +%s; }
log() { printf '%s  %s\n' "$(date -Is)" "$1" >>"$LOG"; }

# Everything that changes the network or the machine goes through run(), so a
# dry run only logs.
run() {
  if [ "$DRY_RUN" = 1 ]; then
    log "  (dry run) would run: $*"
    return 0
  fi
  "$@"
}
pause() { [ "$DRY_RUN" = 1 ] || sleep "$1"; }

read_num() { # the number in state file $1, or $2
  local v
  v=$(cat "$1" 2>/dev/null || true)
  case "$v" in '' | *[!0-9]*) echo "$2" ;; *) echo "$v" ;; esac
}

# Keep the log small: the last 1000 lines once it passes 100 kB. An outage
# writes one line a minute, so that is the last half day or more.
if [ -f "$LOG" ] && [ "$(wc -c <"$LOG")" -gt 100000 ]; then
  tail -n 1000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

[ -e "$DISABLED" ] && exit 0
command -v nmcli >/dev/null 2>&1 || { log "nmcli not found: is NetworkManager installed?"; exit 0; }

# --- the saved Wi-Fi profiles ----------------------------------------------
# UUIDs, highest autoconnect priority first, then the most recently used.
# Terse nmcli names the type 802-11-wireless; newer versions may say wifi.
wifi_profiles() {
  nmcli -t -f AUTOCONNECT-PRIORITY,TIMESTAMP,UUID,TYPE connection show 2>/dev/null |
    awk -F: '$4 == "802-11-wireless" || $4 == "wifi" { print $1 ":" $2 ":" $3 }' |
    sort -t: -k1,1nr -k2,2nr | cut -d: -f3
}
profile_name() { nmcli -g connection.id connection show uuid "$1" 2>/dev/null || echo "$1"; }

# Once per boot: make every Wi-Fi profile retry forever, with power save off.
# nmcli prints these as "0" or "0 (forever)" depending on its version.
tune_profiles() {
  local boot u name retries powersave
  boot=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null || echo unknown)
  [ "$(cat "$TUNED_FILE" 2>/dev/null)" = "$boot" ] && return 0
  for u in $(wifi_profiles); do
    name=$(profile_name "$u")
    retries=$(nmcli -g connection.autoconnect-retries connection show uuid "$u" 2>/dev/null)
    powersave=$(nmcli -g 802-11-wireless.powersave connection show uuid "$u" 2>/dev/null)
    case "$retries" in
      0 | "0 "*) ;;
      *) if run nmcli connection modify uuid "$u" connection.autoconnect-retries 0 >/dev/null 2>&1; then
           log "'$name': autoconnect retries ${retries:-?} -> 0 (forever)"
         else
           log "'$name': could not set autoconnect retries to 0 (not allowed?)"
         fi ;;
    esac
    case "$powersave" in
      2 | "2 "* | disable*) ;;
      *) if run nmcli connection modify uuid "$u" 802-11-wireless.powersave 2 >/dev/null 2>&1; then
           log "'$name': Wi-Fi power save ${powersave:-?} -> off (from the next connect)"
         else
           log "'$name': could not turn Wi-Fi power save off (not allowed?)"
         fi ;;
    esac
  done
  [ "$DRY_RUN" = 1 ] || echo "$boot" >"$TUNED_FILE"
}

# --- is wlan0 online? --------------------------------------------------------
gateway() { ip -4 route show default dev "$IFACE" 2>/dev/null | awk '$1 == "default" { print $3; exit }'; }

# Connected as far as NetworkManager, the routing table and the radio can tell.
link_up() {
  [ "$TEST_DOWN" = 1 ] && return 1
  nmcli -g GENERAL.STATE device show "$IFACE" 2>/dev/null | grep -q '^100' || return 1
  [ -n "$(gateway)" ] || return 1
  if command -v iw >/dev/null 2>&1; then
    iw dev "$IFACE" link 2>/dev/null | grep -q '^Connected to ' || return 1
  fi
  return 0
}

# Traffic really passes. A Pi 3's Wi-Fi chip can hang while still looking
# associated; this catches that. Some routers ignore ping, hence the web.
traffic_ok() {
  [ "$TEST_DOWN" = 1 ] && return 1
  local gw
  gw=$(gateway)
  [ -n "$gw" ] && ping -c 2 -W 3 "$gw" >/dev/null 2>&1 && return 0
  curl -s -o /dev/null --max-time 10 --interface "$IFACE" "$WEB_PROBE"
}

online() { link_up && traffic_ok; }

# Online some other way (Ethernet): a default route not on wlan0 that works.
other_uplink() {
  ip -4 route show default 2>/dev/null | grep -qv "dev $IFACE" || return 1
  [ "$TEST_DOWN" = 1 ] && return 1
  curl -s -o /dev/null --max-time 10 "$WEB_PROBE"
}

tune_profiles

if online; then
  if [ -f "$DOWN_FILE" ]; then
    log "back online (SSID $(iw dev "$IFACE" link 2>/dev/null | sed -n 's/^[[:space:]]*SSID: //p'))"
  fi
  rm -f "$FAIL_FILE" "$DOWN_FILE"
  exit 0
fi

if other_uplink; then
  rm -f "$FAIL_FILE" "$DOWN_FILE"
  exit 0
fi

# --- offline -----------------------------------------------------------------
# One failed check may be a blip: note it and wait for the next run. Once an
# outage has started, act on every run.
if [ ! -f "$DOWN_FILE" ]; then
  misses=$(( $(read_num "$FAIL_FILE" 0) + 1 ))
  if [ "$misses" -lt "$MISS_LIMIT" ]; then
    echo "$misses" >"$FAIL_FILE"
    log "check failed (miss $misses of $MISS_LIMIT), waiting for the next run"
    exit 0
  fi
  rm -f "$FAIL_FILE"
  now >"$DOWN_FILE"
  log "OFFLINE: $IFACE has no working connection"
fi
down_since=$(read_num "$DOWN_FILE" "$(now)")
down_for=$(( $(now) - down_since ))

PROFILES=()
while IFS= read -r u; do [ -n "$u" ] && PROFILES+=("$u"); done < <(wifi_profiles)
if [ "${#PROFILES[@]}" -eq 0 ]; then
  log "no saved Wi-Fi network to connect to: add one (nmcli device wifi connect <SSID> --ask)"
  exit 0
fi

time_left() { [ $(( $(now) - STARTED )) -lt "$PASS_BUDGET" ]; }

# Run one connect command ($1 = label, rest = the command), then wait up to
# 20 s for the link and check that traffic passes. Exits the script when it
# is back; a failure is added to TRIED for the run's one log line.
TRIED=""
try_connect() {
  local label=$1 rc i
  shift
  time_left || return 1
  run timeout 40 "$@" >/dev/null 2>&1
  rc=$?
  for i in $(seq 1 10); do
    pause 2
    link_up && break
  done
  if online; then
    log "RECONNECTED via $label after ${down_for}s offline"
    rm -f "$DOWN_FILE" "$FAIL_FILE"
    exit 0
  fi
  TRIED="$TRIED, $label (rc $rc)"
  return 1
}

try_all() {
  local u
  try_connect "NetworkManager's choice" nmcli -w 30 device connect "$IFACE"
  for u in "${PROFILES[@]}"; do
    try_connect "'$(profile_name "$u")'" nmcli -w 30 connection up uuid "$u" ifname "$IFACE"
  done
}

run nmcli radio wifi on >/dev/null 2>&1
run nmcli device set "$IFACE" autoconnect yes >/dev/null 2>&1
run nmcli device wifi rescan >/dev/null 2>&1
pause 5
try_all

# A wedged driver or supplicant often clears with the radio off and on.
if time_left; then
  TRIED="$TRIED, radio off/on"
  run nmcli radio wifi off >/dev/null 2>&1
  pause 5
  run nmcli radio wifi on >/dev/null 2>&1
  pause 10
  try_connect "NetworkManager's choice" nmcli -w 30 device connect "$IFACE"
fi

# --- still offline: reboot after a long outage --------------------------------
down_for=$(( $(now) - down_since ))
log "still offline after ${down_for}s; tried ${TRIED#, }; again next run"

[ "$REBOOT_AFTER" -gt 0 ] || exit 0
[ "$down_for" -ge "$REBOOT_AFTER" ] || exit 0

last_reboot=$(read_num "$REBOOT_FILE" 0)
since_reboot=$(( $(now) - last_reboot ))
if [ "$last_reboot" -gt 0 ] && [ "$since_reboot" -lt "$REBOOT_COOLDOWN" ]; then
  exit 0   # rebooted recently: the router is the likely cause, keep retrying
fi

if [ "$DRY_RUN" = 1 ]; then
  log "  (dry run) would reboot now, ${down_for}s offline"
  exit 0
fi
now >"$REBOOT_FILE"
log "REBOOTING: ${down_for}s offline, reconnecting did not help"
sync
systemctl reboot --no-block
exit 0
