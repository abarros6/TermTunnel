// tmux integration: path/keybind detection and session helpers.
//
// Nothing here goes through a shell, so arguments are never subject to shell
// metacharacter expansion. Session names additionally go through
// isValidSessionName() before use anywhere.
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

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

// "=" makes tmux match the name exactly; a bare name also matches by prefix.
const exact = (name) => `=${name}`;
const exactPane = (name) => `=${name}:`;

export function hasSession(name) {
  if (!tmuxPath) return false;
  try { execFileSync(tmuxPath, ['has-session', '-t', exact(name)], { stdio: 'ignore' }); return true; }
  catch { return false; }
}

// The helpers below run while terminals are live, so they must not block.
// (Detection above runs at startup or once per connect, and stays synchronous.)
export async function runAsync(args) {
  return (await execFileAsync(tmuxPath, args, { timeout: 5000 })).stdout.trim();
}

// Like runAsync, but keeps blank lines: they are part of a captured screen.
export async function capture(args) {
  return (await execFileAsync(tmuxPath, args, { timeout: 5000, maxBuffer: 8 << 20 })).stdout.replace(/\n$/, '');
}

async function tryRunAsync(args) {
  try { return (await execFileAsync(tmuxPath, args, { timeout: 5000 })).stdout.trim(); }
  catch { return null; }
}

export async function listSessions() {
  if (!tmuxPath) return [];
  const out = await tryRunAsync(['list-sessions', '-F', '#{session_name}']);
  if (!out) return [];
  return out.split('\n').filter(s => s && !s.startsWith('tt_ph_'));
}

export async function killSession(name) {
  if (!tmuxPath) throw new Error('tmux not available');
  await runAsync(['kill-session', '-t', exact(name)]);
  // The phone's grouped copy shares the windows; left alone it keeps them running.
  await tryRunAsync(['kill-session', '-t', exact(`tt_ph_${name}`)]);
}

// null = session/pane info not available yet (caller should retry later)
export async function isMultiPane(name) {
  const out = await tryRunAsync(['list-panes', '-t', exactPane(name)]);
  if (out === null) return null;
  return out.split('\n').length > 1;
}

export async function isZoomed(name) {
  return (await tryRunAsync(['display-message', '-t', exactPane(name), '-p', '#{window_zoomed_flag}'])) === '1';
}

export async function setZoomed(name) {
  await tryRunAsync(['resize-pane', '-t', exactPane(name), '-Z']);
}

// Arguments for the tmux client the pty runs: attach to (or create) a session,
// mirroring an existing one into a grouped session so the phone gets its own
// terminal size. -u forces UTF-8, which tmux cannot infer under launchd.
export function buildAttachArgs(sessionName) {
  if (!isValidSessionName(sessionName)) throw new Error(`invalid session name: ${sessionName}`);
  if (hasSession(sessionName)) {
    const phoneSession = `tt_ph_${sessionName}`;
    return {
      args: ['-u', 'new-session', '-A', '-s', phoneSession, '-t', exact(sessionName), '-e', 'TERMTUNNEL=1'],
      isGrouped: true,
      phoneSession,
    };
  }
  return {
    args: ['-u', 'new-session', '-s', sessionName, '-e', 'TERMTUNNEL=1'],
    isGrouped: false,
    phoneSession: null,
  };
}

// Environment for the pty. TMUX is dropped so a server started from inside tmux
// can still attach.
export function buildPtyEnv(base, shell) {
  const env = { ...base, SHELL: shell, TERMTUNNEL: '1' };
  delete env.TMUX;
  delete env.TMUX_PANE;
  if (!env.LANG && !env.LC_ALL && !env.LC_CTYPE) env.LANG = 'en_US.UTF-8';
  return env;
}

// What the pty should execute. tmux is started through the user's interactive
// shell so sessions inherit what their rc files export (PATH and so on). The
// tmux arguments stay separate argv entries; nothing is interpolated into the
// script. fish has no "$@", so it runs tmux directly.
export function buildLaunch(shell, tmuxBin, args) {
  if (shell.endsWith('/fish')) return { file: tmuxBin, args };
  return { file: shell, args: ['-i', '-c', 'exec "$0" "$@"', tmuxBin, ...args] };
}
