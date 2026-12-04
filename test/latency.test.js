import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLatency } from '../public/js/latency.js';

test('summarises median and worst, ignoring output unrelated to a keystroke', () => {
  let t = 0;
  const l = createLatency(() => t);
  assert.equal(l.summary(), 'network –\necho –\ntap –\ntouch –\nwork –\npaint –\n2-thumb –\nscroll –');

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
  l.add('tap', 3);
  l.scrollSent();
  t += 40;
  l.drawn();
  assert.match(l.summary(), /scroll 40 ms \(worst 40, n 1\)$/);
  assert.deepEqual(l.summary().split('\n').slice(0, 3), [
    'network 30 ms (worst 200, n 3)',
    'echo 40 ms (worst 40, n 1)',
    'tap 3 ms (worst 3, n 1)',
  ]);
});
