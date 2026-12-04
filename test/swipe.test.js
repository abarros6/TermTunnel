import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSwipe } from '../public/js/swipe.js';

function setup() {
  const frames = [];
  const emitted = [];
  const swipe = createSwipe({ lineHeight: () => 10, emit: (n) => emitted.push(n), frame: (cb) => frames.push(cb) });
  const run = (t) => frames.splice(0).forEach((cb) => cb(t));
  return { swipe, frames, emitted, run };
}

test('a drag emits whole lines once per frame, keeping the remainder', () => {
  const { swipe, emitted, run } = setup();
  swipe.start(0, 0);
  swipe.move(12, 100);
  swipe.move(25, 200);
  run(200);
  swipe.move(31, 300);
  run(300);
  assert.deepEqual(emitted, [2, 1]);
});

test('a flick coasts and then stops; touching again halts it', () => {
  const a = setup();
  a.swipe.start(300, 0);
  a.swipe.move(250, 16);
  a.swipe.end(20);
  let t = 20;
  while (a.frames.length && t < 10_000) a.run(t += 16);
  assert.equal(a.frames.length, 0);
  assert.ok(a.emitted.reduce((x, y) => x + y) < -10, 'coasted well past the 5 dragged lines');

  const b = setup();
  b.swipe.start(0, 0);
  b.swipe.move(50, 16);
  b.swipe.end(20);
  b.swipe.start(0, 30);
  b.run(40);
  assert.equal(b.frames.length, 0);
});
