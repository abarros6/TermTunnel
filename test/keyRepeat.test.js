import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKeyRepeat } from '../public/js/key-repeat.js';

test('only the finger that started a repeat can end it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let fired = 0;
  const repeat = createKeyRepeat({ delay: 300, every: 100 });
  repeat.start(2, () => fired++);
  repeat.release(1); // an earlier finger lifts
  t.mock.timers.tick(300);
  t.mock.timers.tick(300);
  assert.equal(fired, 3);
  repeat.release(2);
  t.mock.timers.tick(1000);
  assert.equal(fired, 3);
});
