import { test } from 'node:test';
import assert from 'node:assert/strict';
import { popupBox, popupLabel } from '../public/js/key-popup.js';

test('preview sits above the key and stays on screen at the edges', () => {
  const key = (left) => ({ left, top: 600, width: 34, height: 50 });
  assert.deepEqual(popupBox(key(100), 430), { x: 92, y: 544, width: 51, height: 60 });
  assert.equal(popupBox(key(2), 430).x, 2);
  assert.equal(popupBox(key(394), 430).x, 430 - 51 - 2);
});

test('only keys that type a visible character get a preview', () => {
  assert.equal(popupLabel({ char: 'a' }, false), 'a');
  assert.equal(popupLabel({ char: 'a' }, true), 'A');
  assert.equal(popupLabel({ send: '|' }, false), '|');
  for (const send of [' ', '\r', '\x7f', '\x1b[A']) assert.equal(popupLabel({ send }, false), null);
  assert.equal(popupLabel({}, false), null);
});
