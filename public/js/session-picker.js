// Connect-overlay session list: fetches available tmux sessions, lets the
// user pick or create one, and kicks off the initial connection.
import { loadConn, saveConn } from './settings-store.js';
import { connect, setError } from './connection.js';

// Must match the server's validation in lib/tmux.js (isValidSessionName) —
// session names are typed directly into a real shell on the server, so
// only a safe, narrow charset is allowed.
const SESSION_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;

let selectedSession = null;

const inpSessionNew = document.getElementById('inp-session-new');

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function selectSession(value) {
  selectedSession = value;
  setError('');
  document.getElementById('session-list').querySelectorAll('.session-item').forEach(el => {
    el.classList.toggle('selected', el.dataset.session === value);
  });
}

async function killSession(name) {
  try {
    const r = await fetch(`/api/sessions/${encodeURIComponent(name)}`, { method: 'DELETE' });
    return r.ok;
  } catch {
    return false;
  }
}

export async function loadSessions() {
  const subtitle = document.getElementById('connect-subtitle');
  const connectBtn = document.getElementById('connect-btn');
  const list = document.getElementById('session-list');
  try {
    const r = await fetch('/api/sessions');
    if (!r.ok) throw new Error();
    const { sessions } = await r.json();
    const saved = loadConn();
    const active = sessions || [];

    const items = [];
    if (saved.session && !active.includes(saved.session)) {
      items.push({ value: '__last__', label: `↩ last: ${saved.session}`, killable: false });
    }
    for (const s of active) {
      items.push({ value: s, label: s, killable: true });
    }
    items.push({ value: '__new__', label: '＋  New session…', killable: false, isNew: true });

    list.innerHTML = items.map(item =>
      `<div class="session-item${item.isNew ? ' session-new-item' : ''}" data-session="${escHtml(item.value)}">` +
      `<span class="session-name">${escHtml(item.label)}</span>` +
      (item.killable ? `<button class="session-kill-btn" data-kill="${escHtml(item.value)}">×</button>` : '') +
      `</div>`
    ).join('');

    // Determine default selection
    let defaultVal;
    if (saved.session && active.includes(saved.session)) defaultVal = saved.session;
    else if (active.length > 0) defaultVal = active[0];
    else if (saved.session) defaultVal = '__last__';
    else defaultVal = '__new__';

    selectSession(defaultVal);
    if (defaultVal === '__new__') {
      inpSessionNew.classList.remove('d-none');
    } else {
      inpSessionNew.classList.add('d-none');
    }

    list.querySelectorAll('.session-item').forEach(el => {
      el.addEventListener('click', () => {
        const val = el.dataset.session;
        selectSession(val);
        if (val === '__new__') {
          inpSessionNew.classList.remove('d-none');
          inpSessionNew.focus();
        } else {
          inpSessionNew.classList.add('d-none');
        }
      });
    });

    list.querySelectorAll('.session-kill-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const name = btn.dataset.kill;
        btn.disabled = true;
        btn.textContent = '…';
        const ok = await killSession(name);
        if (ok) await loadSessions();
        else { btn.disabled = false; btn.textContent = '×'; }
      });
    });

    subtitle.textContent = 'Choose a session';
    connectBtn.disabled = false;
  } catch {
    subtitle.textContent = 'Server offline';
    connectBtn.disabled = true;
  }
}

async function initConnectScreen() {
  try {
    const r = await fetch('/health');
    if (!r.ok) throw new Error();
    await loadSessions();
  } catch {
    document.getElementById('connect-subtitle').textContent = 'Server offline';
  }
}

// ── Connect form ──────────────────────────────────────────
document.getElementById('connect-btn').addEventListener('click', () => {
  let session;
  if (selectedSession === '__new__') {
    session = inpSessionNew.value.trim() || 'termtunnel';
  } else if (selectedSession === '__last__') {
    session = loadConn().session || 'termtunnel';
  } else {
    session = selectedSession || 'termtunnel';
  }
  if (!SESSION_NAME_RE.test(session)) {
    setError('Session names: letters, numbers, "-", "_", "." only (max 64 chars)');
    return;
  }
  saveConn({ session });
  connect(session);
});

initConnectScreen();
