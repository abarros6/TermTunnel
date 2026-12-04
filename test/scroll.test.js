import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScroller } from '../lib/scroll.js';

function fakeTmux({ alternate = 0, mouse = 0 } = {}) {
  const t = { inMode: 0, calls: [] };
  t.run = async (args) => {
    if (args[0] === 'display-message') return `${t.inMode} ${alternate} ${mouse} ${mouse}`;
    t.calls.push(args.filter((a) => a !== '-t' && a !== '=s:').join(' '));
    if (args[0] === 'copy-mode') t.inMode = 1;
    if (args.includes('cancel')) t.inMode = 0;
    return '';
  };
  return t;
}

test('scrolls through copy mode and leaves it before typed input', async () => {
  const t = fakeTmux();
  const s = createScroller('s', t.run);
  s.scroll(-3); // already at the bottom: nothing to do
  s.scroll(5);
  await new Promise((resolve) => s.input(() => { t.calls.push('typed'); resolve(); }));
  assert.deepEqual(t.calls, ['copy-mode -e', 'send-keys -X -N 5 scroll-up', 'send-keys -X cancel', 'typed']);
});

test('input is written immediately when not scrolled', () => {
  let wrote = false;
  createScroller('s', fakeTmux().run).input(() => { wrote = true; });
  assert.equal(wrote, true);
});

test('full-screen apps get arrows when they do not use the mouse', async () => {
  const arrows = fakeTmux({ alternate: 1 });
  await createScroller('s', arrows.run).scroll(-2);
  assert.deepEqual(arrows.calls, ['send-keys -N 2 Down']);
});

test('history is captured for the shell, not for full-screen apps', async () => {
  const run = (alternate) => async () => `${alternate} 40`;
  const capture = async (args) => args.join(' ');
  assert.deepEqual(await createScroller('s', run(0), { capture }).history(), { text: 'capture-pane -p -e -t =s: -S -2000', rows: 40 });
  assert.equal(await createScroller('s', run(1), { capture }).history(), null);
});

test('mouse apps get wheel events straight to the pty, checking tmux once per second', async () => {
  const t = fakeTmux({ alternate: 1, mouse: 1 });
  let queries = 0;
  let time = 0;
  const written = [];
  const run = (args) => { if (args[0] === 'display-message') queries++; return t.run(args); };
  const s = createScroller('s', run, { write: (d) => written.push(d), now: () => time });
  await s.scroll(2);
  s.scroll(-1); // written at once, no tmux process
  assert.deepEqual(written, ['\x1b[<64;2;2M\x1b[<64;2;2M', '\x1b[<65;2;2M']);
  assert.equal(queries, 1);
  time = 1001;
  await s.scroll(1);
  assert.equal(queries, 2);
  s.input(() => {});
  await s.scroll(1); // typing may have left the app, so ask again
  assert.equal(queries, 3);
  assert.deepEqual(t.calls, []);
});
