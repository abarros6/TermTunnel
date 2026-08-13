import 'dotenv/config';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import * as tmux from './lib/tmux.js';
import { createApiRouter } from './lib/routes.js';
import { createWsHandler } from './lib/wsHandler.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 3000;
const SHELL = process.env.SHELL || '/bin/zsh';

console.log(`[TermTunnel] tmux prefix: ${JSON.stringify(tmux.keybinds.prefix)}, keybinds:`,
  Object.fromEntries(Object.entries(tmux.keybinds).map(([k, v]) => [k, JSON.stringify(v)])));

const app = express();
app.use(express.static(resolve(__dirname, 'public')));
app.use(createApiRouter({ __dirname, port: PORT }));

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', createWsHandler({ shell: SHELL }));

server.listen(PORT, () => {
  console.log(`[TermTunnel] Server listening on http://localhost:${PORT}`);
  console.log(`[TermTunnel] Shell: ${SHELL}`);
  console.log(`[TermTunnel] Session persistence: ${tmux.tmuxPath ? `tmux at ${tmux.tmuxPath}` : 'none (tmux not found)'}`);
});
