// localStorage persistence for user settings and last-used connection info.
const SETTINGS_KEY = 'termtunnel_settings';
const CONN_KEY = 'termtunnel_conn';

export const defaultSettings = {
  fontSize: 14,
  scrollback: 2000,
  cursorStyle: 'block',
  autoReconnect: true,
  kbFontSize: 22,
  nativeKeyboard: false,
};

export function loadSettings() {
  try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return { ...defaultSettings }; }
}

export function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function loadConn() {
  try { return JSON.parse(localStorage.getItem(CONN_KEY) || '{}'); }
  catch { return {}; }
}

export function saveConn(c) {
  localStorage.setItem(CONN_KEY, JSON.stringify(c));
}
