import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAttachArgs, buildPtyEnv, buildLaunch } from '../lib/tmux.js';

test('attach args force UTF-8 and keep names as single arguments', () => {
  const name = `tt-loop-absent-${process.pid}`;
  assert.deepEqual(buildAttachArgs(name).args, ['-u', 'new-session', '-s', name, '-e', 'TERMTUNNEL=1']);
  assert.throws(() => buildAttachArgs('a; rm -rf ~'));
});

test('pty env drops the parent tmux, and fills in shell and locale', () => {
  const env = buildPtyEnv({ TMUX: '/x', TMUX_PANE: '%1', HOME: '/h' }, '/bin/zsh');
  assert.deepEqual(env, { HOME: '/h', SHELL: '/bin/zsh', TERMTUNNEL: '1', LANG: 'en_US.UTF-8' });
  assert.equal(buildPtyEnv({ LANG: 'fr_FR.UTF-8' }, '/bin/sh').LANG, 'fr_FR.UTF-8');
  assert.equal(buildPtyEnv({ LC_ALL: 'C' }, '/bin/sh').LANG, undefined);
});

test('launch goes through the shell without interpolating arguments', () => {
  assert.deepEqual(buildLaunch('/bin/zsh', '/x/tmux', ['-u', 'new-session']),
    { file: '/bin/zsh', args: ['-i', '-c', 'exec "$0" "$@"', '/x/tmux', '-u', 'new-session'] });
  assert.deepEqual(buildLaunch('/opt/bin/fish', '/x/tmux', ['-u']), { file: '/x/tmux', args: ['-u'] });
});
