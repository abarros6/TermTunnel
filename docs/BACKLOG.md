# Status and backlog

## Where things stand (December 2026)

Development is paused. The app is in daily personal use.

**Confirmed on the iPhone:** swiping between sessions works well; the blurred top edge is fixed.

**Built, but checked only on a desktop or not reported back:** copy and paste, key pop-ups and rollover, local history scrolling and momentum, the Claude Code redraw and new-line fixes, Native Keyboard toolbar focus, landscape layout, reconnect after a network change.

### Picking it up again
1. `npm install && npm test`, then read [ARCHITECTURE.md](ARCHITECTURE.md).
2. Do the phone checks below. They decide what is worth working on.
3. Work in a branch (or worktree): the live service serves files straight from its checkout.
4. For test servers, bind `127.0.0.1` on a spare port and set a private `TMUX_TMPDIR`, as `scripts/bench.mjs` does, so real sessions stay untouched.

## Phone checks outstanding
- **Copy and paste:** touch and hold for half a second. Copy: select some text, and try Copy all. Paste: paste into the box, then Send. In the shell and in Claude Code.
- **Latency:** reopen the app, type about 50 letters, send every line of Settings → Latency. Repeat typing with two thumbs, and again while `while true; do date; sleep 0.05; done` runs.
- **Keyboard:** is the pop-up well placed? Any missed or doubled letters when typing fast? Hold ⌫ and arrows, double-tap ⇧.
- **Native Keyboard:** do Esc, Ctrl and ⇧ keep it open? Does the toolbar jump when it opens or closes?
- **Scrolling:** shell history, vim, less, Claude Code. Late to start, choppy, or still moving after you stop?
- **Claude Code:** half-drawn frames? ⇧ then Return adds a line without sending? Esc twice and Shift+Tab?
- **Layout:** rotate with the keyboard open; are the 30 px landscape keys comfortable?
- **Network:** on cellular, run `yes` and press Ctrl-C; switch between Wi-Fi and cellular and return.

## Open decisions
- **License:** the public repository has none, so others may read the code but have no permission to reuse it.
- **Native Keyboard as the default?** Waits on the latency and keyboard checks.
- **Secure by default:** bind to loopback and Tailscale unless told otherwise. It would change behaviour for existing installs.
- **Confirm before × ends a session?**
- **Bundle xterm.js and the font** instead of loading them from CDNs, and try the WebGL renderer. Needs new npm packages: `@xterm/xterm@5.5.0`, `@xterm/addon-fit@0.10.0`, `@fontsource/jetbrains-mono`, `@xterm/addon-webgl@0.18.0`.

## Possible features
Keep the app lightweight: add one only when it is missed.

| Feature | Note |
|---|---|
| Shortcut bar for Ctrl-C, Ctrl-D, `\|`, `~`, `/` | Small |
| Session dots, tap to jump, new-session button | Small |
| Pinch to change font size | Small |
| Keep the neighbouring session connected for instant switching | More connections and state |
| Search in scrollback | Medium |
| Send a photo or file to the Mac | Needs a new, carefully secured endpoint |

## Explore later: HTTPS through `tailscale serve`
Not planned.
- Would allow: notifications (for example when Claude Code finishes or asks a question; iOS 16.4+, Home Screen app), one-tap copy and paste through the browser clipboard, and Android install prompts. Not offline use.
- Costs: HTTPS certificates must be enabled in the Tailscale admin console, which puts the machine and tailnet names in public certificate logs. Another moving part on each Mac. The new address means adding the Home Screen icon again, and saved settings start fresh.
- Code needed: `lib/access.js` rejects proxied requests today and would have to trust Tailscale's identity header from loopback only (a security change; review carefully); `connection.js` assumes port 3000 when the URL has none; notifications also need a new package (`web-push`) and a service worker.

## Known issues and cleanup
- The ↓ button can appear after swiping down inside a full-screen program, because the position is only estimated.
- One new-session connect once took 4.9 s (once in about 50 runs; cause unknown).
- Full-screen programs scroll by whole lines, not pixels.
- The history snapshot does not update while open, and wide characters may not line up exactly.
- Peer discovery (`/api/peers`) has no user interface, and finds nothing under launchd.
- Unused code: tmux keybinds are detected and sent to the client, but no control uses them (`data-tmux-cmd`); `getKeybinds`, `wasEverConnected` and `focusNativeInput` have no callers.
- The first line the terminal prints still says "WebSocket SSH Bridge"; SSH was removed early on.
- `update.sh` does not run `npm install`.
- A first run of `setup.sh` on a clean machine has not been tested since the `termtunnel` command step was added.
- Code health: `keyboard.js` is large, some modules import each other, and there is no type checking.

## Measurements

### Baseline
`npm run bench` on an M-series Mac mini (Node 26, tmux 3.6a), loopback, before the speed work below.

| Metric | Value |
|---|---|
| Keystroke echo p50 / p95 | 18.2–18.8 / 18.7–19.2 ms |
| Connect, new session | 72–248 ms (248 cold) |
| Connect, existing session | 53–60 ms |
| `seq 1 300000` | 194–196 ms |
| Page load (browser) | DOMContentLoaded 332 ms, load 410 ms |

The slowest page asset was xterm.js from the CDN (56 KB, 223 ms). Connect times vary by more than 20 ms between runs, so compare medians of at least 12.

### Changes measured
| Change | Result |
|---|---|
| First output sent immediately | Echo p50 17.3 → 0.3–0.9 ms; bulk throughput unchanged |
| Async `tmux`, `git`, `tailscale` calls | Worst stall during an update check 370 → 1.9 ms |
| Compression over 512 bytes | `ls -la /usr/bin` 83 → 10 KB on the wire |
| Flow control, Ctrl-C during `yes` | 200 KB/s link: 20.9 → 0.34 s; 50 KB/s: over 60 → 0.74 s (simulated link) |
| Heartbeat | Dead link noticed within 15 s (was still "connected" after 30 s) |
| Start tmux with `shell -i -c` | No speed gain (about 5–14 ms slower per connect); no typed command on screen, and non-ASCII text fixed under launchd |
| Wheel events written straight to the pty | After a 30-step swipe the screen settles in about 105 ms (was 250–350 ms) |
| 2 ms wait for large redraws | 42 of 45 scroll redraws arrive whole (was 0 of 45) |
| Compact landscape keys | Terminal height 147 → 210 px at 844×390 |

### Keyboard feel
Goal: as responsive as Apple's keyboard. First readings on an iPhone 15 Pro Max (median / worst): network 26 / 190 ms, echo 27 / 181 ms, tap 28 / 94 ms.

`tap` is the time from the touch event's timestamp to the page's handler, and its cause is unconfirmed. Candidates:
- iOS delivery itself: `tap` and `touch` both high while `work` is low.
- iOS delaying `pointerdown` specifically: `tap` well above `touch`.
- A measurement artefact: a third-party report says WebKit can stamp an event with another finger's time (unverified); `2-thumb` well above `tap` would support it.
- A busy main thread while output scrolls: `tap` low at an idle prompt only.
- Perception rather than latency: the highlight is under the finger. Pop-ups and a brighter pressed colour were added for this.

Deliberately not copied from iOS: auto-capitals and double-space period, both wrong for a shell.
