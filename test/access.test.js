import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccessGuard, normalizeAddr, parseAllowed, tailscaleWhois } from '../lib/access.js';

const ME = 'me@example.com';
const req = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
const people = { '100.91.6.117': ME, '100.97.233.3': ME, '100.64.0.9': 'other@example.com', 'fd7a:115c:a1e0::9b01:e904': ME };
const stubWhois = () => { const calls = []; const fn = async (ip) => { calls.push(ip); return people[ip] ?? null; }; fn.calls = calls; return fn; };

test('parseAllowed / normalizeAddr', () => {
  assert.deepEqual(parseAllowed(' Me@Example.com , b@c.d ,, '), ['me@example.com', 'b@c.d']);
  assert.equal(normalizeAddr('::ffff:100.91.6.117'), '100.91.6.117');
  assert.equal(normalizeAddr(undefined), '');
});

test('no logins configured -> guard is null, behaviour unchanged', () => {
  assert.equal(createAccessGuard(undefined), null);
  assert.equal(createAccessGuard('  '), null);
});

test('loopback clients are allowed', async () => {
  const g = createAccessGuard(ME, { whois: stubWhois() });
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal((await g.check(req(a))).ok, true, a);
});

test('loopback requests that look relayed by a proxy are denied', async () => {
  const g = createAccessGuard(ME, { whois: stubWhois() });
  assert.equal((await g.check(req('127.0.0.1', { 'tailscale-user-login': ME }))).ok, false);
  assert.equal((await g.check(req('127.0.0.1', { 'x-forwarded-for': '100.9.9.9' }))).ok, false);
  assert.equal((await g.check(req('127.0.0.1', { 'x-forwarded-for': '127.0.0.1' }))).ok, true);
});

test('tailnet devices owned by an allowed login are allowed, including IPv6 and v4-mapped', async () => {
  const g = createAccessGuard(ME.toUpperCase(), { whois: stubWhois() });
  assert.equal((await g.check(req('100.91.6.117'))).ok, true);
  assert.equal((await g.check(req('::ffff:100.97.233.3'))).ok, true);
  assert.equal((await g.check(req('fd7a:115c:a1e0::9b01:e904'))).ok, true);
});

test('tailnet devices owned by someone else, or unknown, or tagged are denied', async () => {
  const g = createAccessGuard(ME, { whois: stubWhois() });
  assert.deepEqual(await g.check(req('100.64.0.9')), { ok: false, reason: 'login not allowed' });
  assert.deepEqual(await g.check(req('100.100.0.1')), { ok: false, reason: 'unknown tailnet device' });
});

test('non-tailnet, non-loopback addresses (LAN, public) are denied without asking Tailscale', async () => {
  const w = stubWhois();
  const g = createAccessGuard(ME, { whois: w });
  for (const a of ['192.168.2.56', '10.0.0.5', '8.8.8.8', '100.63.255.255', '100.128.0.1', '']) assert.equal((await g.check(req(a))).ok, false, a);
  assert.equal(w.calls.length, 0);
});

test('a failing or throwing lookup fails closed', async () => {
  const g1 = createAccessGuard(ME, { whois: async () => { throw new Error('boom'); } });
  assert.equal((await g1.check(req('100.91.6.117'))).ok, false);
  const g2 = createAccessGuard(ME, { whois: async () => null });
  assert.equal((await g2.check(req('100.91.6.117'))).ok, false);
});

test('lookups are cached, negative results only briefly', async () => {
  let t = 0; const w = stubWhois();
  const g = createAccessGuard(ME, { whois: w, ttlMs: 60_000, negativeTtlMs: 5_000, now: () => t });
  await g.check(req('100.91.6.117')); await g.check(req('100.91.6.117'));
  assert.equal(w.calls.length, 1);
  t = 61_000; await g.check(req('100.91.6.117'));
  assert.equal(w.calls.length, 2);
  await g.check(req('100.100.0.1')); await g.check(req('100.100.0.1'));
  assert.equal(w.calls.filter((c) => c === '100.100.0.1').length, 1);
  t = 67_000; await g.check(req('100.100.0.1'));
  assert.equal(w.calls.filter((c) => c === '100.100.0.1').length, 2);
});

test('http middleware and ws verifyClient enforce the decision', async () => {
  const g = createAccessGuard(ME, { whois: stubWhois() });
  let status = 0, nexted = false;
  const res = { status(c) { status = c; return this; }, type() { return this; }, send() {} };
  await g.http(req('192.168.2.56'), res, () => { nexted = true; });
  assert.equal(status, 403); assert.equal(nexted, false);
  await g.http(req('100.91.6.117'), res, () => { nexted = true; });
  assert.equal(nexted, true);
  const verdict = (r) => new Promise((resolve) => g.verifyClient({ req: r }, (ok) => resolve(ok)));
  assert.equal(await verdict(req('100.91.6.117')), true);
  assert.equal(await verdict(req('192.168.2.56')), false);
});

test('tailscaleWhois: parses a login, sets TERM when absent, and fails closed on error or bad output', async () => {
  let seenEnv;
  const ok = (_b, _a, opts, cb) => { seenEnv = opts.env; cb(null, JSON.stringify({ UserProfile: { LoginName: 'Me@Example.com' } })); };
  const saved = process.env.TERM; delete process.env.TERM;
  assert.equal(await tailscaleWhois('100.1.1.1', { exec: ok }), 'me@example.com');
  assert.equal(seenEnv.TERM, 'dumb');
  if (saved !== undefined) process.env.TERM = saved;
  assert.equal(await tailscaleWhois('100.1.1.1', { exec: (_b, _a, _o, cb) => cb(new Error('timeout')) }), null);
  assert.equal(await tailscaleWhois('100.1.1.1', { exec: (_b, _a, _o, cb) => cb(null, 'not json') }), null);
  assert.equal(await tailscaleWhois('100.1.1.1', { exec: (_b, _a, _o, cb) => cb(null, JSON.stringify({ Node: { Tags: ['tag:x'] } })) }), null);
});
