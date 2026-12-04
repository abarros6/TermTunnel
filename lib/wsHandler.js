// WebSocket connection handler: spawns a pty, attaches it to a tmux session,
// and bridges terminal I/O over the socket.
import pty from 'node-pty';
import * as tmux from './tmux.js';
import { parseClientMessage } from './protocol.js';

const FLUSH_MS = 16;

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

    let ptyProcess;
    try {
      ptyProcess = pty.spawn(shell, [], {
        name: 'xterm-256color',
        cols: 80,
        rows: 24,
        cwd: process.env.HOME,
        env: { ...process.env, TERMTUNNEL: '1' },
      });
    } catch (err) {
      console.error(`[PTY] Could not start ${shell}: ${err.message}`);
      send({ type: 'error', data: 'Could not start a shell on the server (see server log)' });
      ws.close();
      return;
    }

    // Attach to (or create) tmux session. If the target session already
    // exists, use a grouped session so the phone gets its own terminal size
    // and doesn't resize the original.
    let isGrouped = false;
    let phoneSession = null;
    if (tmux.tmuxPath) {
      const attach = tmux.buildAttachCommand(sessionName);
      isGrouped = attach.isGrouped;
      phoneSession = attach.phoneSession;
      ptyProcess.write(attach.cmd);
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

    // Buffer PTY output and flush periodically to reduce WebSocket message rate
    let outputBuf = '';
    let flushTimer = null;
    function flushOutput() {
      flushTimer = null;
      if (outputBuf) {
        send({ type: 'data', data: Buffer.from(outputBuf).toString('base64') });
        outputBuf = '';
      }
    }
    ptyProcess.onData((data) => {
      outputBuf += data;
      if (!flushTimer) flushTimer = setTimeout(flushOutput, FLUSH_MS);
    });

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
      clearTimeout(flushTimer);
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
