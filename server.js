import 'dotenv/config';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import * as tmux from './lib/tmux.js';
import { createApiRouter } from './lib/routes.js';
import { createWsHandler } from './lib/wsHandler.js';
import { createAccessGuard, tailscaleWhois } from './lib/access.js';
import { createOriginCheck } from './lib/origin.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 3000;
const SHELL = process.env.SHELL || '/bin/zsh';
// Optional hardening (see lib/access.js and SECURITY.md). Defaults keep the old behaviour:
// all network interfaces, no access check.
//   TERMTUNNEL_HOST            comma-separated addresses to bind, e.g. "127.0.0.1,100.x.y.z"
//   TERMTUNNEL_ALLOWED_LOGINS  comma-separated Tailscale logins allowed to connect
const HOSTS = (process.env.TERMTUNNEL_HOST || '').split(',').map((s) => s.trim()).filter(Boolean);
const guard = createAccessGuard(process.env.TERMTUNNEL_ALLOWED_LOGINS);

console.log(`[TermTunnel] tmux prefix: ${JSON.stringify(tmux.keybinds.prefix)}, keybinds:`,
  Object.fromEntries(Object.entries(tmux.keybinds).map(([k, v]) => [k, JSON.stringify(v)])));

const originCheck = createOriginCheck(process.env.TERMTUNNEL_ALLOWED_HOSTS);

const app = express();
app.use(originCheck.http);
if (guard) app.use(guard.http);
app.use(express.static(resolve(__dirname, 'public')));
app.use(createApiRouter({ __dirname, port: PORT }));

const wsHandler = createWsHandler({ shell: SHELL });

function startListener(host) {
  const server = createServer(app);
  const verifyClient = (info, cb) => {
    if (!originCheck.isAllowed(info.req)) return cb(false, 403, 'Forbidden');
    if (guard) return guard.verifyClient(info, cb);
    cb(true);
  };
  // Compress bulk output (it matters on cellular); small messages such as
  // keystroke echo stay uncompressed. No history is kept between messages, so
  // one message's size says nothing about another's content.
  const perMessageDeflate = {
    threshold: 512,
    serverNoContextTakeover: true,
    clientNoContextTakeover: true,
    zlibDeflateOptions: { level: 3 },
  };
  const wss = new WebSocketServer({ server, path: '/ws', verifyClient, maxPayload: 1 << 20, perMessageDeflate });
  wss.on('connection', wsHandler);
  // ws re-emits the HTTP server's errors on the wss; without a listener that would throw. The server's own
  // 'error' handler below deals with them.
  wss.on('error', () => {});
  server.on('error', (err) => {
    // A Tailscale address does not exist until Tailscale is up (e.g. right after boot): keep retrying.
    if (err.code === 'EADDRNOTAVAIL' && host) {
      console.warn(`[TermTunnel] ${host} not available yet, retrying in 5s`);
      setTimeout(() => server.listen(PORT, host), 5000);
    } else {
      throw err;
    }
  });
  const onListening = () => {
    console.log(`[TermTunnel] Server listening on ${host ?? 'all interfaces'}:${PORT}`);
  };
  if (host) server.listen(PORT, host, onListening);
  else server.listen(PORT, onListening);
}

if (HOSTS.length > 0) HOSTS.forEach(startListener);
else startListener(undefined);

console.log(`[TermTunnel] Shell: ${SHELL}`);
console.log(`[TermTunnel] Session persistence: ${tmux.tmuxPath ? `tmux at ${tmux.tmuxPath}` : 'none (tmux not found)'}`);
console.log(`[TermTunnel] Access: ${guard ? `restricted to ${guard.count} Tailscale login(s)` : 'NO RESTRICTION'}`);
if (!guard && HOSTS.length === 0) {
  console.warn('[TermTunnel] WARNING: this gives a shell to anyone who can reach the port on any network interface. Set TERMTUNNEL_HOST and TERMTUNNEL_ALLOWED_LOGINS (see SECURITY.md).');
}
if (guard) {
  // Startup self-check: confirm Tailscale identity lookups work in this environment (e.g. under launchd).
  const probe = HOSTS.map((h) => h.replace(/^::ffff:/i, '')).find((h) => /^100\./.test(h) || /^fd7a:/i.test(h));
  if (probe) {
    tailscaleWhois(probe).then((login) =>
      console.log(login
        ? `[TermTunnel] Identity lookup OK (${probe} -> ${login})`
        : '[TermTunnel] ERROR: Tailscale identity lookup failed. Remote connections will be DENIED. Check TAILSCALE_BIN.'));
  }
}
