// WebSocket connection handler: runs a tmux client (or shell) in a pty
// and bridges terminal I/O over the socket.
import pty from 'node-pty';
import * as tmux from './tmux.js';
import { createOutputBatcher } from './outputBatcher.js';
import { parseClientMessage } from './protocol.js';

export function createWsHandler({ shell }) {
  return function onConnection(ws, req) {
    const url = new URL(req.url, 'http://localhost');
    const requestedSession = url.searchParams.get('session') || 'termtunnel';

    const send = (obj) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
    };

    if (!tmux.isValidSessionName(requestedSession)) {
      console.warn(`[WS] Rejected connection with invalid session name: ${JSON.stringify(requestedSession)}`);
      send({ type: 'error', data: 'Invalid session name' });
      ws.close();
      return;
    }
    const sessionName = requestedSession;

    console.log(`[WS] Client connected from ${req.socket.remoteAddress}`);

    // Run tmux in the pty (a plain shell only when tmux is missing).
    const attach = tmux.tmuxPath ? tmux.buildAttachArgs(sessionName) : null;
    const isGrouped = attach?.isGrouped ?? false;
    const phoneSession = attach?.phoneSession ?? null;
    const launch = attach ? tmux.buildLaunch(shell, tmux.tmuxPath, attach.args) : { file: shell, args: [] };

    let ptyProcess;
    try {
      ptyProcess = pty.spawn(launch.file, launch.args, {
        name: 'xterm-256color',
        cols: 80,
        rows: 24,
        cwd: process.env.HOME,
        env: tmux.buildPtyEnv(process.env, shell),
      });
    } catch (err) {
      console.error(`[PTY] Could not start ${launch.file}: ${err.message}`);
      send({ type: 'error', data: 'Could not start a shell on the server (see server log)' });
      ws.close();
      return;
    }

    send({ type: 'status', data: 'connected', keybinds: tmux.keybinds });

    // For grouped sessions, keep the active pane zoomed so the phone sees a
    // full-screen view. Re-check on every resize (keyboard open/close,
    // orientation change) since tmux may unzoom when dimensions change.
    // Cache isMultiPane after first successful check to avoid repeated list-panes.
    let isMultiPane = null; // null = unknown, true/false = cached

    function ensureZoomed() {
      if (!isGrouped || !tmux.tmuxPath) return;
      if (isMultiPane === null) {
        isMultiPane = tmux.isMultiPane(phoneSession);
        if (isMultiPane === null) return; // session not ready yet, retry next resize
      }
      if (isMultiPane && !tmux.isZoomed(phoneSession)) {
        tmux.setZoomed(phoneSession);
      }
    }

    const output = createOutputBatcher((text) => {
      send({ type: 'data', data: Buffer.from(text).toString('base64') });
    });
    ptyProcess.onData(output.push);

    ptyProcess.onExit(() => {
      console.log('[PTY] Process exited');
      send({ type: 'status', data: 'disconnected' });
      ws.close();
    });

    ws.on('message', (raw) => {
      const msg = parseClientMessage(raw);
      if (!msg) return;

      if (msg.type === 'data') {
        ptyProcess.write(Buffer.from(msg.data, 'base64').toString());
      } else {
        ptyProcess.resize(msg.cols, msg.rows);
        ensureZoomed();
      }
    });

    ws.on('close', (code) => {
      console.log(`[WS] Client disconnected (${code})`);
      output.stop();
      ptyProcess.kill();
      // Restore the original session's zoom state if the phone left it zoomed
      if (tmux.tmuxPath && tmux.isZoomed(sessionName)) {
        tmux.setZoomed(sessionName);
      }
    });

    ws.on('error', (err) => {
      console.error('[WS] Error:', err.message);
    });
  };
}
