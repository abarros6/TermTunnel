// WebSocket connection lifecycle: connect/reconnect/backoff, status dot,
// reconnect toast, the connect overlay, and background/foreground handling.
import { getWs, setWs, sendMsg } from './ws-io.js';
import { createHeartbeat } from './heartbeat.js';
import { term, doFit } from './terminal.js';
import { resetScroll, onHistory } from './scroll.js';
import { loadSettings, loadConn } from './settings-store.js';
import { noteReceive } from './perf.js';
import { latency } from './latency.js';

const MAX_RECONNECT = 5;
const RECONNECT_CAP = 15000;

const ORIGIN_HOST = window.location.hostname;
const ORIGIN_PORT = window.location.port || '3000';

let reconnectAttempts = 0;
let reconnectTimer = null;
let wasConnected = false; // tracks if we've ever reached 'connected' state
let keybinds = {}; // updated on connect from server

export function getKeybinds() {
  return keybinds;
}

export function wasEverConnected() {
  return wasConnected;
}

// ── Status dot ───────────────────────────────────────────
const dot = document.getElementById('status-dot');
export function setStatus(state) {
  dot.className = state || '';
}

function applyKeybinds(kb) {
  keybinds = kb;
  document.querySelectorAll('[data-tmux-cmd]').forEach(el => {
    const seq = kb[el.dataset.tmuxCmd];
    if (seq !== undefined) el.dataset.send = seq;
  });
}

// ── Reconnect toast ───────────────────────────────────────
const reconnectToast = document.getElementById('reconnect-toast');
function showReconnectToast(msg) {
  reconnectToast.textContent = msg;
  reconnectToast.classList.add('visible');
}
function hideReconnectToast() {
  reconnectToast.classList.remove('visible');
}

// ── Heartbeat ────────────────────────────────────────────
// A socket can die without ever firing onclose (network switch, sleeping
// phone). When pings go unanswered, replace it.
const heartbeat = createHeartbeat({
  ping: () => sendMsg({ type: 'ping' }),
  onDead: () => {
    resetScroll();
    reconnectAttempts = 0;
    showReconnectToast('Reconnecting…');
    connect(loadConn().session || 'termtunnel');
  },
});

// ── Overlay helpers ───────────────────────────────────────
export function showOverlay() {
  clearTimeout(reconnectTimer);
  reconnectAttempts = 0;
  setError('');
  document.getElementById('connect-overlay').classList.remove('hidden');
}
export function hideOverlay() {
  document.getElementById('connect-overlay').classList.add('hidden');
}
export function setError(msg) {
  document.getElementById('connect-error').textContent = msg;
}

// ── WebSocket connection ──────────────────────────────────
// onOutput, if given, runs once the first output has been drawn.
export function connect(session = 'termtunnel', onOutput) {
  clearTimeout(reconnectTimer);
  heartbeat.stop();
  const prevWs = getWs();
  if (prevWs) { prevWs.onclose = prevWs.onmessage = prevWs.onerror = null; prevWs.close(); setWs(null); }

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${ORIGIN_HOST}:${ORIGIN_PORT}/ws?session=${encodeURIComponent(session)}&flow=1&cols=${term.cols}&rows=${term.rows}`;

  setStatus('connecting');
  setError('');

  let ws;
  try {
    ws = new WebSocket(url);
    setWs(ws);
  } catch (e) {
    setError('Invalid host/port');
    setStatus('error');
    return;
  }

  ws.onopen = () => {
    reconnectAttempts = 0;
  };

  // Tell the server what has been drawn, so it never runs far ahead of us.
  let drawn = 0;
  const onDrawn = (n) => {
    drawn += n;
    if (drawn >= 8192 && getWs() === ws) {
      sendMsg({ type: 'ack', chars: drawn });
      drawn = 0;
    }
  };

  ws.onmessage = (ev) => {
    heartbeat.received();
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.type === 'pong') {
      latency.pong();
    } else if (msg.type === 'history') {
      onHistory(msg.data === null ? null : decodeURIComponent(escape(atob(msg.data))), msg.rows);
    } else if (msg.type === 'data') {
      const decoded = decodeURIComponent(escape(atob(msg.data)));
      noteReceive();
      term.write(decoded, () => {
        onDrawn(decoded.length);
        requestAnimationFrame(() => latency.drawn()); // after it is painted
        onOutput?.();
        onOutput = null;
      });
    } else if (msg.type === 'status') {
      if (msg.data === 'connected') {
        wasConnected = true;
        heartbeat.start();
        if (msg.keybinds) applyKeybinds(msg.keybinds);
        setError('');
        hideOverlay();
        hideReconnectToast();
        setStatus('connected');
        doFit();
        term.focus();
      } else if (msg.data === 'disconnected') {
        if (getWs()) getWs().onclose = null;
        heartbeat.stop();
        setStatus('idle');
        resetScroll();
        scheduleReconnect();
      }
    } else if (msg.type === 'error') {
      setError(msg.data);
      setStatus('error');
      term.writeln(`\r\n\x1b[31m[error] ${msg.data}\x1b[0m`);
    }
  };

  ws.onerror = () => {
    setStatus('error');
  };

  ws.onclose = () => {
    heartbeat.stop();
    resetScroll();
    setStatus('error');
    scheduleReconnect();
  };
}

// Reset backoff state and connect — used for user-initiated (re)connects.
export function reconnect(session = 'termtunnel', onOutput) {
  reconnectAttempts = 0;
  connect(session, onOutput);
}

// Cleanly tear down the socket without triggering auto-reconnect — used when
// the user explicitly switches sessions.
export function disconnect() {
  heartbeat.stop();
  const ws = getWs();
  if (ws) { ws.onclose = null; ws.close(); setWs(null); }
  wasConnected = false;
  setStatus('idle');
}

// ── Auto-reconnect ────────────────────────────────────────
function scheduleReconnect() {
  if (!document.getElementById('connect-overlay').classList.contains('hidden')) return;
  const s = loadSettings();
  if (!s.autoReconnect) return;
  if (reconnectAttempts >= MAX_RECONNECT) {
    hideReconnectToast();
    showOverlay();
    return;
  }
  const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), RECONNECT_CAP);
  reconnectAttempts++;
  showReconnectToast(`Reconnecting ${reconnectAttempts}/${MAX_RECONNECT}…`);
  setStatus('connecting');
  reconnectTimer = setTimeout(() => {
    const { session } = loadConn();
    connect(session || 'termtunnel');
  }, delay);
}

// ── Background / foreground handling ─────────────────────
// When iOS backgrounds the app the WebSocket is likely killed.
// When the user returns, silently reconnect without showing the overlay.
document.addEventListener('visibilitychange', () => {
  // Timers are unreliable in the background: stop, and check afresh on return.
  if (document.visibilityState === 'hidden') heartbeat.stop();
  if (document.visibilityState === 'visible' && wasConnected) {
    const ws = getWs();
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      clearTimeout(reconnectTimer);
      reconnectAttempts = 0;
      const { session } = loadConn();
      connect(session || 'termtunnel');
    } else if (ws.readyState === WebSocket.OPEN) {
      heartbeat.start();
      heartbeat.probe();
    }
  }
});
