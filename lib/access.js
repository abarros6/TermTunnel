// Opt-in access control for TermTunnel, based on WHO is connecting, as reported by Tailscale.
//
// Enabled by setting TERMTUNNEL_ALLOWED_LOGINS (comma-separated Tailscale logins) in .env. When unset,
// nothing is enforced and behaviour is unchanged. Pair it with TERMTUNNEL_HOST (see server.js) so the
// port is only bound to loopback and the Tailscale addresses, not to the LAN.
//
// Per connection, using the real socket address (not headers a client could forge):
//   - loopback client   -> allowed (processes on this machine), unless it carries Tailscale or
//                          forwarding markers that suggest a proxy is relaying a remote user
//   - Tailscale address -> `tailscale whois` names the owner; allowed only if that login is on the list
//   - anything else     -> denied
// Fails closed: a failed or slow whois lookup (3s timeout) denies the connection.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';

// The macOS app keeps its command line inside the bundle; elsewhere it is on PATH.
const MAC_APP_CLI = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';
const defaultBin = () => process.env.TAILSCALE_BIN || (existsSync(MAC_APP_CLI) ? MAC_APP_CLI : 'tailscale');

const LOOPBACK = new Set(['127.0.0.1', '::1']);
const TAILNET_V4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./; // 100.64.0.0/10
const TAILNET_V6 = /^fd7a:115c:a1e0:/i;

export const normalizeAddr = (a) => String(a ?? '').replace(/^::ffff:/i, '');

export function parseAllowed(raw) {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Asks the local Tailscale which user owns `ip`. Resolves to a lower-cased login, or null. */
export function tailscaleWhois(ip, { bin = defaultBin(), timeoutMs = 3000, exec = execFile } = {}) {
  return new Promise((resolve) => {
    exec(
      bin,
      ['whois', '--json', ip],
      // The Tailscale CLI hangs when TERM is unset, which is the case under launchd.
      { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 1 << 20, env: { ...process.env, TERM: process.env.TERM || 'dumb' } },
      (err, stdout) => {
        if (err) return resolve(null);
        try {
          const login = JSON.parse(stdout)?.UserProfile?.LoginName;
          resolve(login ? String(login).toLowerCase() : null);
        } catch {
          resolve(null);
        }
      },
    );
  });
}

/** Returns null (no enforcement) when no logins are configured. `whois` and `now` are injectable for tests. */
export function createAccessGuard(raw, { whois = tailscaleWhois, ttlMs = 60_000, negativeTtlMs = 5_000, now = Date.now } = {}) {
  const allowed = parseAllowed(raw);
  if (allowed.length === 0) return null;
  const cache = new Map(); // ip -> { at, ttl, promise }

  function lookup(ip) {
    const hit = cache.get(ip);
    if (hit && now() - hit.at < hit.ttl) return hit.promise;
    const entry = { at: now(), ttl: ttlMs, promise: null };
    entry.promise = Promise.resolve(whois(ip)).then(
      (login) => {
        if (!login) entry.ttl = negativeTtlMs;
        return login ?? null;
      },
      () => {
        entry.ttl = negativeTtlMs;
        return null;
      },
    );
    cache.set(ip, entry);
    return entry.promise;
  }

  async function check(req) {
    const addr = normalizeAddr(req.socket?.remoteAddress);
    if (LOOPBACK.has(addr)) {
      const h = req.headers ?? {};
      const relayed = Object.keys(h).some((k) => k.startsWith('tailscale-')) || (h['x-forwarded-for'] && !LOOPBACK.has(String(h['x-forwarded-for']).split(',')[0].trim()));
      return relayed ? { ok: false, reason: 'relayed request' } : { ok: true, who: 'local' };
    }
    if (TAILNET_V4.test(addr) || TAILNET_V6.test(addr)) {
      const login = await lookup(addr);
      if (!login) return { ok: false, reason: 'unknown tailnet device' };
      return allowed.includes(login) ? { ok: true, who: login } : { ok: false, reason: 'login not allowed' };
    }
    return { ok: false, reason: 'address not allowed' };
  }

  return {
    count: allowed.length,
    check,
    /** Express middleware. */
    async http(req, res, next) {
      const r = await check(req);
      if (r.ok) return next();
      res.status(403).type('text/plain').send('Forbidden');
    },
    /** ws `verifyClient` (callback form): WebSocket upgrades bypass Express middleware. */
    verifyClient({ req }, cb) {
      check(req).then(
        (r) => cb(r.ok, 401, 'Unauthorized'),
        () => cb(false, 401, 'Unauthorized'),
      );
    },
  };
}
