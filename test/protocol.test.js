import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClientMessage } from '../lib/protocol.js';

const parse = (v) => parseClientMessage(Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)));

test('valid messages pass through', () => {
  assert.deepEqual(parse({ type: 'data', data: 'aGk=' }), { type: 'data', data: 'aGk=' });
  assert.deepEqual(parse({ type: 'resize', cols: 80, rows: 24 }), { type: 'resize', cols: 80, rows: 24 });
});

test('scroll messages are validated', () => {
  assert.deepEqual(parse({ type: 'scroll', lines: -4 }), { type: 'scroll', lines: -4 });
  assert.deepEqual(parse({ type: 'scroll-end', extra: 1 }), { type: 'scroll-end' });
  assert.deepEqual(parse({ type: 'history', lines: 9 }), { type: 'history' });
  for (const lines of [0, 1.5, '3', 1e9, null]) assert.equal(parse({ type: 'scroll', lines }), null, String(lines));
});

test('ack and ping are accepted', () => {
  assert.deepEqual(parse({ type: 'ack', chars: 20000 }), { type: 'ack', chars: 20000 });
  assert.equal(parse({ type: 'ack', chars: -1 }), null);
  assert.deepEqual(parse({ type: 'ping' }), { type: 'ping' });
});

test('malformed messages are dropped', () => {
  for (const bad of ['x', 'null', '5', { type: 'data' }, { type: 'data', data: 5 }, { type: 'resize', cols: 0, rows: 24 },
    { type: 'resize', cols: '80', rows: 24 }, { type: 'resize', cols: 80.5, rows: 24 }, { type: 'resize', cols: 80, rows: 1e9 }]) {
    assert.equal(parse(bad), null, JSON.stringify(bad));
  }
});
