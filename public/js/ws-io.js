// Lowest-level module: owns the live WebSocket reference and the raw
// send helpers. Kept separate from connection.js (which owns connect/
// reconnect/status logic) so terminal.js can send input without importing
// connection.js and creating a cycle.
import { noteSend } from './perf.js';
import { latency } from './latency.js';

let ws = null;

export function getWs() {
  return ws;
}

export function setWs(v) {
  ws = v;
}

export function sendMsg(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
    if (obj.type === 'data') {
      noteSend();
      latency.keySent();
    }
    if (obj.type === 'ping') latency.pingSent();
    if (obj.type === 'scroll' || obj.type === 'history') latency.scrollSent();
  }
}

export function sendData(str) {
  sendMsg({ type: 'data', data: btoa(unescape(encodeURIComponent(str))) });
}
