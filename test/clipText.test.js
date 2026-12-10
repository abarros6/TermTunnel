import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainText, screenText } from '../public/js/clip-text.js';

test('plainText drops colours and blank trailing lines', () => {
  assert.equal(plainText('\x1b[32mgreen\x1b[0m text   \n\x1b[1mbold\x1b[0m\n\n   \n'), 'green text\nbold');
  assert.equal(plainText(''), '');
});

test('screenText reads the buffer and trims empty rows', () => {
  const rows = ['one', 'two  ', '', ''];
  const buffer = { length: rows.length, getLine: (i) => ({ translateToString: () => rows[i].trimEnd() }) };
  assert.equal(screenText(buffer), 'one\ntwo');
});
