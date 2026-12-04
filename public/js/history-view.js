// Scrollback shown as ordinary page content over the terminal, so the phone
// scrolls it itself: by the pixel, with native momentum, no round trips. It is a
// snapshot; typing or scrolling back to the bottom returns to the live screen.
import { term } from './terminal.js';
import { parseAnsi } from './ansi.js';

const COLORS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

const wrap = document.getElementById('terminal-wrap');
let el = null;
let resizeWatch = null; // set up on open: `term` may not exist at load (import cycle)
let touching = false;
let moved = false; // true once away from the bottom, so reaching it again closes
let onClose = () => {};

const atBottom = () => el.scrollTop >= el.scrollHeight - el.clientHeight - 1;

export const isHistoryOpen = () => el !== null;
export const inHistory = (node) => el !== null && el.contains(node);

export function closeHistory() {
  if (!el) return;
  resizeWatch.dispose();
  el.remove();
  el = null;
  onClose();
}

function settle() {
  if (!el) return;
  if (!atBottom()) moved = true;
  else if (moved && !touching) closeHistory();
}

// Positive px go back into history (finger moving down).
export function scrollHistory(px) {
  if (!el) return;
  el.scrollTop -= px;
  settle();
}

function paint(line, run, theme) {
  const span = document.createElement('span');
  span.textContent = run.text;
  const fg = run.inverse ? run.bg ?? theme.background : run.fg;
  const bg = run.inverse ? run.fg ?? theme.foreground : run.bg;
  if (fg) span.style.color = fg;
  if (bg) span.style.backgroundColor = bg;
  if (run.bold) span.style.fontWeight = 'bold';
  if (run.dim) span.style.opacity = '0.6';
  if (run.underline) span.style.textDecoration = 'underline';
  line.appendChild(span);
}

export function openHistory(text, rows, closed) {
  closeHistory();
  const screen = wrap.querySelector('.xterm-screen');
  if (!screen?.clientHeight) return false;
  const cellW = screen.clientWidth / term.cols;
  const cellH = screen.clientHeight / term.rows;
  const theme = term.options.theme;
  const base = [...COLORS.map((c) => theme[c]), ...COLORS.map((c) => theme['bright' + c[0].toUpperCase() + c.slice(1)])];

  el = document.createElement('div');
  el.id = 'history-view';
  onClose = closed;
  moved = touching = false;
  const from = screen.getBoundingClientRect();
  const to = wrap.getBoundingClientRect();
  // Only the pane's rows: tmux's status line stays visible underneath.
  Object.assign(el.style, {
    top: `${from.top - to.top}px`,
    left: `${from.left - to.left}px`,
    width: `${wrap.clientWidth - (from.left - to.left)}px`,
    height: `${Math.min(rows, term.rows) * cellH}px`,
    fontFamily: term.options.fontFamily,
    fontSize: `${term.options.fontSize}px`,
    lineHeight: `${cellH}px`,
    color: theme.foreground,
    backgroundColor: theme.background,
  });

  const body = document.createElement('div');
  for (const runs of parseAnsi(text, base)) {
    const line = document.createElement('div');
    line.style.height = `${cellH}px`;
    for (const run of runs) paint(line, run, theme);
    body.appendChild(line);
  }
  el.appendChild(body);
  wrap.appendChild(el);

  // Match the terminal's column width, which is rounded to whole pixels.
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(50);
  el.appendChild(probe);
  body.style.letterSpacing = `${cellW - probe.getBoundingClientRect().width / 50}px`;
  probe.remove();

  el.scrollTop = el.scrollHeight;
  el.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    el.addEventListener(type, () => { touching = false; settle(); }, { passive: true });
  }
  el.addEventListener('scroll', settle, { passive: true });
  resizeWatch = term.onResize(closeHistory);
  return true;
}
