import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = mkdtempSync(join(tmpdir(), 'tt-access-'));
after(() => rmSync(root, { recursive: true, force: true }));
const script = fileURLToPath(new URL('../scripts/configure-access.sh', import.meta.url));
const tailscale = join(root, 'tailscale');
const envFile = join(root, '.env');

function fake(login) {
  writeFileSync(tailscale, `#!/bin/sh
case "$1 $2" in
  "ip -4") echo 100.64.0.1 ;;
  "ip -6") echo fd7a:115c:a1e0::1 ;;
  "whois --json") echo '{"UserProfile":{"LoginName":"${login}"}}' ;;
esac
`);
  chmodSync(tailscale, 0o755);
}
const run = (...args) => spawnSync('bash', [script, ...args, envFile], {
  encoding: 'utf8', input: '', env: { ...process.env, TAILSCALE_BIN: tailscale },
});

test('adds the Tailscale addresses and login, keeping what was there', () => {
  fake('me@example.com');
  writeFileSync(envFile, 'PORT=3000');
  assert.equal(run('--yes').status, 0);
  const env = readFileSync(envFile, 'utf8');
  assert.match(env, /^PORT=3000$/m);
  assert.match(env, /^TERMTUNNEL_HOST=127\.0\.0\.1,100\.64\.0\.1,fd7a:115c:a1e0::1$/m);
  assert.match(env, /^TERMTUNNEL_ALLOWED_LOGINS=me@example\.com$/m);
});

test('never changes an existing access configuration', () => {
  writeFileSync(envFile, 'TERMTUNNEL_ALLOWED_LOGINS=other@example.com\n');
  assert.equal(run('--yes').status, 0);
  assert.equal(readFileSync(envFile, 'utf8'), 'TERMTUNNEL_ALLOWED_LOGINS=other@example.com\n');
});

test('changes nothing without an answer, or for a tagged device', () => {
  writeFileSync(envFile, 'PORT=3000\n');
  fake('me@example.com');
  assert.equal(run().status, 2);
  fake('tagged-devices');
  assert.equal(run('--yes').status, 2);
  assert.equal(readFileSync(envFile, 'utf8'), 'PORT=3000\n');
});
