// Validation for client -> server WebSocket messages. Returns a clean message,
// or null for anything malformed (which the caller drops).
const MAX_COLS = 1000;
const MAX_ROWS = 1000;

const isSize = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;

export function parseClientMessage(raw) {
  let msg;
  try { msg = JSON.parse(raw.toString()); } catch { return null; }
  if (msg?.type === 'data' && typeof msg.data === 'string') {
    return { type: 'data', data: msg.data };
  }
  if (msg?.type === 'resize' && isSize(msg.cols, MAX_COLS) && isSize(msg.rows, MAX_ROWS)) {
    return { type: 'resize', cols: msg.cols, rows: msg.rows };
  }
  if (msg?.type === 'scroll' && Number.isInteger(msg.lines) && isSize(Math.abs(msg.lines), MAX_ROWS)) {
    return { type: 'scroll', lines: msg.lines };
  }
  if (msg?.type === 'ack' && isSize(msg.chars, 1 << 24)) return { type: 'ack', chars: msg.chars };
  if (msg?.type === 'ping') return { type: 'ping' };
  if (msg?.type === 'history') return { type: 'history' };
  if (msg?.type === 'scroll-end') return { type: 'scroll-end' };
  return null;
}
