// Dev-only input-latency instrumentation. Off by default — enable with
// ?perf=1 (persists to localStorage) or by setting
// localStorage.termtunnel_perf = '1' manually. When disabled, every call
// here is a single boolean check, so it's safe to leave inline in the
// keyboard hot path permanently.
const STORAGE_KEY = 'termtunnel_perf';

const params = new URLSearchParams(location.search);
if (params.has('perf')) {
  localStorage.setItem(STORAGE_KEY, params.get('perf') === '0' ? '0' : '1');
}

export const PERF_ON = localStorage.getItem(STORAGE_KEY) === '1';

if (PERF_ON) {
  console.log('[perf] TermTunnel latency instrumentation enabled (localStorage.termtunnel_perf=1)');
}

// Marks the moment a keystroke started (pointerdown). Returns -1 when
// disabled so downstream checkpoint calls become no-ops.
export function markStart() {
  return PERF_ON ? performance.now() : -1;
}

// Logs elapsed time since t0 under a label. No-op if perf is off or t0 is -1.
export function checkpoint(t0, label) {
  if (!PERF_ON || t0 < 0) return;
  console.log(`[perf] ${label}: +${(performance.now() - t0).toFixed(1)}ms`);
}

// Round-trip approximation: stamps the last outbound send time, and on the
// next inbound terminal-output frame logs the gap. This is a rough manual
// tool (type into `cat` and read the console) — it doesn't correlate
// individual keystrokes with individual output frames.
let lastSendAt = -1;

export function noteSend() {
  if (PERF_ON) lastSendAt = performance.now();
}

export function noteReceive() {
  if (!PERF_ON || lastSendAt < 0) return;
  console.log(`[perf] send → terminal output: +${(performance.now() - lastSendAt).toFixed(1)}ms`);
  lastSendAt = -1;
}
