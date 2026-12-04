import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLatency } from '../public/js/latency.js';

test('summarises median and worst, ignoring output unrelated to a keystroke', () => {
  let t = 0;
  const l = createLatency(() => t);
  assert.equal(l.summary(), 'network –\necho –\ntap –');

  for (const ms of [10, 30, 200]) {
    l.pingSent();
    t += ms;
    l.pong();
  }
  l.pong(); // unsolicited
  l.drawn(); // no keystroke pending
  l.keySent();
  t += 20;
  l.keySent(); // time is measured from the first unanswered key
  t += 20;
  l.drawn();
  l.keySent();
  t += 5000;
  l.drawn(); // too late to be an echo
  l.tap(3);
  assert.equal(l.summary(), 'network 30 ms (worst 200)\necho 40 ms (worst 40)\ntap 3 ms (worst 3)');
});
