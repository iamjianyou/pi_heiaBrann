#!/usr/bin/env bash
# Block until the Wayland compositor is up and an output is actually enabled,
# then give the GPU/DRM a moment to settle. Run as ExecStartPre of the kiosk.
#
# Why: the user service starts with the user manager at login, which on Pi OS
# (labwc) is ~20s BEFORE the compositor exists. Electron launched a second
# after labwc hits "ANGLE Display::initialize error: OpenGL ES 2.0 is not
# supportable" and falls back to a broken GL path (black window). Waiting for
# a real, enabled output avoids that race. Gives up after TIMEOUT so a headless
# Pi still boots the kiosk (Electron then just retries as before).
#
#   Env: MIRROR_DISPLAY_TIMEOUT=120   # seconds to wait before giving up
#        MIRROR_DISPLAY_SETTLE=5      # extra seconds after the output is up
set -u

TIMEOUT="${MIRROR_DISPLAY_TIMEOUT:-120}"
SETTLE="${MIRROR_DISPLAY_SETTLE:-5}"
RUNTIME="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export XDG_RUNTIME_DIR="$RUNTIME"
export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"

for ((i = 0; i < TIMEOUT; i++)); do
  if [ -S "$RUNTIME/$WAYLAND_DISPLAY" ] && command -v wlr-randr >/dev/null 2>&1; then
    # A real output (HDMI/DP/DVI), not the NOOP-* placeholder, reporting Enabled.
    if wlr-randr 2>/dev/null | awk '
          /^(HDMI|DP|DVI)/ {real=1; next}
          /^[^ ]/ {real=0}
          real && /Enabled: yes/ {found=1; exit}
          END {exit !found}'; then
      echo "wait-for-display: output up after ${i}s; settling ${SETTLE}s"
      sleep "$SETTLE"
      exit 0
    fi
  fi
  sleep 1
done

echo "wait-for-display: no enabled output after ${TIMEOUT}s — starting anyway" >&2
exit 0
