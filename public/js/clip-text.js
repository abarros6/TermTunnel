// Plain text for the copy sheet (no DOM, so it can be tested).
import { parseAnsi } from './ansi.js';

const trimEnd = (lines) => {
  let n = lines.length;
  while (n > 0 && lines[n - 1] === '') n--;
  return lines.slice(0, n).join('\n');
};

// `tmux capture-pane -e` output without its colours.
export function plainText(captured) {
  return trimEnd(parseAnsi(captured, []).map((runs) => runs.map((r) => r.text).join('').trimEnd()));
}

// What xterm is showing now; `buffer` is term.buffer.active.
export function screenText(buffer) {
  const lines = [];
  for (let i = 0; i < buffer.length; i++) lines.push(buffer.getLine(i)?.translateToString(true) ?? '');
  return trimEnd(lines);
}
