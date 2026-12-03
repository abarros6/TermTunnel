// Always-on browser protections. Any web page can open a WebSocket to any address
// the browser can reach, so the network-level access rules are not enough.
//   - Origin, when a browser sends one, must match the Host it is talking to.
//   - Host must be a name an outside website cannot point at this machine
//     (DNS rebinding): an IP address, a single-label name, *.local, *.ts.net,
//     or a name listed in TERMTUNNEL_ALLOWED_HOSTS.
import { isIP } from 'node:net';

function parseHost(host) {
  try { return new URL(`http://${host}`); } catch { return null; }
}

export function createOriginCheck(extraHosts = '') {
  const extra = new Set(extraHosts.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));

  function isAllowed(req) {
    const { host, origin } = req.headers;
    const parsed = host ? parseHost(host) : null;
    if (!parsed) return false;
    const name = parsed.hostname.replace(/^\[|\]$/g, '');
    const trusted = isIP(name) !== 0 || !name.includes('.') ||
      name.endsWith('.local') || name.endsWith('.ts.net') || extra.has(name);
    if (!trusted) return false;
    if (origin === undefined) return true; // non-browser clients, plain navigation
    try { return new URL(origin).host === new URL(`${new URL(origin).protocol}//${host}`).host; }
    catch { return false; }
  }

  return {
    isAllowed,
    http(req, res, next) {
      if (isAllowed(req)) return next();
      res.status(403).type('text/plain').send('Forbidden');
    },
  };
}
