import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createOutputBatcher } from '../lib/outputBatcher.js';

test('sends at once when idle, combines bursts, and goes idle again', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const b = createOutputBatcher((s) => sent.push(s), 16);

  b.push('a');
  assert.deepEqual(sent, ['a']);
  b.push('b');
  b.push('c');
  assert.deepEqual(sent, ['a']);
  mock.timers.tick(16);
  assert.deepEqual(sent, ['a', 'bc']);
  mock.timers.tick(16);
  b.push('d');
  assert.deepEqual(sent, ['a', 'bc', 'd']);

  b.push('e');
  b.stop();
  mock.timers.tick(100);
  assert.deepEqual(sent, ['a', 'bc', 'd']);
  mock.timers.reset();
});
