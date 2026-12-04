// Sideways swipe on the terminal: the screen follows the finger, slides away,
// and the neighbouring tmux session slides in. scroll.js decides which touches
// are sideways and feeds them here.
import { term } from './terminal.js';
import { reconnect } from './connection.js';
import { resetScroll } from './scroll.js';
import { loadConn, saveConn } from './settings-store.js';
import { shouldSwitch, neighbour } from './swipe-sessions.js';

const wrap = document.getElementById('terminal-wrap');
const label = document.getElementById('session-label');

const SLIDE_MS = 160;
const SETTLE_MS = 50;   // after the first output, let the rest of the redraw land
const GIVE_UP_MS = 1500; // show whatever there is if the session stays silent

let drag = null;  // the gesture in progress
let busy = false; // a switch is animating
let labelTimer = null;

const current = () => loadConn().session || 'termtunnel';
const panes = () => wrap.querySelectorAll('#terminal, #history-view');

function slide(px, animate) {
  for (const el of panes()) {
    el.style.transition = animate ? `transform ${SLIDE_MS}ms ease-out` : 'none';
    el.style.transform = px ? `translate3d(${px}px, 0, 0)` : '';
  }
}

const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function showLabel(target) {
  clearTimeout(labelTimer);
  label.textContent = `${target.name}  ${target.position}/${target.count}`;
  label.classList.add('visible');
}
function hideLabel(delay = 0) {
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => label.classList.remove('visible'), delay);
}

// Asked afresh at every swipe, so a closed session is never recreated.
async function fetchSessions() {
  try {
    const r = await fetch('/api/sessions', { signal: AbortSignal.timeout(2000) });
    return r.ok ? (await r.json()).sessions : [];
  } catch {
    return [];
  }
}

// Swiping left (dx < 0) goes to the next session, as with pages.
const targetFor = (sessions, dx) => neighbour(sessions, current(), dx < 0 ? 1 : -1);

function render() {
  const { dx, sessions } = drag;
  const target = sessions && targetFor(sessions, dx);
  const alone = sessions && !target;
  slide(alone ? dx * 0.15 : dx, false); // resist when there is nowhere to go
  if (target) showLabel(target);
}

export function beginSessionSwipe(x, time) {
  if (busy) return;
  const mine = { startX: x, dx: 0, velocity: 0, x, time, sessions: null };
  mine.list = fetchSessions().then((sessions) => {
    mine.sessions = sessions;
    if (drag === mine) render();
    return sessions;
  });
  drag = mine;
}

export function moveSessionSwipe(x, time) {
  if (!drag) return;
  if (time > drag.time) drag.velocity = (x - drag.x) / (time - drag.time);
  drag.x = x;
  drag.time = time;
  drag.dx = x - drag.startX;
  render();
}

export function cancelSessionSwipe() {
  if (!drag) return;
  drag = null;
  slide(0, true);
  hideLabel();
}

export async function endSessionSwipe(time) {
  if (!drag) return;
  const { dx, velocity, time: moved, list } = drag;
  const speed = time - moved > 100 ? 0 : velocity; // held still before lifting
  if (!shouldSwitch(dx, speed, wrap.clientWidth)) return cancelSessionSwipe();
  drag = null;
  busy = true;
  try {
    const target = targetFor(await list, dx);
    if (!target) {
      slide(0, true);
      hideLabel();
      return;
    }
    await switchTo(target, Math.sign(dx) * wrap.clientWidth);
  } finally {
    busy = false;
  }
}

async function switchTo(target, away) {
  showLabel(target);
  slide(away, true);
  await after(SLIDE_MS);

  resetScroll();
  term.write('\x1bc'); // queued behind any output still being drawn
  saveConn({ session: target.name });
  const drawn = new Promise((resolve) => reconnect(target.name, resolve));
  slide(-away, false); // wait on the other side
  await Promise.race([drawn.then(() => after(SETTLE_MS)), after(GIVE_UP_MS)]);

  slide(0, true);
  hideLabel(700);
  await after(SLIDE_MS);
}
