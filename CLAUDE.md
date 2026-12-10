# TermTunnel — Claude Context

## What This Project Is

TermTunnel is a mobile terminal PWA. It gives you a full terminal on your iPhone (or Android) via a browser-based xterm.js client over WebSocket, tunneled through Tailscale. The server spawns a local pty (via `node-pty`) inside tmux so sessions survive the WebSocket dropping (e.g. switching apps on iPhone).

```
iPhone/Android (Safari/Chrome web app + xterm.js) → WebSocket → Node.js server → node-pty → tmux → shell
```

Built for iPhone; Android is untested. **Development is paused (December 2026).** Read `docs/BACKLOG.md` for what is unverified and what is next, `docs/ARCHITECTURE.md` for the reasoning, and `docs/OPERATIONS.md` for running it. Keep the app lightweight: the owner does not want features that add moving parts without being asked.

## Architecture

- **server.js** — ESM Node.js entry point. Wires up the origin check, optional access guard, static serving, the `lib/routes.js` API router and the `lib/wsHandler.js` WebSocket handler, one listener per `TERMTUNNEL_HOST` address.
- **lib/tmux.js** — All tmux interaction: path/keybind detection, session helpers (`hasSession`, `listSessions`, `killSession`, zoom state), and `isValidSessionName()` / `buildAttachArgs()`. Tmux calls use `execFile`/`execFileSync` (no shell; async for anything that runs while terminals are live), and session names are validated against a strict charset (`^[A-Za-z0-9_.-]{1,64}$`) before use anywhere. This validation is a security boundary: it's what closed a command-injection hole where a crafted `?session=` WS query param used to reach `execSync` string interpolation and a live shell prompt directly. `buildAttachArgs()` and `buildPtyEnv()` describe the tmux client that runs in the pty.
- **lib/routes.js** — REST API: `/health`, `/api/version`, `/api/check-update`, `/api/peers` (Tailscale peer discovery, probes each peer for a running TermTunnel instance), `/api/sessions` (list/kill tmux sessions).
- **lib/origin.js** — Always-on `Origin`/`Host` check for HTTP and WS upgrades (cross-site and DNS-rebinding protection). Custom domains need `TERMTUNNEL_ALLOWED_HOSTS`.
- **lib/access.js** — Optional identity check (`TERMTUNNEL_ALLOWED_LOGINS`) via `tailscale whois`; fails closed. See `SECURITY.md`.
- **lib/protocol.js** — Validates client WS messages; malformed ones are dropped.
- **lib/wsHandler.js** — Per-connection WS handler. Spawns a local pty via `node-pty`, runs a tmux client in it (via `shell -i -c`, no typed commands) for persistence via `lib/tmux.js`, sends PTY output at once when idle and batches bursts into 16ms windows (a large first read waits 2ms for the rest of its redraw; `lib/outputBatcher.js`).
- **lib/scroll.js**, **lib/flow.js**, **lib/zoom.js** — server side of swipe scrolling and history capture; output flow control; keeping the phone's grouped pane zoomed.
- **public/index.html** — Single-page PWA shell. No build step. Loads xterm.js from CDN. Contains the connect screen (with tmux session picker), xterm terminal, custom 3-page keyboard, floating status pill, copy and paste sheets, and settings panel.
- **public/app.js** — Slim entry point; imports the modules below for their side effects (each wires its own DOM listeners on import).
- **public/js/** — Frontend logic as native ES modules (no bundler, loaded directly by the browser):
  - `ws-io.js` — owns the live WebSocket reference; raw `sendData`/`sendMsg`.
  - `terminal.js` — xterm.js instance, fit/resize handling.
  - `connection.js` — connect/reconnect/backoff, status dot, reconnect toast, connect overlay.
  - `scroll.js` — swipe-to-scroll gestures (`swipe.js` holds the testable momentum logic) and the back-to-bottom button. In the shell it fetches a history snapshot that `history-view.js` (+ `ansi.js`) shows as natively scrolled page content; in full-screen apps `lib/scroll.js` scrolls through tmux.
  - `keyboard.js` — the custom on-screen keyboard, its toolbar, and the toolbar's long-press popups.
  - `session-picker.js` — connect-overlay session list (fetch/select/kill/create) and the initial connect.
  - `settings-panel.js` — settings UI, version/update check, reconnect/switch-session actions.
  - `settings-store.js` — localStorage persistence for settings and last-used connection.
  - `session-switch.js` — sideways swipe on the terminal to move between tmux sessions (alphabetical, wraps); `swipe-sessions.js` holds the testable decisions. `scroll.js` decides whether a touch is a scroll or a switch.
  - `clipboard.js` — long-press menu on the terminal with Copy (history or screen as selectable text, `clip-text.js`) and Paste (a box sent with `term.paste()`). The page is plain http, so the browser clipboard API is unavailable.
  - `heartbeat.js` — ping/pong dead-socket detection. `history-view.js` + `ansi.js` — the locally scrolled history.
  - `latency.js` — network, echo and per-stage key timings shown in Settings.
  - `key-popup.js`, `key-repeat.js`, `key-hit.js`, `shift.js` — pop-up preview, per-finger hold-to-repeat, gap hit testing, one-shot/locked Shift (testable logic used by `keyboard.js`).
  - `perf.js` — dev-only input-latency instrumentation, off by default. Enable with `?perf=1` (persists to `localStorage.termtunnel_perf`) to log pointerdown→pressed-class, pointerdown→dispatch-done, and send→terminal-output timings to the console. Every call is a single boolean check when disabled, so it's safe to leave inline in the keyboard hot path.
  - A few of these import each other cyclically (e.g. `terminal.js` ↔ `keyboard.js`, `terminal.js` ↔ `scroll.js`) — safe here because every cross-module call happens inside a deferred event-handler callback, never at a module's own top level, and the exported names involved are all `function` declarations (hoisted before any module body evaluates) rather than `const` bindings.
- **public/manifest.json** — PWA manifest for standalone display and home screen install.
- **public/sw.js** — Unregister stub. Replaces a previous caching service worker. Clears all caches from old installs and unregisters itself. Does nothing for new installs.
- **setup.sh** — One-shot setup script for new machines. Installs Xcode CLI tools, Homebrew, Node.js, tmux, npm deps, launchd service. Prints connection info at the end.
- **.env** — Optional per-machine config, gitignored: `PORT`, `TERMTUNNEL_HOST`, `TERMTUNNEL_ALLOWED_LOGINS`, `TERMTUNNEL_ALLOWED_HOSTS`, `TAILSCALE_BIN`, `THEME_COLOR`.
- **test/**, **scripts/**, **bin/termtunnel** — `npm test`; `npm run bench`, icon generator, access setup (`configure-access.sh`, run by `setup.sh`) and the node-pty permission fix; the command line helper.
- **LIMITATIONS.md** — Reference doc covering iOS/Android PWA capabilities and restrictions.

## Message Protocol (WebSocket)

Connection: `ws(s)://host:port/ws?session=<session-name>&flow=1&cols=<n>&rows=<n>` (`cols`/`rows`: initial pty size; `flow=1`: the client sends `{type: 'ack', chars}` as it draws, and the server pauses the pty when too far ahead — `lib/flow.js`)

All messages are JSON (messages over 512 bytes are compressed with permessage-deflate):

Client → Server:
- `{type: 'data', data: base64}` — terminal input
- `{type: 'resize', cols, rows}` — terminal resize
- `{type: 'scroll', lines}` — swipe scroll (positive = back into history)
- `{type: 'scroll-end'}` — return to the live prompt
- `{type: 'history'}` — ask for scrollback; answered by `{type: 'history', rows, data}` (`data: null` in full-screen apps)
- `{type: 'ping'}` — heartbeat; the server answers `{type: 'pong'}` (`public/js/heartbeat.js` reconnects when unanswered)

Server → Client:
- `{type: 'data', data: base64}` — terminal output
- `{type: 'status', data: 'connected'|'disconnected', keybinds: {...}}` — connection state + tmux keybinds (the keybinds are currently unused by the UI)
- `{type: 'history', rows, data}`, `{type: 'pong'}`, `{type: 'error', data}`

## Key Design Decisions

- **No build step** — frontend loads everything from CDN. Easy to deploy, no toolchain needed on each machine.
- **ESM throughout** — `"type": "module"` in package.json. Use `import`/`export`, not `require`.
- **node-pty instead of SSH** — the server spawns a local pty directly. No SSH, no SSH keys, no Remote Login requirement.
- **Per-machine .env** — each Mac has its own PORT. `.env` is never committed.
- **tmux for session persistence** — the pty runs `tmux -u new-session -s <name> -e TERMTUNNEL=1` through the user's interactive shell (`buildLaunch()`). When the WebSocket drops, tmux keeps the session alive. Reconnecting re-attaches. If a session already exists, the server creates a grouped session (`tt_ph_<name>`) so the phone gets its own terminal size without resizing the original. Killing a session from the app removes both. Always target tmux sessions as `=name` (exact), never a bare name (prefix match).
- **Custom shell prompt** — `~/.zshrc` contains a conditional block that sets `PROMPT='%F{green}%1~%f %# '` when `$TERMTUNNEL` is set. Shows only the current folder name inside TermTunnel sessions. Set up by `setup.sh`.
- **Tailscale for remote access** — no port forwarding, no public exposure. Each Mac gets a permanent `100.x.x.x` IP. `/api/peers` can find other instances but nothing in the UI uses it.
- **Custom keyboard** — 3-page layout (QWERTY, 123, symbols). Toolbar has Esc, Tab, Shift, Ctrl, arrow keys, and (native mode only) a hide-keyboard button. Ctrl and the toolbar Shift are both sticky (one-shot) modifiers; the toolbar Shift is separate from the grid's own Shift (which only capitalizes grid letters) — it modifies Tab into back-tab (`\x1b[Z`) and the arrow keys into their xterm extended-key form (`\x1b[1;<mod><letter>`, `resolveToolbarPayload()` in `keyboard.js`), since a real device keyboard's Shift already handles capitalization but has no way to reach those. Status pill hides when the keyboard is open. Main key dispatch fires on `pointerdown` (finger-down, zero latency) via direct event-target hit testing with a cached nearest-edge fallback for gap taps (`key-hit.js`); the toolbar's long-press popups (`tb-esc`) still use `touchstart`/`touchmove`/`touchend` for their gesture tracking.
- **Native keyboard mode** — a "Native Keyboard" toggle in settings (`nativeKeyboard`, off by default) swaps the drawn on-screen grid for the device's own keyboard, to match its instant OS-level key-press feedback (the drawn grid's JS-rendered `.pressed` state, while already fast, can't beat that). It works by toggling `inputmode` on xterm's hidden helper textarea (`public/js/terminal.js`'s `setNativeInputMode`) — normally set to `none` so tapping the terminal doesn't pop the OS keyboard, since the custom grid drives input instead. When enabled, `term.onData` (already wired to the textarea) starts carrying real keystrokes, so no new input path is needed; the sticky-Ctrl modifier in `keyboard.js` is checked there too via `isCtrlActive()`/`consumeCtrl()` so Ctrl+letter combos still work from a real keyboard. The toolbar stays (a real keyboard has no Esc/Ctrl/arrows) but tracks the OS keyboard's actual height via `visualViewport` instead of `kbState.keyboardOpen`, since the app doesn't control when it opens/closes. Tapping the terminal mirrors the custom grid's open/close toggle: xterm's own focus-on-tap opens it, and tapping again while it's already focused (`isNativeInputFocused()`) explicitly calls `blurNativeInput()` to close it — that touchend listener isn't passive, since closing needs `preventDefault()` to stop the touch's compatibility click from immediately refocusing it. The toolbar calls `preventDefault()` on `mousedown` for every button, long-press ones included, so tapping it doesn't blur the textarea and dismiss the keyboard (not yet confirmed on a phone). Autocorrect/autocapitalize/spellcheck are disabled on the textarea in both modes since they misbehave against a live shell.
- **No service worker** — the app requires a live WebSocket so offline caching is useless. `sw.js` is a cleanup stub for existing installs only. iOS home screen install works without a SW via the manifest alone.
- **launchd for process management** — `setup.sh` creates a launchd plist (`com.termtunnel.server`) with `KeepAlive` and `RunAtLoad`.
- **Manual update** — run `bash update.sh` to check for and apply updates. `/api/version` and `/api/check-update` endpoints support the in-app update check in settings.
- **Background reconnect** — a `visibilitychange` listener silently reconnects when the user returns to the app, without showing the connect overlay.

## Adding a New Machine

Run `bash setup.sh` from the repo root after cloning. The script handles everything including the launchd service.

## Dependencies

- `express` — static file serving + HTTP server
- `ws` — WebSocket server
- `node-pty` — spawns local pty processes
- `dotenv` — loads .env
- `tmux` — system dependency (not npm), installed via Homebrew by `setup.sh`

## Common Commands

```bash
bash setup.sh                                                 # set up a new machine (run once)
bash status.sh                                                # show server status, URLs, sleep settings, tmux sessions
bash update.sh                                                # check for updates and restart
node server.js                                                # run directly (for development)
tail -f ~/.termtunnel/server.log                              # view server logs
launchctl kickstart -k gui/$(id -u)/com.termtunnel.server     # restart server
launchctl list com.termtunnel.server                          # check launchd service status
pmset -g | grep -E '^ *(sleep|disksleep)'                    # check sleep settings
sudo pmset -a sleep 0 disksleep 0                             # disable sleep (recommended for always-on)
tmux attach -t termtunnel                                     # attach to terminal session locally
tmux kill-session -t termtunnel                               # kill session (next connect starts fresh)
```

## Things to Know

- The frontend stores the last session name in `localStorage` and preselects it on the connect screen.
- Auto-reconnect uses exponential backoff (1s → 15s cap, max 5 attempts), controlled by a settings toggle.
- When the app returns to foreground (`visibilitychange`), if the WebSocket is dead and the user was previously connected, it immediately reconnects without showing the overlay.
- The **floating status pill** (top-right) shows connection state and opens the settings panel. It hides when the keyboard is open.
- `visualViewport` resize listener handles layout when the keyboard opens/closes.
- xterm's `FitAddon` is called on both `ResizeObserver` and `visualViewport` resize events.
- The tmux session is named `termtunnel` by default. It persists until explicitly killed or the Mac reboots.
- The shell prompt inside TermTunnel is controlled by the `TERMTUNNEL` env var set by tmux. The prompt block lives in `~/.zshrc`. `%1~` = folder name only, `%~` = full path from home.
- The connect screen lists available tmux sessions on the current host. `/api/peers` is implemented server-side for future multi-machine Tailscale support but not yet wired up on the frontend.
- Settings are persisted in `localStorage`. The settings panel re-reads from `localStorage` every time it opens to ensure the UI reflects the saved state.

## Development Workflow

- **Single repo:** `github.com/abarros6/TermTunnel`
- **Test safely:** the live service serves files from its checkout, so work in a separate worktree; test servers bind `127.0.0.1` on a spare port with a private `TMUX_TMPDIR`
- **Branch from `master`:** `git checkout -b feature/my-thing`
- **Push & PR:** `git push -u origin feature/my-thing`, then open a PR
- **Squash merge to `master`:** keeping history clean
- **No direct pushes to `master`** — a convention; GitHub does not enforce it
- Keep this CLAUDE.md accurate when making changes
