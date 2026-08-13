// xterm.js terminal instance, fit/resize handling, and keyboard input wiring.
import { loadSettings } from './settings-store.js';
import { getWs, sendData, sendMsg } from './ws-io.js';
import { invalidateKeyCache } from './keyboard.js';

const settings = loadSettings();

export const term = new Terminal({
  fontFamily: "'JetBrains Mono', monospace",
  fontSize: settings.fontSize,
  lineHeight: 1.2,
  cursorBlink: true,
  cursorStyle: settings.cursorStyle,
  scrollback: settings.scrollback,
  allowProposedApi: true,
  theme: {
    background: '#0a0e14',
    foreground: '#b3b1ad',
    cursor: '#00ff9f',
    cursorAccent: '#0a0e14',
    selectionBackground: 'rgba(0,255,159,0.2)',
    black: '#0a0e14',
    red: '#ff4444',
    green: '#00ff9f',
    yellow: '#ffb454',
    blue: '#4d9de0',
    magenta: '#c397d8',
    cyan: '#5ccfe6',
    white: '#b3b1ad',
    brightBlack: '#4a5568',
    brightRed: '#ff6b6b',
    brightGreen: '#00ffb3',
    brightYellow: '#ffd580',
    brightBlue: '#6ab0f5',
    brightMagenta: '#d4aaff',
    brightCyan: '#7fe8f2',
    brightWhite: '#e8e6e3',
  },
});

export const fitAddon = new FitAddon.FitAddon();
term.loadAddon(fitAddon);
term.open(document.getElementById('terminal'));

// Suppress iOS native keyboard — we'll drive input from a custom keyboard
const xtermTextarea = document.querySelector('.xterm-helper-textarea');
if (xtermTextarea) xtermTextarea.setAttribute('inputmode', 'none');

term.writeln('\x1b[32mTermTunnel\x1b[0m \x1b[2m— WebSocket SSH Bridge\x1b[0m');
term.writeln('\x1b[2mEnter connection details to begin.\x1b[0m');
term.writeln('');

// ── Resize handling ───────────────────────────────────────
let fitDebounce = null;

export function doFit() {
  try { fitAddon.fit(); } catch {}
  term.scrollToBottom();
  if (getWs()?.readyState === WebSocket.OPEN) {
    sendMsg({ type: 'resize', cols: term.cols, rows: term.rows });
  }
}

export function scheduleFit() {
  clearTimeout(fitDebounce);
  fitDebounce = setTimeout(doFit, 50);
}

const resizeObserver = new ResizeObserver(scheduleFit);
resizeObserver.observe(document.getElementById('terminal-wrap'));

window.visualViewport?.addEventListener('resize', scheduleFit);
window.addEventListener('resize', () => { invalidateKeyCache(); scheduleFit(); });

// ── Terminal input → WebSocket ────────────────────────────
term.onData((data) => {
  sendData(data);
});
