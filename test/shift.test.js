import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShift } from '../public/js/shift.js';

test('one-shot, double-tap lock, and off again', () => {
  let t = 1000;
  const shift = createShift(() => t);
  shift.tap();
  shift.typed();
  assert.equal(shift.mode, 'off');
  shift.tap();
  t += 100;
  shift.tap();
  shift.typed();
  assert.equal(shift.mode, 'locked');
  shift.tap();
  assert.equal(shift.mode, 'off');
  shift.tap();
  t += 500; // too slow to lock
  shift.tap();
  assert.equal(shift.mode, 'off');
});
