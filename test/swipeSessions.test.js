import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeAxis, shouldSwitch, neighbour } from '../public/js/swipe-sessions.js';

test('only a clearly sideways touch switches; slanted ones scroll', () => {
  assert.equal(swipeAxis(5, 3), null);
  assert.equal(swipeAxis(-20, 5), 'x');
  assert.equal(swipeAxis(20, 18), 'y');
  assert.equal(swipeAxis(0, -9), 'y');
});

test('switches after a long drag or a quick flick, not when flicked back', () => {
  assert.equal(shouldSwitch(-150, 0, 390), true);
  assert.equal(shouldSwitch(-50, -0.8, 390), true);
  assert.equal(shouldSwitch(-50, 0, 390), false);
  assert.equal(shouldSwitch(-10, -2, 390), false);
  assert.equal(shouldSwitch(-150, 0.8, 390), false);
});

test('neighbours are alphabetical and wrap; a lone session has none', () => {
  assert.equal(neighbour(['c', 'a', 'b'], 'c', 1).name, 'a');
  assert.deepEqual(neighbour(['c', 'a', 'b'], 'a', -1), { name: 'c', position: 3, count: 3 });
  assert.equal(neighbour(['a'], 'a', 1), null);
  assert.equal(neighbour([], 'a', 1), null);
  assert.equal(neighbour(['b'], 'a', 1).name, 'b'); // current one just ended
});
