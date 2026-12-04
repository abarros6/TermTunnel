import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createZoomKeeper } from '../lib/zoom.js';

const tick = () => new Promise((r) => setImmediate(r));

test('overlapping checks toggle zoom only once', async () => {
  let zoomed = false;
  let toggles = 0;
  const ensure = createZoomKeeper('s', {
    isMultiPane: async () => { await tick(); return true; },
    isZoomed: async () => { await tick(); return zoomed; },
    setZoomed: async () => { await tick(); zoomed = !zoomed; toggles++; },
  });
  await Promise.all([ensure(), ensure(), ensure()]);
  assert.equal(toggles, 1);
  assert.equal(zoomed, true);
});

test('an unknown pane count is retried on the next check', async () => {
  const answers = [null, true];
  let toggles = 0;
  const ensure = createZoomKeeper('s', {
    isMultiPane: async () => answers.shift(),
    isZoomed: async () => false,
    setZoomed: async () => { toggles++; },
  });
  await ensure();
  assert.equal(toggles, 0);
  await ensure();
  assert.equal(toggles, 1);
});
