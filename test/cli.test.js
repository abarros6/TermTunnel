import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, chmodSync, rmSync, readlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A copy of the CLI with its own .env, and fake tailscale/qrencode first on PATH.
const root = realpathSync(mkdtempSync(join(tmpdir(), 'tt-cli-')));
after(() => rmSync(root, { recursive: true, force: true }));
for (const d of ['bin', 'fake', 'links']) mkdirSync(join(root, d));
const cli = join(root, 'bin', 'termtunnel');
copyFileSync(fileURLToPath(new URL('../bin/termtunnel', import.meta.url)), cli);
chmodSync(cli, 0o755);
const fake = (name, body) => {
  writeFileSync(join(root, 'fake', name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(root, 'fake', name), 0o755);
};
fake('qrencode', 'echo "[qr]"');
const run = (...args) => spawnSync(cli, args, { encoding: 'utf8', env: { ...process.env, PATH: `${join(root, 'fake')}:${process.env.PATH}` } });

test('url uses the port from .env, defaulting to 3000, and shows a QR code', () => {
  fake('tailscale', 'echo 100.64.0.1');
  assert.equal(run('url').stdout, 'http://100.64.0.1:3000\n[qr]\n');
  writeFileSync(join(root, '.env'), '# nothing set\n');
  assert.match(run('url').stdout, /:3000\n/);
  writeFileSync(join(root, '.env'), 'PORT="4567"\r\n');
  assert.match(run('url').stdout, /:4567\n/);
});

test('url fails clearly when Tailscale is not connected', () => {
  fake('tailscale', 'exit 1');
  const r = run('url');
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /Tailscale/);
});

test('link installs the command but never replaces something else', () => {
  const dir = join(root, 'links');
  assert.equal(run('link', dir).status, 0);
  assert.equal(readlinkSync(join(dir, 'termtunnel')), cli);
  assert.equal(run('link', dir).status, 0);
  rmSync(join(dir, 'termtunnel'));
  writeFileSync(join(dir, 'termtunnel'), 'mine');
  assert.equal(run('link', dir).status, 1);
});
