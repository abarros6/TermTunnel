// Entry point — each module wires up its own DOM listeners on import.
// See public/js/ for: ws-io (raw socket send), terminal (xterm + fit),
// connection (connect/reconnect/status/overlay), scroll (copy-mode scroll
// pill), keyboard (custom on-screen keyboard + toolbar), session-picker
// (connect-overlay session list), settings-panel (settings UI).
import './js/ws-io.js';
import './js/terminal.js';
import './js/connection.js';
import './js/scroll.js';
import './js/keyboard.js';
import './js/session-picker.js';
import './js/settings-panel.js';
import './js/clipboard.js';
