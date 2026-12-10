# Securing TermTunnel

TermTunnel gives out a shell, and unless configured it listens on **every network interface with no login**, relying on Tailscale for protection. That only holds if nothing else can reach the port. On a machine on a home or office network, anyone on that LAN can also reach it. Two settings fix this. `setup.sh` offers to add them for you; on an existing install run `bash scripts/configure-access.sh` and restart. Or put them in `.env` (gitignored) by hand:

```
# Bind only to loopback and this machine's Tailscale addresses (not the LAN).
TERMTUNNEL_HOST=127.0.0.1,100.x.y.z,fd7a:115c:a1e0::xxxx:xxxx     # from: tailscale ip -4 ; tailscale ip -6

# Only devices owned by these Tailscale logins may connect.
TERMTUNNEL_ALLOWED_LOGINS=you@example.com
```

Restart the service after changing `.env`: `launchctl kickstart -k gui/$(id -u)/com.termtunnel.server`.

## What this does not cover
- There is one trust level: whoever gets in has your shell, and can list and end sessions. There are no per-user accounts or passwords.
- Traffic is plain HTTP and WebSocket. On the tailnet, Tailscale (WireGuard) encrypts it; on any other network it is readable. Do not forward the port or publish it through a tunnel.
- Processes already running on the Mac can connect over loopback.

## Always on: browser request checks (`lib/origin.js`)
A web page you visit can try to connect to TermTunnel from your own browser. Requests whose `Origin` does not match the `Host` are refused, and so are unfamiliar `Host` names (DNS rebinding). IP addresses, single-word machine names, `*.local` and `*.ts.net` work without setup. To use any other domain, set `TERMTUNNEL_ALLOWED_HOSTS=term.example.com` in `.env`.

## How the identity check works (`lib/access.js`)
For every HTTP request and WebSocket upgrade it looks at the real socket address, not at headers a client could forge:
- loopback client: allowed (processes on this machine), unless the request carries `Tailscale-*` or non-loopback `X-Forwarded-For` headers, which would mean a proxy is relaying a remote user;
- Tailscale address (100.64.0.0/10 or fd7a:115c:a1e0::/48): `tailscale whois` names the device owner; allowed only if that login is on the list; tagged or unknown devices are denied;
- anything else: denied. A failed or slow (3s) lookup also denies.

URLs do not change: `http://<tailscale ip>:3000` and `http://<machine name>:3000` keep working on the phone.

## Gotchas found while building this
- **The Tailscale CLI hangs when `TERM` is unset**, which is the case under launchd. `lib/access.js` sets `TERM=dumb` for its lookups. If you replace the lookup, keep a timeout.
- **`tailscale serve` is not a drop-in alternative**: it only answers for hostnames, so `http://100.x.y.z:3000` (what `setup.sh` tells you to use) returns 404 behind it.
- **After a reboot** the Tailscale address may not exist yet; the server keeps retrying every 5s and serves on loopback meanwhile.
- `/api/peers` shells out to a `tailscale` binary on PATH, which launchd does not have, so peer discovery returns an empty list under launchd. This is unrelated to the access check. The check uses the macOS app's command line, or `tailscale` from PATH; set `TAILSCALE_BIN` if it is elsewhere.
- The macOS application firewall is a useful second layer but is off by default.

## Roll back
Delete the two lines from `.env` and restart the service. Behaviour returns to all interfaces with no check.

## Tests
`npm test` (Node's built-in runner) covers the access rules with a stubbed lookup, plus the origin and message checks and session name validation.
