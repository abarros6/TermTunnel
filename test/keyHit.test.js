import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestByEdge } from '../public/js/key-hit.js';

test('a tap just above a wide key picks it, not a closer-centred small one', () => {
  const x = { name: 'x', r: { left: 90, right: 120, top: 0, bottom: 40 } };
  const space = { name: 'space', r: { left: 100, right: 300, top: 52, bottom: 92 } };
  assert.equal(nearestByEdge([x, space], 130, 48).name, 'space');
  assert.equal(nearestByEdge([x, space], 105, 43).name, 'x');
  assert.equal(nearestByEdge([], 0, 0), null);
});
