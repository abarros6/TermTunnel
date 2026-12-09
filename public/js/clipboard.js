// Copy and paste. The page is plain http, so the browser's clipboard API is not
// available; instead a long press on the terminal offers two sheets that use
// iOS's own text selection and paste menu.
//   Copy:  the history (or, in full-screen apps, the screen) as selectable text.
//   Paste: a box to paste into with iOS's menu, sent with term.paste().
import { term } from './terminal.js';
import { fetchHistoryText } from './scroll.js';
import { plainText, screenText } from './clip-text.js';

const wrap = document.getElementById('terminal-wrap');
const overlay = document.getElementById('connect-overlay');
const menu = document.getElementById('clip-menu');
const copySheet = document.getElementById('copy-sheet');
const copyText = document.getElementById('copy-text');
const copyNote = document.getElementById('copy-note');
const pasteSheet = document.getElementById('paste-sheet');
const pasteBox = document.getElementById('paste-box');

const HOLD_MS = 500;
const SLOP = 8;

// ── Long press → menu ─────────────────────────────────────
let hold = null;

function cancelHold() {
  clearTimeout(hold?.timer);
  hold = null;
}

function showMenu(x, y) {
  menu.classList.add('open');
  const w = menu.offsetWidth;
  menu.style.left = `${Math.max(8, Math.min(x - w / 2, window.innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, y - 64)}px`;
}
const hideMenu = () => menu.classList.remove('open');

wrap.addEventListener('touchstart', (e) => {
  cancelHold();
  if (e.touches.length !== 1 || !overlay.classList.contains('hidden')) return;
  const { clientX: x, clientY: y } = e.touches[0];
  hold = { x, y, timer: setTimeout(() => { hold = null; showMenu(x, y); }, HOLD_MS) };
}, { passive: true, capture: true });

wrap.addEventListener('touchmove', (e) => {
  if (!hold) return;
  const t = e.touches[0];
  if (e.touches.length > 1 || Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > SLOP) cancelHold();
}, { passive: true, capture: true });

for (const type of ['touchend', 'touchcancel']) wrap.addEventListener(type, cancelHold, { passive: true, capture: true });

document.addEventListener('pointerdown', (e) => {
  if (menu.classList.contains('open') && !menu.contains(e.target)) hideMenu();
}, true);
menu.addEventListener('mousedown', (e) => e.preventDefault());

// ── Copy ──────────────────────────────────────────────────
function selectAll(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

async function openCopy() {
  hideMenu();
  copyText.textContent = 'Loading…';
  copySheet.classList.add('open');
  const captured = await fetchHistoryText();
  copyText.textContent = (captured === null ? screenText(term.buffer.active) : plainText(captured)) || '(nothing to copy)';
  copyNote.textContent = captured === null ? 'Screen only: this app keeps its own history.' : 'Touch and hold text to select it.';
  copyText.scrollTop = copyText.scrollHeight;
}

function closeCopy() {
  copySheet.classList.remove('open');
  getSelection().removeAllRanges();
  copyText.textContent = '';
  term.focus();
}

document.getElementById('copy-all').addEventListener('click', async () => {
  const text = copyText.textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {}
  if (!ok) { selectAll(copyText); ok = document.execCommand('copy'); }
  copyNote.textContent = ok ? 'Copied everything.' : 'Selected: tap Copy in the menu that appears.';
});
document.getElementById('copy-done').addEventListener('click', closeCopy);

// ── Paste ─────────────────────────────────────────────────
function openPaste() {
  hideMenu();
  pasteBox.value = '';
  pasteSheet.classList.add('open');
  pasteBox.focus(); // inside the tap, so iOS opens its keyboard and Paste bar
}

function closePaste() {
  pasteSheet.classList.remove('open');
  pasteBox.blur();
  term.focus();
}

document.getElementById('paste-send').addEventListener('click', () => {
  const text = pasteBox.value;
  closePaste();
  if (text) term.paste(text); // adds bracketed-paste markers when the app asked
});
document.getElementById('paste-cancel').addEventListener('click', closePaste);

document.getElementById('clip-copy').addEventListener('click', openCopy);
document.getElementById('clip-paste').addEventListener('click', openPaste);
