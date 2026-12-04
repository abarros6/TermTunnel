// Settings panel: font/scrollback/cursor/auto-reconnect controls, version
// display and update check, and the reconnect/switch-session actions.
import { loadSettings, saveSettings, loadConn } from './settings-store.js';
import { term, doFit } from './terminal.js';
import { reconnect, disconnect, showOverlay, setStatus } from './connection.js';
import { loadSessions } from './session-picker.js';
import { latency } from './latency.js';
import { sendMsg } from './ws-io.js';
import { closeTbPopup, setNativeKeyboardMode } from './keyboard.js';

const settings = loadSettings();
document.documentElement.style.setProperty('--kb-font-size', settings.kbFontSize + 'px');

// ── Reconnect / switch session ────────────────────────────
document.getElementById('reconnect-btn').addEventListener('click', () => {
  closeSettings();
  reconnect(loadConn().session || 'termtunnel');
});

document.getElementById('switch-btn').addEventListener('click', () => {
  closeSettings();
  closeTbPopup();
  disconnect();
  loadSessions();
  showOverlay();
});

// ── Settings panel ────────────────────────────────────────
const backdrop = document.getElementById('settings-backdrop');
const panel = document.getElementById('settings-panel');

function openSettings() {
  const s = loadSettings();
  document.getElementById('set-fontsize').value = s.fontSize;
  document.getElementById('set-kb-fontsize').value = s.kbFontSize;
  document.getElementById('set-scrollback').value = s.scrollback;
  document.querySelectorAll('#set-cursor .seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.value === s.cursorStyle);
  });
  document.getElementById('set-reconnect').checked = s.autoReconnect;
  document.getElementById('set-native-kb').checked = s.nativeKeyboard;
  backdrop.classList.add('open');
  panel.classList.add('open');
  fetchVersion();
  measureNetwork();
}

// A short burst of pings, so the network figure is fresh when the panel opens.
function measureNetwork(remaining = 10) {
  if (!panel.classList.contains('open')) return;
  document.getElementById('latency-readout').textContent = latency.summary();
  if (remaining === 0) return;
  sendMsg({ type: 'ping' });
  setTimeout(() => measureNetwork(remaining - 1), 300);
}
function closeSettings() {
  backdrop.classList.remove('open');
  panel.classList.remove('open');
  applySettings();
  term.focus();
}

// ── Version / update check ────────────────────────────────
function fetchVersion() {
  fetch('/api/version')
    .then(r => r.json())
    .then(v => {
      document.getElementById('version-hash').textContent = `${v.shortHash} · ${v.branch}`;
    })
    .catch(() => {});
}

document.getElementById('check-update-btn').addEventListener('click', () => {
  const btn = document.getElementById('check-update-btn');
  const status = document.getElementById('update-status');
  btn.disabled = true;
  btn.textContent = '…';
  status.textContent = '';
  status.className = '';
  fetch('/api/check-update')
    .then(r => r.json())
    .then(data => {
      if (data.error) {
        status.textContent = 'Check failed — is git available on the server?';
      } else if (data.upToDate) {
        status.textContent = 'Up to date.';
      } else {
        status.textContent = `${data.behind} commit${data.behind === 1 ? '' : 's'} behind — run update.sh in the terminal.`;
        status.classList.add('has-update');
      }
    })
    .catch(() => { status.textContent = 'Check failed.'; })
    .finally(() => { btn.disabled = false; btn.textContent = 'Check'; });
});

document.getElementById('settings-btn').addEventListener('click', openSettings);
document.getElementById('settings-close-btn').addEventListener('click', closeSettings);
backdrop.addEventListener('click', closeSettings);

document.querySelectorAll('#set-cursor .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#set-cursor .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

function applySettings() {
  const s = {
    fontSize: parseInt(document.getElementById('set-fontsize').value, 10) || 14,
    kbFontSize: parseInt(document.getElementById('set-kb-fontsize').value, 10) || 22,
    scrollback: parseInt(document.getElementById('set-scrollback').value, 10) || 2000,
    cursorStyle: document.querySelector('#set-cursor .seg-btn.active')?.dataset.value || 'block',
    autoReconnect: document.getElementById('set-reconnect').checked,
    nativeKeyboard: document.getElementById('set-native-kb').checked,
  };
  saveSettings(s);
  document.documentElement.style.setProperty('--kb-font-size', s.kbFontSize + 'px');
  Object.assign(term.options, {
    fontSize: s.fontSize,
    scrollback: s.scrollback,
    cursorStyle: s.cursorStyle,
  });
  setNativeKeyboardMode(s.nativeKeyboard);
  doFit();
}
