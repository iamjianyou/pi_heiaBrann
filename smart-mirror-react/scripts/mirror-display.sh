#!/usr/bin/env bash
# Turn the Raspberry Pi's HDMI display off or on (real power saving — the app's
# overnight blackout only makes the screen black; this powers the panel down).
#
#   Usage: mirror-display.sh off | on
#   Env:   MIRROR_OUTPUT=HDMI-A-1   # override the output name if auto-detect is wrong
#
# On Raspberry Pi OS (Trixie, labwc + full KMS vc4-kms-v3d), the ONLY method that
# actually powers the panel is `wlr-randr --output <OUT> --off/--on`; `vcgencmd
# display_power` and `wlopm` are silent no-ops here. Those are kept as fallbacks
# for other setups. The ON path forces a modeset and retries so the screen always
# comes back — a failed wake would leave the panel dark, recoverable only over
# Raspberry Pi Connect / SSH.
set -u

ACTION="${1:-}"
case "$ACTION" in
  off) VC=0; WLR="--off" ;;
  on)  VC=1; WLR="--on"  ;;
  *) echo "usage: $0 on|off" >&2; exit 2 ;;
esac

RUNTIME="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

# 1) Wayland (labwc/wayfire). Tried FIRST — on full KMS the firmware/wlopm paths
#    below silently succeed without doing anything, which would mask this one.
if command -v wlr-randr >/dev/null 2>&1; then
  export XDG_RUNTIME_DIR="$RUNTIME"
  if [ -z "${WAYLAND_DISPLAY:-}" ]; then
    WAYLAND_DISPLAY="$(basename "$(ls -1 "$RUNTIME"/wayland-[0-9] 2>/dev/null | head -1)" 2>/dev/null)"
  fi
  export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"

  if [ -e "$RUNTIME/$WAYLAND_DISPLAY" ]; then
    # Pick a REAL output (never the dummy NOOP-*, which is all that's visible
    # while the panel is already disabled). Fall back to HDMI-A-1.
    OUT="${MIRROR_OUTPUT:-}"
    [ -z "$OUT" ] && OUT="$(wlr-randr 2>/dev/null | awk '/^(HDMI|DP|DVI)/{print $1; exit}')"
    OUT="${OUT:-HDMI-A-1}"

    if [ "$ACTION" = off ]; then
      wlr-randr --output "$OUT" --off >/dev/null 2>&1 && exit 0
    else
      # Wake with an explicit modeset, and verify — retry so it always recovers.
      for _ in 1 2 3 4 5; do
        wlr-randr --output "$OUT" --on --mode 1920x1080@60 >/dev/null 2>&1
        if wlr-randr 2>/dev/null | awk -v o="$OUT" '
              $1==o{f=1} f&&/Enabled: yes/{print "y"; exit}' | grep -q y; then
          exit 0
        fi
        sleep 1
      done
      # Last resort: plain --on without a mode.
      wlr-randr --output "$OUT" --on >/dev/null 2>&1 && exit 0
    fi
  fi
fi

# 2) Pi firmware method — legacy graphics stack; no-op under full KMS.
if command -v vcgencmd >/dev/null 2>&1; then
  if vcgencmd display_power "$VC" >/dev/null 2>&1; then exit 0; fi
fi

# 3) X11 fallback.
if command -v xset >/dev/null 2>&1; then
  export DISPLAY="${DISPLAY:-:0}"
  if [ "$ACTION" = off ]; then
    xset dpms force off
  else
    xset dpms force on && xset s reset
  fi
  exit 0
fi

echo "mirror-display: no display-power tool found (wlr-randr / vcgencmd / xset)" >&2
exit 1
