# Architecture

How TermTunnel works and why it is built this way. Module-level notes for contributors are in [CLAUDE.md](../CLAUDE.md).

## Data flow

```mermaid
flowchart LR
  subgraph Phone
    K[Keyboard and gestures] --> C[connection.js]
    C --> X[xterm.js]
  end
  subgraph Mac
    S[Node.js server] --> P[node-pty] --> T[tmux] --> Sh[shell]
  end
  C <-- "WebSocket (JSON), over Tailscale" --> S
```

- The server serves a static page and one WebSocket endpoint, plus a small REST API for sessions and versions.
- Each connection starts one tmux client in a pty. Closing the socket kills that client, not the session.
- Terminal bytes travel base64-encoded inside JSON. Messages over 512 bytes are compressed.

## Decisions

**tmux for persistence.** Phones suspend web apps and drop sockets within seconds of leaving them. Keeping the shell in tmux makes reconnecting cheap and safe, and the session can also be opened from the Mac. If the session already exists, the phone joins a grouped copy (`tt_ph_<name>`) so it gets its own terminal size, with the active pane zoomed.

**A local pty, not SSH.** The server already runs as the user on the machine being controlled. SSH would add keys and Remote Login for nothing. The consequence is that network-level access *is* the login, which is why [SECURITY.md](../SECURITY.md) matters.

**Tailscale for reach.** No port forwarding or public endpoint, encryption between devices, and an identity (`tailscale whois`) that the server can check.

**No build step.** Native ES modules and a CDN copy of xterm.js. Deploying to a machine is `git pull` and a restart. The cost: the first load depends on the CDN.

**No service worker.** Offline caching is useless for a live terminal and had caused stale code after updates. `public/sw.js` only removes the old one.

**Pure logic apart from the DOM.** Gesture decisions, key repeat, hit testing, Shift state, latency statistics, flow control and output batching are small modules with injected clocks, so Node can test them without a browser.

## Problems worth explaining

### Output: immediate when idle, batched in bursts
`lib/outputBatcher.js`. Waiting 16 ms to batch output added that delay to every keystroke echo. Now the first chunk after a quiet spell is sent at once and only a burst is collected into 16 ms windows. One refinement: the pty hands over about 1 KB per read, so a full-screen redraw arrives in pieces a fraction of a millisecond apart. A first chunk of 256 characters or more therefore waits 2 ms for the rest, while small echoes are not delayed.

### Flow control
`lib/flow.js`. WebSocket and TCP buffers will happily hold many seconds of terminal output on a slow link, so Ctrl-C appears to do nothing. The client acknowledges what it has drawn; past about 48 KB unacknowledged the server pauses the pty, and tmux skips ahead instead of replaying everything.

### Scrolling
Sending a message per line makes scrolling feel remote. In the shell the first swipe fetches 2,000 lines of history with colours (`tmux capture-pane`), and the phone scrolls that as ordinary page content with native momentum (`history-view.js`, `ansi.js`). The snapshot does not update while open.

Full-screen programs have no tmux history, so swipes become line counts. If the program asked for mouse input, the server writes wheel events straight into the pty; starting a tmux process per step fell behind during a swipe. Otherwise it sends arrow keys. Input typed while scrolled back waits until tmux has left copy mode, so no keystroke is swallowed.

### One finger, three meanings
A touch on the terminal may be a tap (keyboard), a vertical drag (scroll), a sideways drag (switch session) or a long press (copy and paste). The first movement past a small threshold fixes the axis until the finger lifts; sideways has to be clearly flatter than it is tall, so slanted scrolls never switch.

### Keyboard timing
Keys act on `pointerdown`, not on click. Taps in the gaps go to the key with the nearest edge (nearest centre picked the wrong key for about one gap point in seven). Settings shows median and worst timings measured on the phone itself, split by stage, so that tuning follows evidence.

### Browser attacks on a local shell
`lib/origin.js`. Any web page can open a WebSocket to any address the browser can reach, including a private one. `Origin` must match `Host`, and `Host` must be something an outside site cannot point at your machine (an IP address, a single-label name, `*.local`, `*.ts.net` or a name you list). This is always on. The optional identity check is described in [SECURITY.md](../SECURITY.md).

## Protocol

Connect to `/ws?session=<name>&flow=1&cols=<n>&rows=<n>`.

| Direction | Message | Meaning |
|---|---|---|
| to server | `{type:'data', data}` | Input, base64 |
| to server | `{type:'resize', cols, rows}` | Terminal size |
| to server | `{type:'ack', chars}` | Output drawn (flow control) |
| to server | `{type:'scroll', lines}` | Positive scrolls back |
| to server | `{type:'scroll-end'}` | Return to the live screen |
| to server | `{type:'history'}` | Ask for scrollback |
| to server | `{type:'ping'}` | Heartbeat |
| to client | `{type:'data', data}` | Output, base64 |
| to client | `{type:'status', data, keybinds}` | `connected` or `disconnected` |
| to client | `{type:'history', rows, data}` | `data` is `null` in full-screen programs |
| to client | `{type:'pong'}` | Heartbeat answer |
| to client | `{type:'error', data}` | Bad session name, or the pty could not start |

Malformed client messages are dropped (`lib/protocol.js`).
