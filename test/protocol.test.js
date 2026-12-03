import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClientMessage } from '../lib/protocol.js';

const parse = (v) => parseClientMessage(Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)));

test('valid messages pass through', () => {
  assert.deepEqual(parse({ type: 'data', data: 'aGk=' }), { type: 'data', data: 'aGk=' });
  assert.deepEqual(parse({ type: 'resize', cols: 80, rows: 24 }), { type: 'resize', cols: 80, rows: 24 });
});

test('malformed messages are dropped', () => {
  for (const bad of ['x', 'null', '5', { type: 'data' }, { type: 'data', data: 5 }, { type: 'resize', cols: 0, rows: 24 },
    { type: 'resize', cols: '80', rows: 24 }, { type: 'resize', cols: 80.5, rows: 24 }, { type: 'resize', cols: 80, rows: 1e9 }]) {
    assert.equal(parse(bad), null, JSON.stringify(bad));
  }
});
