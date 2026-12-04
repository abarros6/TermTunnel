// Swipe-to-scroll on the terminal. The server does the scrolling in tmux
// (lib/scroll.js); here we turn touches into line counts and show the
// "back to bottom" button while scrolled back.
import { sendMsg } from './ws-io.js';
import { term } from './terminal.js';
import { createSwipe } from './swipe.js';

const wrap = document.getElementById('terminal-wrap');
const overlay = document.getElementById('connect-overlay');
const bottomBtn = document.getElementById('scroll-bottom-btn');

let linesBack = 0; // estimate, only used to show or hide the button
let startY = 0;
let dragging = false;

function setLinesBack(n) {
  linesBack = Math.max(0, n);
  bottomBtn.classList.toggle('open', linesBack > 0);
}

const swipe = createSwipe({
  lineHeight: () => (wrap.querySelector('.xterm-screen')?.clientHeight / term.rows) || 17,
  emit: (lines) => {
    sendMsg({ type: 'scroll', lines });
    setLinesBack(linesBack + lines);
  },
});

// Called when the user types or the connection drops: the server has left (or
// will leave) copy mode, so stop coasting and hide the button.
export function resetScroll() {
  swipe.stop();
  setLinesBack(0);
}

wrap.addEventListener('touchstart', (e) => {
  if (!overlay.classList.contains('hidden') || e.touches.length !== 1) return;
  dragging = false;
  startY = e.touches[0].clientY;
  swipe.start(startY, e.timeStamp);
}, { passive: true, capture: true });

wrap.addEventListener('touchmove', (e) => {
  if (!overlay.classList.contains('hidden') || e.touches.length !== 1) return;
  const y = e.touches[0].clientY;
  if (!dragging && Math.abs(y - startY) <= 8) return; // still a tap
  dragging = true;
  e.preventDefault();
  e.stopPropagation(); // keep xterm's own touch scrolling out of it
  swipe.move(y, e.timeStamp);
}, { passive: false, capture: true });

wrap.addEventListener('touchend', (e) => swipe.end(e.timeStamp), { passive: true, capture: true });
wrap.addEventListener('touchcancel', () => swipe.stop(), { passive: true, capture: true });

bottomBtn.addEventListener('click', () => {
  sendMsg({ type: 'scroll-end' });
  resetScroll();
});
