#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$REPO_DIR"

echo "Checking for updates…"
git fetch --quiet

BEHIND=$(git rev-list --count HEAD..origin/master)

if [ "$BEHIND" -eq 0 ]; then
  echo "Already up to date."
  exit 0
fi

echo ""
echo "  $BEHIND new commit$([ "$BEHIND" -eq 1 ] || echo 's'):"
echo ""
git log HEAD..origin/master --oneline | sed 's/^/  /'
echo ""

read -r -p "Apply update and restart server? [y/N] " answer
if [[ ! "$answer" =~ ^[Yy]$ ]]; then
  echo "Aborted."
  exit 0
fi

echo ""
echo "Pulling…"
OLD=$(git rev-parse HEAD)
git pull --quiet

if ! git diff --quiet "$OLD" HEAD -- package.json package-lock.json; then
  echo "Installing dependencies…"
  npm install --silent --no-audit --no-fund
fi

echo "Restarting server…"
case "$(uname)" in
  Darwin)
    launchctl kickstart -k "gui/$(id -u)/com.termtunnel.server" 2>/dev/null \
      || echo "  Note: launchctl restart failed — server may not be running via launchd."
    ;;
  Linux)
    systemctl --user restart termtunnel 2>/dev/null \
      || echo "  Note: systemctl restart failed — server may not be running via systemd."
    ;;
esac

echo "Done."
