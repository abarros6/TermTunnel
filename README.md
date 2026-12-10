# TermTunnel

[![test](https://github.com/abarros6/TermTunnel/actions/workflows/test.yml/badge.svg)](https://github.com/abarros6/TermTunnel/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

Your Mac's terminal on your phone. A Home Screen web app with its own terminal keyboard, sessions that survive app switching and network changes, and no cloud service in between: your phone talks to your Mac over your private [Tailscale](https://tailscale.com) network.

<p align="center">
  <img src="docs/images/keyboard.png" width="260" alt="A terminal with TermTunnel's keyboard and toolbar open">
  <img src="docs/images/terminal.png" width="260" alt="Full-screen terminal output">
  <img src="docs/images/copy-paste.png" width="260" alt="The copy and paste menu after a long press">
</p>

```
iPhone (web app + xterm.js) ⇄ WebSocket over Tailscale ⇄ Node.js ⇄ node-pty ⇄ tmux ⇄ your shell
```

No build step, no framework, four runtime dependencies (`express`, `ws`, `node-pty`, `dotenv`).

## Features

- **Persistent sessions** — the shell runs in tmux on the Mac. Lock the phone, switch apps or move from Wi-Fi to cellular, then carry on where you were.
- **A keyboard made for the shell** — three pages, sticky Ctrl and Shift, Esc, Tab and repeating arrows, key pop-ups. Or switch to the phone's own keyboard and keep the toolbar.
- **Touch scrolling** — shell history scrolls natively on the phone, by the pixel. Full-screen programs such as vim, less and Claude Code receive scroll events.
- **Swipe between sessions** — swipe sideways on the terminal.
- **Copy and paste** — touch and hold the terminal.
- **Reconnects by itself** — a heartbeat spots dead sockets that never report closing.
- **Access control** — setup offers to listen on Tailscale only and admit just your own Tailscale account.

## Engineering notes

Problems that turned out to be more interesting than they looked. Timings were measured on the development Mac over loopback unless stated, so they leave out the network and the phone's own drawing.

| Problem | What was done | Result |
|---|---|---|
| A fixed batching delay slowed every keystroke echo | Send the first output at once; batch only bursts | Median echo 17 ms → under 1 ms |
| Full-screen apps showed half-drawn frames, because the pty delivers about 1 KB per read | A large first read waits 2 ms for the rest of its redraw | Redraws arriving whole: 0 of 45 → 42 of 45 |
| On a slow link, Ctrl-C took seconds to stop a flood of output | The client acknowledges what it has drawn; the server pauses the pty | 20.9 s → 0.34 s (throttled to 200 KB/s) |
| Sockets die silently when a phone changes network | Application-level ping and pong with reconnect | Dead link replaced within 15 s |
| A web page you visit could try to open a socket to your shell | `Origin` and `Host` checks, including DNS rebinding | Cross-site requests refused |
| A session name from the URL reached a shell command | No shell for tmux calls, and a strict name charset | Command injection closed |

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

**You need:** a Mac (macOS 12 or later), an iPhone and a free [Tailscale](https://tailscale.com) account. Linux is handled by the same script but has had much less real use.

**1. Install Tailscale** on both the Mac and the iPhone, and sign them into the same account.

**2. Run setup on the Mac:**

```bash
git clone https://github.com/abarros6/TermTunnel.git ~/termtunnel
cd ~/termtunnel
bash setup.sh
```

When it asks `Only allow devices signed in to Tailscale as …?`, press Return. The server then listens only on Tailscale and the Mac itself, and refuses other accounts.

**3. On the iPhone**, scan the QR code that setup prints, pick or name a session and tap **CONNECT**. Then **Share → Add to Home Screen** for a full-screen app.

<details>
<summary>What setup changes on your machine</summary>

- Installs what is missing: Xcode command line tools, Homebrew, Node.js 18+, tmux and qrencode (on Linux, packages from your package manager).
- Runs `npm install` and adds a `termtunnel` command to your PATH.
- Creates `.env`, including the access settings if you accept them.
- Allows Node.js through the macOS firewall (this is why it asks for your password).
- Adds a few lines to `~/.zshrc` or `~/.bashrc` for a shorter prompt inside TermTunnel.
- Installs a background service (launchd or systemd) that starts at login and restarts after a crash.

If it stops to install the Xcode tools, run it again once they finish.
</details>

**Update** with `bash update.sh`. **Remove** with the steps in [docs/OPERATIONS.md](docs/OPERATIONS.md#uninstalling).

> [!IMPORTANT]
> TermTunnel hands out a shell. If you skip the access question, or run `node server.js` yourself without those settings, it listens on every network interface with no login. See [SECURITY.md](SECURITY.md).

## Using it

| Do this | To |
|---|---|
| Tap the terminal | Open or close the keyboard |
| Swipe up or down | Scroll; tap ↓ or type to return to the prompt |
| Swipe left or right | Switch to the next or previous session (alphabetical, wraps) |
| Touch and hold the terminal | Copy or paste |
| Tap Ctrl, then a letter | Send a control character (Ctrl, then C) |
| Tap toolbar ⇧, then Tab or an arrow | Send Shift+Tab or Shift+arrow |
| Tap toolbar ⇧, then Return | Add a new line without sending (for example in Claude Code) |
| Double-tap keyboard ⇧ | Lock capitals |
| Hold Esc | Send SIGQUIT (`^\`) or Alt+. (last argument) |
| Tap ⚙ (top right, keyboard closed) | Settings |

**Copy and paste** use the phone's own selection and paste menus, because browsers do not offer the clipboard API to plain `http` pages. Copy shows the history as text to select from (just the visible screen inside full-screen programs). Paste opens a box: paste into it, then tap Send.

**Settings:** font size, keyboard font size, scrollback lines, cursor style, Native Keyboard, Auto-Reconnect, a live latency readout, and the server version with an update check. Settings are stored on the phone.

## Configuration

All optional, in `.env` at the repository root (gitignored). Restart the service after changing it.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `TERMTUNNEL_HOST` | all interfaces | Comma-separated addresses to bind |
| `TERMTUNNEL_ALLOWED_LOGINS` | no check | Tailscale logins allowed to connect |
| `TERMTUNNEL_ALLOWED_HOSTS` | none | Extra host names to accept (custom domains) |
| `TAILSCALE_BIN` | macOS app path | Tailscale CLI used for the login check |
| `THEME_COLOR` | `#0a0e14` | App colour and icon, applied by `setup.sh` |

Running the service, updating, several Macs, Linux, WSL and troubleshooting are covered in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Development

```bash
npm install
npm run dev      # server with restart on change, http://localhost:3000
npm test         # Node's built-in test runner
npm run bench    # connect, echo and throughput timings on a private tmux socket
```

Edit files in `public/` and reload the browser. Add `?perf=1` to the URL for input timings in the console. Changes go through a pull request into `master`, squash merged.

```
server.js        HTTP and WebSocket server
lib/             tmux, pty bridge, access and origin checks, scrolling, flow control
public/          the web app: index.html, style.css, js/ (native ES modules)
test/            unit and integration tests
scripts/         benchmark, icon generator, node-pty permission fix
bin/termtunnel   command line helper
docs/            architecture, operations, backlog, screenshots
```

## Status and limitations

In personal daily use; development is paused as of December 2026. What is finished, what has not been checked on a real phone and what might come next are listed in [docs/BACKLOG.md](docs/BACKLOG.md).

- Built for iPhone. Android should work but is untested.
- Needs a live connection; there is no offline mode.
- No notifications: they would require HTTPS.
- The drawn keyboard cannot give key feedback as immediately as the system keyboard. Native Keyboard mode is the alternative.

Platform constraints behind these are in [LIMITATIONS.md](LIMITATIONS.md).



Built by Anthony Barros ([@abarros6](https://github.com/abarros6)) and Curtis Floras ([@Curtisflo](https://github.com/Curtisflo)).

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE), © 2026 Anthony Barros.
