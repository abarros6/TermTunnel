import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlowControl } from '../lib/flow.js';

test('pauses above the high mark and resumes only below the low mark', () => {
  const log = [];
  const f = createFlowControl({ pause: () => log.push('pause'), resume: () => log.push('resume'), high: 100, low: 40 });
  f.sent(90);
  f.sent(20);
  f.sent(20);
  assert.deepEqual(log, ['pause']);
  f.ack(60);
  assert.deepEqual(log, ['pause']);
  f.ack(30);
  assert.deepEqual(log, ['pause', 'resume']);
  f.ack(1000);
  f.sent(90);
  assert.deepEqual(log, ['pause', 'resume']);
});
