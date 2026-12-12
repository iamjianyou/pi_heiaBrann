#!/usr/bin/env bash
# Poll GitHub for new commits on `main`. If the remote has moved, fast-forward
# this clone, reinstall deps only when the lockfile changed, and restart the
# kiosk. Driven by smart-mirror-update.timer (runs every minute). No sudo.
set -euo pipefail

REPO="$HOME/Documents/pi_heiaBrann"
BRANCH=main
# nvm's node/npm are not on a systemd service's PATH — add them explicitly.
# Resolve the newest installed nvm node rather than pinning a version: pinning
# silently breaks the deploy ("npm: command not found") on the next nvm upgrade.
# `|| true`: with no nvm, ls fails and set -e + pipefail would end the script
# here (exit 2) before the fallback below; let it fall back instead.
NODE_BIN=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1 || true)
export PATH="${NODE_BIN:-/usr/bin}:$PATH"

# Heartbeat + log. Lets you confirm the poll ran even with no terminal/login
# open: `last-check` is overwritten every run, `update.log` records real deploys.
STATE_DIR="$HOME/.local/state/smart-mirror"
mkdir -p "$STATE_DIR"
LOG="$STATE_DIR/update.log"
date -Is > "$STATE_DIR/last-check"

cd "$REPO"

# --- safety guards --------------------------------------------------------
# `git reset --hard` below resets THE CURRENTLY CHECKED-OUT BRANCH, not
# necessarily $BRANCH. On 2026-11-11 a feature branch happened to be checked
# out here and this script silently wiped that branch's uncommitted work every
# minute. Refuse to touch the tree unless we are on $BRANCH (a detached HEAD
# also counts as unsafe). Auto-deploys simply pause while you work elsewhere.
CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
if [ "$CURRENT_BRANCH" != "$BRANCH" ]; then
  echo "$(date -Is)  skipped — repo is on '${CURRENT_BRANCH}', not '${BRANCH}' (no reset)" | tee -a "$LOG"
  exit 0
fi

# Same reasoning for tracked-but-uncommitted edits on $BRANCH itself: a reset
# --hard would discard them without recovery. Untracked files are unaffected,
# so only tracked changes block the deploy.
if ! git diff-index --quiet HEAD --; then
  echo "$(date -Is)  skipped — uncommitted changes on '${BRANCH}' (no reset)" | tee -a "$LOG"
  exit 0
fi

git fetch --quiet origin "$BRANCH"
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

if [ "$LOCAL" = "$REMOTE" ]; then
  exit 0   # already up to date — nothing to do
fi

echo "$(date -Is)  update ${LOCAL:0:8} -> ${REMOTE:0:8}" | tee -a "$LOG"
git reset --hard "origin/$BRANCH"

# Reinstall dependencies only if the lockfile actually changed — keeps the
# common "just a code change" deploy fast (seconds instead of minutes).
if ! git diff --quiet "$LOCAL" "$REMOTE" -- smart-mirror-react/package-lock.json; then
  echo "$(date -Is)  lockfile changed -> npm install" | tee -a "$LOG"
  # --no-save: install from the lockfile without writing it back. The Pi's
  # npm may word it differently from the PC's, and a rewritten lockfile
  # counts as a local change, which pauses every later deploy (the guard
  # above).
  npm --prefix smart-mirror-react install --no-save
fi

# --- put the new code on screen ------------------------------------------
# The mirror MUST show the update, whatever state the kiosk is in, so this is a
# hard `restart` rather than `try-restart`. `try-restart` only acts on an
# `active` unit, so it silently did nothing in the three states that actually
# happen here:
#
#   active            -> stop + start on the new code          (try-restart did this)
#   activating/
#     auto-restart    -> the Esc five-minute window. The pending auto-restart is
#                        replaced and the UI returns NOW instead of later.
#                        (try-restart: no-op, so the screen stayed black.)
#   inactive (stopped)-> someone ran `mirror-off`. The UI is brought back up so
#                        the update is visible.  (try-restart: no-op.)
#   failed            -> `reset-failed` clears the failure and the restart
#                        counter before the start job, so it cannot be refused.
PREV_STATE=$(systemctl --user show -p ActiveState --value smart-mirror.service 2>/dev/null || echo "unknown")
PREV_SUB=$(systemctl --user show -p SubState --value smart-mirror.service 2>/dev/null || echo "unknown")
echo "$(date -Is)  kiosk was ${PREV_STATE}/${PREV_SUB} before the update" | tee -a "$LOG"

systemctl --user reset-failed smart-mirror.service 2>/dev/null || true
if ! systemctl --user restart smart-mirror.service; then
  echo "$(date -Is)  ERROR: could not restart smart-mirror.service — the new code is on disk but NOT on screen" | tee -a "$LOG"
  exit 1
fi
echo "$(date -Is)  deployed; kiosk restarted on the new code" | tee -a "$LOG"

# A restart that dies a second later also "succeeds", so confirm the UI is
# really being served. Vite answers on :3000 once the app is up (~2 s).
UI_PORT=3000
for _ in $(seq 1 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:${UI_PORT}/"; then
    echo "$(date -Is)  UI is serving on :${UI_PORT} — update is live" | tee -a "$LOG"
    exit 0
  fi
  sleep 1
done
echo "$(date -Is)  WARNING: kiosk restarted but the UI did not answer on :${UI_PORT} within 60s" | tee -a "$LOG"
exit 1
