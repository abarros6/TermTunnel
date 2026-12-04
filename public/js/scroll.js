// Swipe-to-scroll on the terminal. In the shell, swiping back fetches the
// history once and the phone scrolls it locally (history-view.js). Full-screen
// apps have no history, so there touches become line counts sent to tmux
// (lib/scroll.js).
import { sendMsg } from './ws-io.js';
import { term } from './terminal.js';
import { createSwipe } from './swipe.js';
import { latency } from './latency.js';
import { openHistory, closeHistory, scrollHistory, isHistoryOpen, inHistory } from './history-view.js';

const wrap = document.getElementById('terminal-wrap');
const overlay = document.getElementById('connect-overlay');
const bottomBtn = document.getElementById('scroll-bottom-btn');

let linesBack = 0; // estimate for full-screen apps, only used to show the button
let startY = 0;
let dragging = false;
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

// The server's answer to {type: 'history'}; text is null for full-screen apps.
export function onHistory(text, rows) {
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

wrap.addEventListener('touchstart', (e) => {
  if (!overlay.classList.contains('hidden') || e.touches.length !== 1) return;
  dragging = false;
  // Once open, the history scrolls natively; drop our own momentum.
  if (inHistory(e.target)) return swipe.stop();
  startY = e.touches[0].clientY;
  swipe.start(startY, e.timeStamp);
}, { passive: true, capture: true });

wrap.addEventListener('touchmove', (e) => {
  if (!overlay.classList.contains('hidden') || e.touches.length !== 1 || inHistory(e.target)) return;
  const y = e.touches[0].clientY;
  if (!dragging && Math.abs(y - startY) <= 8) return; // still a tap
  if (!dragging && mode === 'lines' && linesBack === 0 && y > startY) {
    mode = 'waiting';
    waitingPx = 0;
    sendMsg({ type: 'history' });
    waitingTimer = setTimeout(() => onHistory(null), 1000);
  }
  dragging = true;
  e.preventDefault();
  e.stopPropagation(); // keep xterm's own touch scrolling out of it
  swipe.move(y, e.timeStamp);
}, { passive: false, capture: true });

wrap.addEventListener('touchend', (e) => { if (!inHistory(e.target)) swipe.end(e.timeStamp); }, { passive: true, capture: true });
wrap.addEventListener('touchcancel', (e) => { if (!inHistory(e.target)) swipe.stop(); }, { passive: true, capture: true });

bottomBtn.addEventListener('click', () => {
  sendMsg({ type: 'scroll-end' });
  resetScroll();
});
