// Runs against a real tmux on a private socket, so your sessions are untouched.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';

const dir = mkdtempSync('/tmp/tt-test-'); // short path: unix socket limit
process.env.TMUX_TMPDIR = dir;
delete process.env.TMUX;
const tmux = await import('../lib/tmux.js');
const skip = tmux.tmuxPath ? false : 'tmux not installed';
const raw = (...args) => execFileSync(tmux.tmuxPath, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
const all = () => raw('list-sessions', '-F', '#{session_name}').split('\n').sort();

after(() => {
  try { raw('kill-server'); } catch {}
  rmSync(dir, { recursive: true, force: true });
});

test('a name that is only a prefix never matches another session', { skip }, async () => {
  raw('new-session', '-d', '-s', 'tt-loop-project');
  raw('new-session', '-d', '-s', 'tt-loop-keep');
  assert.equal(tmux.hasSession('tt-loop-pro'), false);
  assert.equal(tmux.buildAttachArgs('tt-loop-pro').isGrouped, false);
  await assert.rejects(tmux.killSession('tt-loop-pro'));
  assert.deepEqual(all(), ['tt-loop-keep', 'tt-loop-project']);
});

test('killing a session also removes its phone copy', { skip }, async () => {
  raw('new-session', '-d', '-s', 'tt_ph_tt-loop-project', '-t', '=tt-loop-project');
  assert.deepEqual(await tmux.listSessions(), ['tt-loop-keep', 'tt-loop-project']);
  await tmux.killSession('tt-loop-project');
  assert.deepEqual(all(), ['tt-loop-keep']);
});
