// Swipe-to-scroll on the terminal. In the shell, swiping back fetches the
// history once and the phone scrolls it locally (history-view.js). Full-screen
// apps have no history, so there touches become line counts sent to tmux
// (lib/scroll.js).
import { sendMsg } from './ws-io.js';
import { term } from './terminal.js';
import { createSwipe } from './swipe.js';
import { latency } from './latency.js';
import { swipeAxis } from './swipe-sessions.js';
import { beginSessionSwipe, moveSessionSwipe, endSessionSwipe, cancelSessionSwipe } from './session-switch.js';
import { openHistory, closeHistory, scrollHistory, isHistoryOpen, inHistory } from './history-view.js';

const wrap = document.getElementById('terminal-wrap');
const overlay = document.getElementById('connect-overlay');
const bottomBtn = document.getElementById('scroll-bottom-btn');

let linesBack = 0; // estimate for full-screen apps, only used to show the button
let startX = 0;
let startY = 0;
let axis = null; // null (still a tap) | 'x' (switch sessions) | 'y' (scroll)
let mode = 'lines';    // 'lines' | 'waiting' (history asked for) | 'history'
let waitingPx = 0;     // distance swiped while waiting
let waitingTimer = null;

const cellHeight = () => (wrap.querySelector('.xterm-screen')?.clientHeight / term.rows) || 17;

function showButton() {
  bottomBtn.classList.toggle('open', linesBack > 0 || isHistoryOpen());
}

function sendLines(lines) {
  if (!lines) return;
  sendMsg({ type: 'scroll', lines });
  linesBack = Math.max(0, linesBack + lines);
  showButton();
}

const swipe = createSwipe({
  // History moves by the pixel; tmux only by whole lines.
  lineHeight: () => (mode === 'lines' ? cellHeight() : 1),
  emit: (n) => {
    if (mode === 'waiting') waitingPx += n;
    else if (mode === 'history') scrollHistory(n);
    else sendLines(n);
  },
});

function stopWaiting() {
  clearTimeout(waitingTimer);
  mode = 'lines';
}

// Asks for the history as text, for copying (null for full-screen apps).
let wantText = null;
export function fetchHistoryText() {
  return new Promise((resolve) => {
    wantText = resolve;
    sendMsg({ type: 'history' });
    setTimeout(() => { if (wantText === resolve) { wantText = null; resolve(null); } }, 1500);
  });
}

// The server's answer to {type: 'history'}; text is null for full-screen apps.
export function onHistory(text, rows) {
  if (wantText) { const done = wantText; wantText = null; return done(text); }
  if (mode !== 'waiting') return;
  stopWaiting();
  if (text !== null && openHistory(text, rows, () => { swipe.stop(); mode = 'lines'; showButton(); })) {
    mode = 'history';
    scrollHistory(waitingPx);
    showButton();
    requestAnimationFrame(() => latency.drawn());
  } else {
    sendLines(Math.trunc(waitingPx / cellHeight()));
  }
}

// Called when the user types or the connection drops: return to the live screen
// (the server leaves copy mode by itself), stop coasting and hide the button.
export function resetScroll() {
  swipe.stop();
  stopWaiting();
  closeHistory();
  linesBack = 0;
  showButton();
}

// A touch is a tap until it moves; then it is either a scroll or, sideways, a
// session switch (session-switch.js), and stays that until the finger lifts.
wrap.addEventListener('touchstart', (e) => {
  if (!overlay.classList.contains('hidden')) return;
  if (e.touches.length !== 1) return cancelSessionSwipe();
  axis = null;
  startX = e.touches[0].clientX;
  startY = e.touches[0].clientY;
  // Once open, the history scrolls natively; drop our own momentum.
  if (inHistory(e.target)) return swipe.stop();
  swipe.start(startY, e.timeStamp);
}, { passive: true, capture: true });

wrap.addEventListener('touchmove', (e) => {
  if (!overlay.classList.contains('hidden') || e.touches.length !== 1) return;
  const { clientX: x, clientY: y } = e.touches[0];
  const history = inHistory(e.target);
  const first = axis === null;
  if (first) {
    axis = swipeAxis(x - startX, y - startY);
    if (axis === null) return;
    if (axis === 'x') {
      swipe.stop();
      beginSessionSwipe(startX, e.timeStamp);
    }
  }
  if (axis === 'y' && history) return;
  e.preventDefault();
  e.stopPropagation(); // keep xterm's own touch scrolling out of it
  if (axis === 'x') return moveSessionSwipe(x, e.timeStamp);
  if (first && mode === 'lines' && linesBack === 0 && y > startY) {
    mode = 'waiting';
    waitingPx = 0;
    sendMsg({ type: 'history' });
    waitingTimer = setTimeout(() => onHistory(null), 1000);
  }
  swipe.move(y, e.timeStamp);
}, { passive: false, capture: true });

wrap.addEventListener('touchend', (e) => {
  if (axis === 'x') endSessionSwipe(e.timeStamp);
  else if (!inHistory(e.target)) swipe.end(e.timeStamp);
}, { passive: true, capture: true });
wrap.addEventListener('touchcancel', (e) => {
  if (axis === 'x') cancelSessionSwipe();
  else if (!inHistory(e.target)) swipe.stop();
}, { passive: true, capture: true });

bottomBtn.addEventListener('click', () => {
  sendMsg({ type: 'scroll-end' });
  resetScroll();
});
