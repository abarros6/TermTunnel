// WebSocket connection handler: runs a tmux client (or shell) in a pty
// and bridges terminal I/O over the socket.
import pty from 'node-pty';
import * as tmux from './tmux.js';
import { createOutputBatcher } from './outputBatcher.js';
import { createZoomKeeper } from './zoom.js';
import { createScroller } from './scroll.js';
import { createFlowControl } from './flow.js';
import { parseClientMessage } from './protocol.js';

// The client's terminal size, so the first screen is not drawn at 80x24 and
// then redrawn. Held to the same limits as a resize message.
function initialSize(params) {
  const size = parseClientMessage(JSON.stringify({
    type: 'resize', cols: Number(params.get('cols')), rows: Number(params.get('rows')),
  }));
  return size ? { cols: size.cols, rows: size.rows } : { cols: 80, rows: 24 };
}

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
        ...initialSize(url.searchParams),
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
    // full-screen view. Re-checked on every resize (keyboard open/close,
    // orientation change) since tmux may unzoom when dimensions change.
    const ensureZoomed = isGrouped ? createZoomKeeper(phoneSession, tmux) : () => {};

    const scroller = attach ? createScroller(phoneSession ?? sessionName, tmux.runAsync, {
      capture: tmux.capture,
      write: (text) => ptyProcess.write(text),
    }) : null;

    // Drop clients that vanished without closing, so their tmux client goes too.
    let alive = true;
    ws.on('pong', () => { alive = true; });
    const reaper = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30_000);

    // Only for clients that say they acknowledge output: a page loaded before
    // this existed would otherwise stall.
    const flow = url.searchParams.get('flow') === '1'
      ? createFlowControl({ pause: () => ptyProcess.pause(), resume: () => ptyProcess.resume() })
      : null;

    const output = createOutputBatcher((text) => {
      flow?.sent(text.length);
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
        const text = Buffer.from(msg.data, 'base64').toString();
        const write = () => ptyProcess.write(text);
        if (scroller) scroller.input(write);
        else write();
      } else if (msg.type === 'ack') {
        flow?.ack(msg.chars);
      } else if (msg.type === 'ping') {
        send({ type: 'pong' });
      } else if (msg.type === 'history') {
        Promise.resolve(scroller?.history() ?? null).then((h) => send(h
          ? { type: 'history', rows: h.rows, data: Buffer.from(h.text).toString('base64') }
          : { type: 'history', data: null }));
      } else if (msg.type === 'scroll') {
        scroller?.scroll(msg.lines);
      } else if (msg.type === 'scroll-end') {
        scroller?.end();
      } else {
        ptyProcess.resize(msg.cols, msg.rows);
        ensureZoomed();
      }
    });

    ws.on('close', async (code) => {
      console.log(`[WS] Client disconnected (${code})`);
      clearInterval(reaper);
      output.stop();
      scroller?.end();
      ptyProcess.kill();
      // Restore the original session's zoom state if the phone left it zoomed
      if (tmux.tmuxPath && await tmux.isZoomed(sessionName)) {
        await tmux.setZoomed(sessionName);
      }
    });

    ws.on('error', (err) => {
      console.error('[WS] Error:', err.message);
    });
  };
}
