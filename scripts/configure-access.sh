#!/usr/bin/env bash
# Limits TermTunnel to your own Tailscale account by adding two lines to .env.
# Usage: bash scripts/configure-access.sh [--yes] [env file]
# Exit status: 0 configured (now or already), 2 left open to the whole network.
set -uo pipefail

YES=false
if [[ "${1:-}" == "--yes" ]]; then YES=true; shift; fi
ENV_FILE="${1:-$(cd "$(dirname "$0")/.." && pwd)/.env}"

if grep -qE '^(TERMTUNNEL_HOST|TERMTUNNEL_ALLOWED_LOGINS)=.' "$ENV_FILE" 2>/dev/null; then
  echo "Access is already configured in $ENV_FILE."
  exit 0
fi

left_open() {
  echo "$1"
  echo "Anyone who can reach this machine on the network can open a shell. See SECURITY.md."
  exit 2
}

APP=/Applications/Tailscale.app/Contents/MacOS/Tailscale
TS="${TAILSCALE_BIN:-}"
if [[ -z "$TS" ]]; then
  if [[ -x "$APP" ]]; then TS="$APP"; else TS="$(command -v tailscale || true)"; fi
fi
[[ -n "$TS" ]] || left_open "Tailscale was not found."

# The Tailscale app's command line hangs when TERM is unset.
export TERM="${TERM:-dumb}"
IP4="$("$TS" ip -4 2>/dev/null | head -1)"
[[ -n "$IP4" ]] || left_open "Tailscale is not connected."
IP6="$("$TS" ip -6 2>/dev/null | head -1)"
# The same lookup the server uses, so a login that works here works there.
LOGIN="$("$TS" whois --json "$IP4" 2>/dev/null | node -e '
  let s = "";
  process.stdin.on("data", (d) => { s += d; }).on("end", () => {
    try { process.stdout.write(JSON.parse(s).UserProfile.LoginName); } catch {}
  });')"
[[ -n "$LOGIN" && "$LOGIN" != "tagged-devices" ]] || left_open "Could not tell which Tailscale account owns this machine."

if [[ "$YES" != true ]]; then
  [[ -t 0 ]] || left_open "Not running interactively, so nothing was changed."
  read -r -p "Only allow devices signed in to Tailscale as $LOGIN? [Y/n] " answer
  [[ -z "$answer" || "$answer" =~ ^[Yy] ]] || left_open "Left open, as you chose."
fi

{
  printf '\n# Added by setup: only your Tailscale devices may connect (see SECURITY.md)\n'
  printf 'TERMTUNNEL_HOST=127.0.0.1,%s%s\n' "$IP4" "${IP6:+,$IP6}"
  printf 'TERMTUNNEL_ALLOWED_LOGINS=%s\n' "$LOGIN"
} >> "$ENV_FILE"
echo "Access limited to Tailscale devices of $LOGIN."
