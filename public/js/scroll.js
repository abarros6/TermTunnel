// Scroll mode toggle + the touch-drag scroll pill.
//
// Uses tmux copy mode for scrolling — this gives access to tmux's full
// scrollback history (term.scrollLines() only works in the normal screen
// buffer, but tmux uses the alternate screen which has no scrollback).
//
// SCR on  → sends tmux prefix + [ to enter copy mode
// pill    → sends arrow keys into copy mode at a rate driven by touch position
// SCR off → sends q to exit copy mode
//
// Continuous accumulator: quadratic speed curve, slow near center, fast at edges.
import { sendData } from './ws-io.js';
import { getKeybinds } from './connection.js';

const SP_MAX_RATE = 0.55; // scroll lines per 16ms tick at full deflection

const scrollBtn       = document.getElementById('scroll-btn');
const scrollPill       = document.getElementById('scroll-pill');
const scrollBottomBtn = document.getElementById('scroll-bottom-btn');

let scrollMode = false;

export function getScrollMode() {
  return scrollMode;
}

let spTicker = null;
let spTouchY = null;
let spAccum  = 0;

function spTick() {
  if (spTouchY === null) return;
  const rect   = scrollPill.getBoundingClientRect();
  const half   = rect.height / 2;
  const offset = spTouchY - (rect.top + half);
  const norm   = Math.max(-1, Math.min(1, offset / half));

  spAccum += Math.sign(norm) * (norm * norm) * SP_MAX_RATE;

  const lines = Math.trunc(spAccum);
  if (lines !== 0) {
    // Arrow keys in tmux copy mode scroll line by line
    const key = lines < 0 ? '\x1b[A' : '\x1b[B';
    for (let i = 0; i < Math.abs(lines); i++) sendData(key);
    spAccum -= lines;
  }
}

function spUpdateFromTouch(touchY) {
  const rect   = scrollPill.getBoundingClientRect();
  const center = rect.top + rect.height / 2;
  spTouchY     = touchY;
  scrollPill.classList.toggle('sp-active-up',   touchY < center);
  scrollPill.classList.toggle('sp-active-down',  touchY >= center);
}

scrollPill.addEventListener('touchstart', (e) => {
  e.preventDefault();
  clearInterval(spTicker);
  spAccum = 0;
  spUpdateFromTouch(e.touches[0].clientY);
  spTicker = setInterval(spTick, 16);
}, { passive: false });

scrollPill.addEventListener('touchmove', (e) => {
  e.preventDefault();
  spUpdateFromTouch(e.touches[0].clientY);
}, { passive: false });

function spStopAll() {
  clearInterval(spTicker);
  spTicker  = null;
  spTouchY  = null;
  spAccum   = 0;
  scrollPill.classList.remove('sp-active-up', 'sp-active-down');
}

scrollPill.addEventListener('touchend',    spStopAll, { passive: true });
scrollPill.addEventListener('touchcancel', spStopAll, { passive: true });

export function setScrollMode(on) {
  scrollMode = on;
  scrollBtn.classList.toggle('active', on);
  scrollPill.classList.toggle('open', on);
  scrollBottomBtn.classList.toggle('open', on);
  if (on) {
    // Enter tmux copy mode (prefix + [)
    const prefix = getKeybinds().prefix || '\x02';
    sendData(prefix + '[');
  } else {
    spStopAll();
    sendData('q'); // exit tmux copy mode
  }
}

scrollBottomBtn.addEventListener('click', () => setScrollMode(false));

scrollBtn.addEventListener('click', () => setScrollMode(!scrollMode));
