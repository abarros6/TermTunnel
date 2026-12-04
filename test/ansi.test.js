import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnsi, paletteColor } from '../public/js/ansi.js';

const base = Array.from({ length: 16 }, (_, i) => `c${i}`);

test('colours and attributes become runs and carry across lines', () => {
  const lines = parseAnsi('a\x1b[1;31mred\nstill\x1b[0m b\n\n\x1b[38;5;196;48;2;1;2;3mx\x1b[39my', base);
  assert.deepEqual(lines, [
    [{ text: 'a' }, { text: 'red', bold: true, fg: 'c1' }],
    [{ text: 'still', bold: true, fg: 'c1' }, { text: ' b' }],
    [],
    [{ text: 'x', fg: '#ff0000', bg: '#010203' }, { text: 'y', bg: '#010203' }],
  ]);
});

test('other escape sequences are dropped, text such as markup is left alone', () => {
  assert.deepEqual(parseAnsi('\x1b]8;;http://x\x1b\\<img>\x1b]8;;\x07\x1b[2K\x0f', base), [[{ text: '<img>' }]]);
  assert.equal(paletteColor(255, base), '#eeeeee');
});
