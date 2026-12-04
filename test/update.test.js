import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from '../lib/routes.js';

// A throwaway "origin" and a clone of it, isolated from the user's git config.
const root = mkdtempSync(join(tmpdir(), 'tt-update-'));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, stdio: 'pipe' });
const origin = join(root, 'origin');
const clone = join(root, 'clone');
git(root, 'init', '-q', '-b', 'master', origin);
git(origin, 'commit', '-q', '--allow-empty', '-m', 'one');
git(root, 'clone', '-q', origin, clone);
after(() => rmSync(root, { recursive: true, force: true }));

async function check() {
  const server = express().use(createApiRouter({ __dirname: clone, port: 0 })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try { return await (await fetch(`http://127.0.0.1:${server.address().port}/api/check-update`)).json(); }
  finally { server.close(); }
}

function updateScript() {
  copyFileSync(fileURLToPath(new URL('../update.sh', import.meta.url)), join(clone, 'update.sh'));
  return spawnSync('bash', [join(clone, 'update.sh')], { env, input: 'n\n', encoding: 'utf8' }).stdout;
}

test('a copy that is only ahead of master counts as up to date', async () => {
  git(clone, 'commit', '-q', '--allow-empty', '-m', 'local work');
  assert.deepEqual(await check(), { upToDate: true, behind: 0 });
  assert.match(updateScript(), /Already up to date/);
});

test('new commits on master are reported', async () => {
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'two');
  const r = await check();
  assert.equal(r.upToDate, false);
  assert.equal(r.behind, 1);
  assert.match(updateScript(), /1 new commit/);
});
