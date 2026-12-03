import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOriginCheck } from '../lib/origin.js';

const check = createOriginCheck('term.example.com');
const ok = (host, origin) => check.isAllowed({ headers: { host, origin } });

test('same-origin and origin-less requests on trusted hosts are allowed', () => {
  for (const h of ['100.97.233.3:3000', '127.0.0.1:3000', '[::1]:3000', 'localhost:3000', 'mymac:3000', 'mymac.local:3000', 'mymac.tail1.ts.net', 'term.example.com']) {
    assert.equal(ok(h), true, h);
    assert.equal(ok(h, `http://${h}`), true, h);
  }
  assert.equal(ok('mymac.tail1.ts.net', 'https://mymac.tail1.ts.net'), true);
});

test('cross-site origins are rejected', () => {
  for (const origin of ['https://evil.example', 'null', 'http://100.97.233.3:8080', '']) {
    assert.equal(ok('100.97.233.3:3000', origin), false, origin);
  }
});

test('DNS rebinding and missing Host are rejected', () => {
  assert.equal(ok('evil.example:3000', 'http://evil.example:3000'), false);
  assert.equal(ok(undefined), false);
});
