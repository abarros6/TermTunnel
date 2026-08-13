// tmux integration: path/keybind detection and session helpers.
//
// All shell interaction here uses execFileSync (no shell), so arguments are
// never subject to shell metacharacter expansion. Session names additionally
// go through isValidSessionName() before use anywhere — including before
// being embedded in the command line we type into the pty in
// buildAttachCommand(), since typed keystrokes can't be shell-escaped after
// the fact the way a spawned argv can.
import { execFileSync } from 'child_process';

const SESSION_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export function isValidSessionName(name) {
  return typeof name === 'string' && SESSION_NAME_RE.test(name);
}

function detectTmuxPath() {
  try { return execFileSync('which', ['tmux']).toString().trim(); }
  catch { return null; }
}

export const tmuxPath = detectTmuxPath();

function run(args) {
  return execFileSync(tmuxPath, args).toString().trim();
}

function tryRun(args) {
  try { return run(args); } catch { return null; }
}

// Convert a tmux key name to the actual bytes to send
function keyChar(k) {
  const cx = k.match(/^C-(.+)$/i);
  if (cx) {
    const c = cx[1].toLowerCase();
    return c === 'space' ? '\x00' : String.fromCharCode(c.charCodeAt(0) - 96);
  }
  const mx = k.match(/^M-(.+)$/i);
  if (mx) return '\x1b' + mx[1];
  return { Space: ' ', Enter: '\r', Tab: '\t', Escape: '\x1b', BSpace: '\x7f' }[k] ?? k;
}

// Detect tmux prefix and key bindings. Falls back to C-b defaults.
function detectKeybinds() {
  let pfx = '\x02'; // C-b default
  const kb = {
    prefix: pfx,
    newWindow: pfx + 'c',
    nextWindow: pfx + 'n',
    prevWindow: pfx + 'p',
    copyMode: pfx + '[',
    detach: pfx + 'd',
    zoom: pfx + 'z',
  };
  if (!tmuxPath) return kb;
  try {
    // Detect prefix key (handles C-x, plain chars like `, named keys)
    const prefixOut = run(['show-options', '-g', 'prefix']);
    const pm = prefixOut.match(/^prefix\s+(.+)$/);
    if (pm) pfx = keyChar(pm[1].trim());
    kb.prefix = pfx;

    // Map tmux command → keybinds property (first match wins)
    const wanted = {
      'new-window':     'newWindow',
      'next-window':    'nextWindow',
      'previous-window':'prevWindow',
      'copy-mode':      'copyMode',
      'detach-client':  'detach',
      'resize-pane -Z': 'zoom',
    };
    const found = new Set();

    const keysOut = run(['list-keys', '-T', 'prefix']);
    for (const line of keysOut.split('\n')) {
      // handles optional -r flag: bind-key [-r] -T prefix <key> <cmd>
      const m = line.match(/^bind-key\s+(?:-r\s+)?-T\s+prefix\s+(\S+)\s+(.+)$/);
      if (!m) continue;
      const [, key, cmd] = m;
      for (const [tmuxCmd, prop] of Object.entries(wanted)) {
        if (!found.has(prop) && cmd.trim().startsWith(tmuxCmd)) {
          kb[prop] = pfx + keyChar(key);
          found.add(prop);
          break;
        }
      }
    }
  } catch {}
  return kb;
}

export const keybinds = detectKeybinds();

export function hasSession(name) {
  if (!tmuxPath) return false;
  try { execFileSync(tmuxPath, ['has-session', '-t', name]); return true; }
  catch { return false; }
}

export function listSessions() {
  if (!tmuxPath) return [];
  const out = tryRun(['list-sessions', '-F', '#{session_name}']);
  if (!out) return [];
  return out.split('\n').filter(s => s && !s.startsWith('tt_ph_'));
}

export function killSession(name) {
  if (!tmuxPath) throw new Error('tmux not available');
  execFileSync(tmuxPath, ['kill-session', '-t', name]);
}

// null = session/pane info not available yet (caller should retry later)
export function isMultiPane(name) {
  const out = tryRun(['list-panes', '-t', name]);
  if (out === null) return null;
  return out.split('\n').length > 1;
}

export function isZoomed(name) {
  const out = tryRun(['display-message', '-t', name, '-p', '#{window_zoomed_flag}']);
  return out === '1';
}

export function setZoomed(name) {
  tryRun(['resize-pane', '-t', name, '-Z']);
}

// Builds the literal command line to type into the pty to attach to (or
// create) a tmux session, mirroring an existing session into a grouped
// session so the phone gets its own terminal size.
export function buildAttachCommand(sessionName) {
  if (!isValidSessionName(sessionName)) throw new Error(`invalid session name: ${sessionName}`);
  if (hasSession(sessionName)) {
    const phoneSession = `tt_ph_${sessionName}`;
    return {
      cmd: `exec ${tmuxPath} new-session -A -s "${phoneSession}" -t "${sessionName}" -e TERMTUNNEL=1\r`,
      isGrouped: true,
      phoneSession,
    };
  }
  return {
    cmd: `exec ${tmuxPath} new-session -s "${sessionName}" -e TERMTUNNEL=1\r`,
    isGrouped: false,
    phoneSession: null,
  };
}
