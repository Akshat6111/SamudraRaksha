#!/usr/bin/env bash
# Puts one commit of the API on this server, and goes back if it does not come up healthy.
# Run from the laptop with scripts/deploy_api.py, or here:
#
#   sudo bash /opt/samudraraksha/deploy/oracle/deploy.sh <full commit id> [--test-rollback]
#
# --test-rollback makes the new release's check fail on purpose, to prove that going back works.
set -euo pipefail

REPO=/opt/samudraraksha
VENV=/opt/samudraraksha-venv
SERVICE=samudraraksha-api
HEALTH=http://127.0.0.1:8000/health

die() { echo "deploy: $1" >&2; exit 1; }

# healthy: the currents and wind are loaded and the worker is running (waits up to 90 s)
healthy() {
  local url=$1 tries=$2
  for ((i = 0; i < tries; i++)); do
    if curl -fsS --max-time 5 "$url" 2>/dev/null | python3 -c \
      'import json, sys; h = json.load(sys.stdin); sys.exit(not (h["forcing"] and h["worker_alive"]))' \
      2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# chained with && because "set -e" does not work inside a function called by "if"
release() {
  git -C "$REPO" checkout --quiet --detach "$1" &&
    "$VENV/bin/pip" install -q -r "$REPO/api/requirements.txt" &&
    install -m 644 "$REPO/deploy/oracle/$SERVICE.service" "/etc/systemd/system/$SERVICE.service" &&
    systemctl daemon-reload &&
    systemctl restart "$SERVICE" &&
    healthy "$2" "$3"
}

main() {
  [[ $EUID -eq 0 ]] || die "run with sudo"
  local target=${1:-} url=$HEALTH tries=45
  [[ $target =~ ^[0-9a-f]{40}$ ]] || die "give the full commit id"
  if [[ ${2:-} == --test-rollback ]]; then
    url=http://127.0.0.1:9/health # nothing listens on port 9
    tries=3
  fi

  git -C "$REPO" fetch --quiet origin
  git -C "$REPO" cat-file -e "$target^{commit}" 2>/dev/null || die "no such commit on GitHub"
  local previous
  previous=$(git -C "$REPO" rev-parse HEAD)

  if release "$target" "$url" "$tries"; then
    echo "deploy: running $target"
    return 0
  fi
  echo "deploy: $target failed; going back to $previous" >&2
  if release "$previous" "$HEALTH" 45; then
    die "back on $previous, which is healthy"
  fi
  die "$previous is not healthy either; see: journalctl -u $SERVICE -n 50"
}

# one line, so bash has read all of it before a checkout can change this file
main "$@"; exit
