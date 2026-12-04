import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHeartbeat } from '../public/js/heartbeat.js';

test('stays quiet while replies arrive, reports a dead link once', () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let pings = 0;
  let dead = 0;
  const hb = createHeartbeat({ ping: () => pings++, onDead: () => dead++, intervalMs: 10, timeoutMs: 5 });
  hb.start();
  for (let i = 0; i < 3; i++) {
    mock.timers.tick(10);
    hb.received();
  }
  assert.equal(pings, 3);
  assert.equal(dead, 0);
  mock.timers.tick(10);
  mock.timers.tick(5);
  mock.timers.tick(100);
  assert.equal(dead, 1);
  assert.equal(pings, 4);

  hb.start();
  hb.probe();
  hb.stop();
  mock.timers.tick(100);
  assert.equal(dead, 1);
  mock.timers.reset();
});
