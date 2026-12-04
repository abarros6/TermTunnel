// Measures connect time, keystroke echo latency and bulk output throughput
// against a private server and a private tmux socket (your sessions are never
// visible to it). Usage: npm run bench
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const PORT = Number(process.env.BENCH_PORT || 3917);
const root = fileURLToPath(new URL('..', import.meta.url));
const tmuxDir = mkdtempSync('/tmp/tt-bench-'); // short path: unix socket limit
const env = { ...process.env, PORT: String(PORT), TERMTUNNEL_HOST: '127.0.0.1', TERMTUNNEL_ALLOWED_LOGINS: '', TMUX_TMPDIR: tmuxDir };
delete env.TMUX;

const server = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', process.env.BENCH_LOG ? 'inherit' : 'ignore', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quantile = (xs, q) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * q)];

function client(session) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?session=${session}`);
  let buf = '';
  const stats = { messages: 0 };
  let waiter = null;
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type !== 'data') return;
    stats.messages++;
    buf += Buffer.from(m.data, 'base64').toString();
    if (waiter && waiter.match.test(buf)) { const w = waiter; waiter = null; w.done(); }
  });
  const send = (s) => ws.send(JSON.stringify({ type: 'data', data: Buffer.from(s).toString('base64') }));
  const waitFor = (match, ms = 20000) => new Promise((done, fail) => {
    buf = '';
    const t = setTimeout(() => fail(new Error(`timeout waiting for ${match}; got ${JSON.stringify(buf.slice(-1500))}`)), ms);
    waiter = { match, done: () => { clearTimeout(t); done(); } };
  });
  const open = new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  return { ws, send, waitFor, open, stats };
}

// Time from opening the socket until the shell inside tmux runs a command.
async function connect(session) {
  const t0 = performance.now();
  const c = client(session);
  const ready = c.waitFor(/READY-42/);
  await c.open;
  c.ws.send(JSON.stringify({ type: 'resize', cols: 50, rows: 40 }));
  c.send('echo READY-$((6*7))\r');
  await ready;
  return { c, ms: performance.now() - t0 };
}

try {
  for (let i = 0; ; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/health`); break; } catch (e) { if (i > 50) throw e; await sleep(100); }
  }
  const fresh = await connect('tt-loop-bench');
  fresh.c.ws.close();
  await sleep(500);
  const again = await connect('tt-loop-bench');
  const { c } = again;

  c.send('cat\r');
  await sleep(500);
  const echo = [];
  for (let i = 0; i < 60; i++) {
    const ch = 'qzxjv'[i % 5];
    const got = c.waitFor(new RegExp(ch));
    const t0 = performance.now();
    c.send(ch);
    await got;
    echo.push(performance.now() - t0);
    await sleep(60);
  }
  c.send('\x03');
  await sleep(300);

  const done = c.waitFor(/DONE-42/, 60000);
  const before = c.stats.messages;
  const t0 = performance.now();
  c.send('seq 1 300000; echo DONE-$((6*7))\r');
  await done;
  const bulk = performance.now() - t0;
  c.ws.close();

  const ms = (n) => `${n.toFixed(1)} ms`;
  console.log(`connect (new session):      ${ms(fresh.ms)}`);
  console.log(`connect (existing session): ${ms(again.ms)}`);
  console.log(`keystroke echo p50 / p95:   ${ms(quantile(echo, 0.5))} / ${ms(quantile(echo, 0.95))}`);
  console.log(`seq 1 300000:               ${ms(bulk)} (${c.stats.messages - before} messages)`);
} finally {
  server.kill();
  try { execFileSync('tmux', ['kill-server'], { env, stdio: 'ignore' }); } catch {}
  rmSync(tmuxDir, { recursive: true, force: true });
}
