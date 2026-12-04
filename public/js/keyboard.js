// Custom on-screen keyboard: 3 pages (QWERTY, 123, symbols), sticky Ctrl/Shift,
// key-repeat, nearest-key hit testing, the toolbar above it, and the toolbar's
// long-press popup menus.
import { sendData } from './ws-io.js';
import { scheduleFit, setNativeInputMode, blurNativeInput, isNativeInputFocused } from './terminal.js';
import { resetScroll } from './scroll.js';
import { markStart, checkpoint } from './perf.js';
import { latency } from './latency.js';
import { showKeyPopup, hideKeyPopup } from './key-popup.js';
import { createKeyRepeat } from './key-repeat.js';
import { nearestByEdge } from './key-hit.js';
import { createShift } from './shift.js';
import { loadSettings } from './settings-store.js';

const kbKeyboard   = document.getElementById('kb-keyboard');
const kbToolbar    = document.getElementById('kb-toolbar');
const kbCtrlKey    = document.getElementById('kb-ctrl');
const kbCtrlNumKey = document.getElementById('kb-ctrl-num');
const kbCtrlSymKey = document.getElementById('kb-ctrl-sym');
const kbTbCtrlKey  = document.getElementById('tb-ctrl');
const kbTbShiftKey = document.getElementById('tb-shift');
const kbShiftKey   = document.getElementById('kb-shift');

const kbState = {
  toolbarOpen: false,
  keyboardOpen: false,
  ctrlActive: false,
  // Sticky toolbar Shift — distinct from the grid Shift (shift.js, capitalizes
  // grid letter keys). This one modifies Tab/Arrow toolbar presses, since a
  // real device keyboard's own Shift key already handles capitalization but
  // has no way to reach the terminal's Shift+Tab (back-tab) or Shift+Arrow.
  tbShiftActive: false,
  // Native mode: the on-screen grid is hidden and the device's own keyboard
  // drives input (see setNativeKeyboardMode below). Read once at load —
  // settings-panel.js flips it live via the exported setter on toggle.
  nativeMode: loadSettings().nativeKeyboard,
};

const statusBar = document.getElementById('status-bar');
if (kbState.nativeMode) document.documentElement.classList.add('native-kb-mode');

function applyKbState() {
  const showToolbar = kbState.toolbarOpen || kbState.keyboardOpen;

  // Read layout before writes to avoid interleaved reflows
  const targetH = kbState.keyboardOpen ? kbKeyboard.scrollHeight : 0;

  // Batch all DOM writes
  document.documentElement.style.setProperty('--kb-actual-h', targetH + 'px');
  document.documentElement.style.setProperty('--toolbar-visible-h', showToolbar ? 'var(--toolbar-h)' : '0px');
  kbKeyboard.classList.toggle('open', kbState.keyboardOpen);
  kbToolbar.classList.toggle('open', showToolbar);
  statusBar.classList.toggle('pill-hidden', kbState.keyboardOpen);
}

// Key height depends on the viewport, so re-measure after rotation or resize;
// a stale height hides the top key row behind the toolbar.
window.addEventListener('resize', () => {
  if (kbState.nativeMode || !kbState.keyboardOpen) return;
  invalidateKeyCache();
  applyKbState();
});

// Refit terminal after keyboard transition completes
kbKeyboard.addEventListener('transitionend', () => { invalidateKeyCache(); scheduleFit(); });

// ── Native keyboard mode ──────────────────────────────────
// Swaps the drawn on-screen grid for the device's own keyboard. The toolbar
// (Esc/Tab/Ctrl/arrows/hide) stays — it's the only way to reach terminal keys
// a real keyboard doesn't have — but instead of tracking kbState.keyboardOpen
// it tracks the OS keyboard's actual height via visualViewport, since we
// don't control when it opens/closes.
export function setNativeKeyboardMode(enabled) {
  kbState.nativeMode = enabled;
  document.documentElement.classList.toggle('native-kb-mode', enabled);
  setNativeInputMode(enabled);
  if (enabled) {
    kbState.keyboardOpen = false;
    kbState.toolbarOpen = false;
    applyKbState();
  } else {
    document.documentElement.style.setProperty('--kb-actual-h', '0px');
    document.documentElement.style.setProperty('--toolbar-visible-h', '0px');
    kbToolbar.classList.remove('open');
    statusBar.classList.remove('pill-hidden');
  }
}

function updateNativeKbInset() {
  if (!kbState.nativeMode) return;
  const vv = window.visualViewport;
  const kbHeight = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
  const open = kbHeight > 60; // ignore browser-chrome jitter below this
  document.documentElement.style.setProperty('--kb-actual-h', open ? kbHeight + 'px' : '0px');
  document.documentElement.style.setProperty('--toolbar-visible-h', open ? 'var(--toolbar-h)' : '0px');
  kbToolbar.classList.toggle('open', open);
  statusBar.classList.toggle('pill-hidden', open);
}
window.visualViewport?.addEventListener('resize', updateNativeKbInset);
window.visualViewport?.addEventListener('scroll', updateNativeKbInset);

// Tap-outside collapses toolbar (only when toolbar open, keyboard closed)
// Excludes terminal-wrap — the terminal tap handler manages that case
document.addEventListener('pointerdown', (e) => {
  if (!kbState.toolbarOpen || kbState.keyboardOpen) return;
  const termWrapEl = document.getElementById('terminal-wrap');
  if (!kbToolbar.contains(e.target) && !termWrapEl.contains(e.target)) {
    kbState.toolbarOpen = false;
    applyKbState();
  }
});

// Tap terminal to open/dismiss keyboard
{
  const termWrap = document.getElementById('terminal-wrap');
  const connectOverlayEl = document.getElementById('connect-overlay');
  let termTap = null;

  termWrap.addEventListener('touchstart', (e) => {
    if (!connectOverlayEl.classList.contains('hidden')) return;
    const t = e.changedTouches[0];
    termTap = { x: t.clientX, y: t.clientY, time: Date.now(), moved: false };
  }, { passive: true, capture: true });

  termWrap.addEventListener('touchmove', (e) => {
    if (!termTap) return;
    const t = e.changedTouches[0];
    if (Math.hypot(t.clientX - termTap.x, t.clientY - termTap.y) > 8) termTap.moved = true;
  }, { passive: true, capture: true });

  termWrap.addEventListener('touchend', (e) => {
    if (!termTap) return;
    const { moved, time } = termTap;
    termTap = null;
    if (moved || Date.now() - time > 300) return;
    if (kbState.nativeMode) {
      // Mirror the custom grid's tap-to-toggle: the OS keyboard opens itself
      // via xterm's own focus-on-tap, but closing it needs an explicit blur
      // — tapping the terminal again while it's open does that. preventDefault
      // stops the touch's compatibility click from immediately refocusing it.
      if (isNativeInputFocused()) {
        e.preventDefault();
        blurNativeInput();
      }
      return;
    }
    const open = !kbState.keyboardOpen;
    kbState.keyboardOpen = open;
    kbState.toolbarOpen  = open;
    applyKbState();
  }, { passive: false, capture: true });
}

// Page swap helpers
const KB_PAGES = ['kb-page-qwerty', 'kb-page-num', 'kb-page-sym'];
function showKbPage(id) {
  KB_PAGES.forEach(p => document.getElementById(p).classList.toggle('active', p === id));
  invalidateKeyCache();
}

document.getElementById('kb-123-btn').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); showKbPage('kb-page-num');
});
document.getElementById('kb-sym-btn').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); showKbPage('kb-page-sym');
});
document.getElementById('kb-123-from-sym-btn').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); showKbPage('kb-page-num');
});
document.getElementById('kb-abc-btn').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); showKbPage('kb-page-qwerty');
});
document.getElementById('kb-abc-from-sym-btn').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); showKbPage('kb-page-qwerty');
});

// Sticky Ctrl — single tap toggles modifier. tb-ctrl (toolbar) is the one
// reachable in native-keyboard mode; the other three live in the custom grid.
const allCtrlKeys = [kbCtrlKey, kbCtrlNumKey, kbCtrlSymKey, kbTbCtrlKey];
function toggleCtrl() {
  kbState.ctrlActive = !kbState.ctrlActive;
  allCtrlKeys.forEach(k => k.classList.toggle('active', kbState.ctrlActive));
}
function clearCtrl() {
  kbState.ctrlActive = false;
  allCtrlKeys.forEach(k => k.classList.remove('active'));
}

// Consulted by terminal.js's term.onData() so Ctrl also applies to keystrokes
// typed on the device's native keyboard, not just the custom grid.
export function isCtrlActive() { return kbState.ctrlActive; }
export function consumeCtrl() { clearCtrl(); }

allCtrlKeys.forEach(k => {
  k.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    toggleCtrl();
  });
});

// Sticky toolbar Shift — single tap toggles. Consumed by resolveToolbarPayload
// below; has no effect outside Tab/Arrow (there's no standard Shift+Esc, and
// letter capitalization is the device keyboard's/grid's own Shift's job).
function clearTbShift() {
  kbState.tbShiftActive = false;
  kbTbShiftKey.classList.remove('active');
}
kbTbShiftKey.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  kbState.tbShiftActive = !kbState.tbShiftActive;
  kbTbShiftKey.classList.toggle('active', kbState.tbShiftActive);
});

// xterm's extended-key encoding: ESC [ 1 ; <modifier> <letter>, where
// modifier = 1 + shift(1) + alt(2) + ctrl(4). Only Tab and the four arrows
// have well-defined Shift/Ctrl combos here — everything else passes through.
const ARROW_LETTER = { '\x1b[A': 'A', '\x1b[B': 'B', '\x1b[C': 'C', '\x1b[D': 'D' };
function resolveToolbarPayload(key) {
  const raw = key.dataset.send;
  const shift = kbState.tbShiftActive;
  const ctrl = kbState.ctrlActive;
  if (!shift && !ctrl) return raw;

  if (key.id === 'tb-tab') {
    if (!shift) return raw; // Ctrl+Tab has no standard escape — leave Ctrl sticky
    clearTbShift();
    return '\x1b[Z'; // back-tab
  }

  const letter = ARROW_LETTER[raw];
  if (letter) {
    const mod = 1 + (shift ? 1 : 0) + (ctrl ? 4 : 0);
    if (shift) clearTbShift();
    if (ctrl) clearCtrl();
    return `\x1b[1;${mod}${letter}`;
  }

  return raw;
}

// Shift — class toggles instead of mutating 27 key labels
const kbQwertyPage = document.getElementById('kb-page-qwerty');
const shift = createShift();
function applyShift() {
  const on = shift.mode !== 'off';
  kbShiftKey.classList.toggle('active', on);
  kbShiftKey.classList.toggle('locked', shift.mode === 'locked');
  kbQwertyPage.classList.toggle('shifted', on);
}
kbShiftKey.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  shift.tap();
  applyShift();
});

// Key repeat state (for hold-to-repeat keys like ⌫)
const kbRepeat = createKeyRepeat();
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (e) => kbRepeat.release(e.pointerId));
}

// ── Nearest-key hit testing ───────────────────────────────
let kbKeyCache = null; // { pageId: string, keys: [{el, cx, cy}] }

export function invalidateKeyCache() { kbKeyCache = null; }

function findNearestKey(x, y) {
  const activePage = kbKeyboard.querySelector('.kb-page.active');
  if (!activePage) return null;
  if (kbKeyCache?.pageId !== activePage.id) {
    const all = Array.from(activePage.querySelectorAll('.kb-key')).map(el => {
      const r = el.getBoundingClientRect();
      const isData = el.hasAttribute('data-char') || el.hasAttribute('data-send');
      return { el, r, isData };
    });
    kbKeyCache = { pageId: activePage.id, all };
  }
  // Exact rect hit across ALL keys — non-data keys (ctrl, shift, page buttons) return null
  // so their own handlers take over uninterrupted
  for (const k of kbKeyCache.all) {
    const r = k.r;
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
      return k.isData ? k.el : null;
    }
  }
  // Fallback for taps in the gaps between keys (data keys only)
  return nearestByEdge(kbKeyCache.all.filter((k) => k.isData), x, y)?.el ?? null;
}

// Toolbar ⇧ + Return starts a new line without sending (Esc Return), which
// Claude Code and zsh both understand. Also used for the native keyboard.
export function shiftReturn(data) {
  if (data !== '\r' || !kbState.tbShiftActive) return data;
  clearTbShift();
  return '\x1b\r';
}

// Shared dispatch logic
function kbDispatch(key) {
  resetScroll();
  let payload;
  if (key.dataset.char !== undefined) {
    const ch = shift.mode !== 'off' ? key.dataset.char.toUpperCase() : key.dataset.char;
    if (kbState.ctrlActive) {
      payload = String.fromCharCode(ch.toLowerCase().charCodeAt(0) - 96);
      clearCtrl();
    } else {
      payload = ch;
    }
    shift.typed();
    applyShift();
  } else {
    payload = key.dataset.send;
    payload = shiftReturn(payload);
  }
  sendData(payload);
  // As on iOS, a space typed on a number or symbol page returns to letters.
  if (payload === ' ' && !kbQwertyPage.classList.contains('active')) showKbPage('kb-page-qwerty');
}

// Hot path: identify key → immediate pressed state → resolve & send.
// Ctrl/Shift/page-nav buttons never reach here — their own pointerdown
// handlers (registered above) call stopPropagation() first.
function isDataKey(el) {
  return el != null && (el.dataset.char !== undefined || el.dataset.send !== undefined);
}

function pressKey(key, e) {
  key.setPointerCapture?.(e.pointerId);
  if (kbKeyboard.contains(key)) showKeyPopup(key, shift.mode !== 'off', e.pointerId);
  key.classList.add('pressed');

  const release = () => {
    key.classList.remove('pressed');
    hideKeyPopup(e.pointerId);
    kbRepeat.release(e.pointerId);
    if (key.hasPointerCapture?.(e.pointerId)) {
      try { key.releasePointerCapture(e.pointerId); } catch {}
    }
  };
  key.addEventListener('pointerup', release, { once: true });
  key.addEventListener('pointercancel', release, { once: true });
}

// Fingers currently down, so timings taken with two thumbs are kept apart.
const fingers = new Set();
document.addEventListener('pointerdown', (e) => fingers.add(e.pointerId), true);
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (e) => fingers.delete(e.pointerId), true);
}
kbKeyboard.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) latency.add('touch', performance.now() - e.timeStamp);
}, { passive: true });

kbKeyboard.addEventListener('pointerdown', (e) => {
  const entered = performance.now();
  const t0 = markStart();

  // Fast path: the pointer landed directly on a real key element — no rect
  // math needed. Fall back to the cached nearest-key lookup only for taps
  // that miss every key (the gap between them).
  let key = e.target.closest('.kb-key');
  if (!isDataKey(key)) key = findNearestKey(e.clientX, e.clientY);
  if (!isDataKey(key)) return;
  const alone = fingers.size <= 1;
  latency.add(alone ? 'tap' : '2-thumb', entered - e.timeStamp);

  e.preventDefault(); // block iOS text selection, callout, and system highlight

  pressKey(key, e);
  checkpoint(t0, 'pressed-class');

  kbDispatch(key);
  checkpoint(t0, 'dispatch-done');
  latency.add('work', performance.now() - entered);
  // A task queued from the next frame callback runs just after that frame is
  // painted. The display adds more time that the page cannot see.
  if (alone) {
    requestAnimationFrame(() => setTimeout(() => latency.add('paint', performance.now() - e.timeStamp)));
  }

  if (key.hasAttribute('data-repeat')) {
    kbRepeat.start(e.pointerId, () => sendData(key.dataset.send));
  }
}, { passive: false });

// No toolbar button may take focus: in native-keyboard mode that blurs xterm's
// textarea and closes the keyboard. Focus moves on mousedown, which touch input
// also fires, so this covers every button, long-press ones included.
kbToolbar.addEventListener('mousedown', (e) => e.preventDefault());

// Toolbar key dispatch (data-lp buttons manage their own long-press gesture
// below and are skipped here; Ctrl has no data-send and is handled by its own
// listener above). preventDefault keeps focus on xterm's hidden textarea so
// tapping the toolbar doesn't dismiss the native keyboard mid-session.
kbToolbar.addEventListener('pointerdown', (e) => {
  const key = e.target.closest('[data-send]');
  if (!key || key.hasAttribute('data-lp')) return;
  e.preventDefault();
  e.stopPropagation();
  pressKey(key, e);
  resetScroll();
  const payload = resolveToolbarPayload(key); // sticky modifiers are used up here
  sendData(payload);
  if (key.hasAttribute('data-repeat')) kbRepeat.start(e.pointerId, () => sendData(payload));
}, { passive: false });

document.getElementById('tb-hide-kb').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  blurNativeInput();
});

// ── Toolbar long-press system ─────────────────────────────
const tbPopup   = document.getElementById('tb-popup');
let tbLpTimer   = null;
let tbLpActive  = false;
let tbLpItems   = [];
let tbLpHigh    = null;

const TB_MENUS = {
  'tb-esc': [
    { label: '^\\  SIGQUIT',       send: '\x1c' },
    { label: 'Alt+.  last arg',    send: '\x1b.' },
  ],
};

function openTbPopup(btn, items) {
  tbLpItems = items;
  tbPopup.innerHTML = items.map((item, i) =>
    `<div class="tp-item" data-idx="${i}">${item.label}</div>`
  ).join('');

  const rect = btn.getBoundingClientRect();
  const popupW = 200;
  let left = rect.left + rect.width / 2 - popupW / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - popupW - 8));
  const bottom = window.innerHeight - rect.top + 6;

  tbPopup.style.cssText = `left:${left}px;bottom:${bottom}px;width:${popupW}px`;
  tbLpActive = true;
  tbPopup.classList.add('open');
}

export function closeTbPopup() {
  tbLpActive = false;
  tbPopup.classList.remove('open');
  if (tbLpHigh) { tbLpHigh.classList.remove('highlighted'); tbLpHigh = null; }
}

function highlightTbAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const item = el?.closest('.tp-item') || null;
  if (item === tbLpHigh) return;
  if (tbLpHigh) tbLpHigh.classList.remove('highlighted');
  tbLpHigh = item;
  if (tbLpHigh) tbLpHigh.classList.add('highlighted');
}

// Wire up long-press on each data-lp toolbar button
kbToolbar.querySelectorAll('[data-lp]').forEach(btn => {
  btn.addEventListener('touchstart', (e) => {
    btn.classList.add('pressed'); // immediate feedback, independent of the long-press timer
    tbLpTimer = setTimeout(() => {
      const menu = TB_MENUS[btn.id];
      if (menu) openTbPopup(btn, menu);
    }, 400);
  }, { passive: true });

  btn.addEventListener('touchmove', (e) => {
    if (!tbLpActive) return;
    const t = e.touches[0];
    highlightTbAt(t.clientX, t.clientY);
  }, { passive: true });

  btn.addEventListener('touchend', (e) => {
    btn.classList.remove('pressed');
    clearTimeout(tbLpTimer);
    if (tbLpActive) {
      const payload = tbLpItems[parseInt(tbLpHigh?.dataset.idx, 10)]?.send;
      closeTbPopup();
      if (payload !== undefined) sendData(payload);
    } else {
      // Short tap — send the button's own payload
      sendData(btn.dataset.send);
    }
  });

  btn.addEventListener('touchcancel', () => {
    btn.classList.remove('pressed');
    clearTimeout(tbLpTimer);
    closeTbPopup();
  });
});

// Tap outside closes the popup
document.addEventListener('pointerdown', (e) => {
  if (tbLpActive && !tbPopup.contains(e.target)) closeTbPopup();
});
