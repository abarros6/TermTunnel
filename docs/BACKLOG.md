# Improvement backlog

Status: `open`, `done`, `needs-me`. Evidence marked *(read)* comes from reading the code and is not yet reproduced.

## Speed baseline
`npm run bench` (loopback, so network time is excluded; M-series Mac mini, Node 26, tmux 3.6a; 3 runs).

| Metric | Baseline |
|---|---|
| Keystroke echo p50 / p95 | 18.2-18.8 / 18.7-19.2 ms |
| Connect, new session | 72-248 ms (248 on the first, cold run) |
| Connect, existing session | 53-60 ms |
| `seq 1 300000` | 194-196 ms |
| Page load (browser, loopback, warm CDN unknown) | DOMContentLoaded 332 ms, load 410 ms |

Largest page asset: xterm.js from the CDN, 56 KB transferred, 223 ms. Local files take under 30 ms each.

Connect times vary by 20+ ms between runs: compare medians of at least 12.

## Items
| # | P | Item | Evidence | Status |
|---|---|---|---|---|
| 1 | 0 | Fresh install crashes on first connect (`posix_spawnp failed`) | Reproduced: `spawn-helper` installed without +x | done |
| 2 | 1 | Send the first output chunk immediately, batch only bursts | Echo p50 17.3 -> 0.3-0.9 ms (p95 17.4 -> 0.4-1.4); `seq` 177-218 ms vs 178-237 ms before, 11-14 messages both | done |
| 3 | 1 | Stop typing `exec tmux` into the shell | Now `shell -i -c`. CORRECTED: no speed gain. Medians over 2x12 runs: new session 60 -> 65 ms, existing 57 -> 66-71 ms (an earlier 24-43 ms reading was noise). Also fixed non-ASCII showing as `_` under a launchd-like env. PATH identical | done |
| 4 | 1 | Async `tmux`, `git`, `tailscale` calls so they do not stall terminals | Worst stall: update check 370 -> 1.9 ms, version 32 -> 1.8 ms. `tailscale` path not exercised | done |
| 5 | 1 | WebGL renderer (needs download) | *(read)* | needs-me |
| 23 | 1 | Compress output on the wire | permessage-deflate over 512 B: `ls -la /usr/bin` 83 -> 10 KB, README x5 131 -> 57, redraws 133 -> 76. Echo unchanged. Binary frames no longer worth it | done |
| 6 | 1 | Bundle xterm and fonts locally | CDN asset is the slowest load | needs-me |
| 7 | 2 | Swipe-to-scroll with momentum, replacing the scroll pill | At most one message per frame (was one per line). Checked in desktop Chrome with synthetic touches: history, flick, ↓, typing, `less` | done |
| 8 | 3 | Layout: rotation, small and large phones | Iframe tests at 320x568 to 932 tall and landscape: nothing clipped on open. Rotating with the keyboard open kept a stale height (top key row hidden, or 40 px wasted); fixed. Safe areas need a device | done |
| 9 | 3 | Long-press `Esc` uses touch events, may dismiss native keyboard | *(read)* noted in CLAUDE.md | needs-me |
| 10 | 4 | Heartbeat to detect dead sockets | Reproduced with a freezing proxy: still "connected" 30 s after death. Now reconnects within 15 s; server drops silent clients within 60 s (that part untested) | done |
| 11 | 4 | Flow control for output floods | Ctrl-C during `yes` on a throttled link: 200 KB/s 20.9 s -> 0.34 s; 50 KB/s >60 s -> 0.74 s; 2 MB/s unchanged 0.16 s. Throttle is a simple proxy, not a real mobile link | done |
| 12 | 4 | Clean up `tt_ph_*` sessions; "kill session" likely leaves windows alive | Reproduced: after DELETE, `tt_ph_<name>` and its window remain. Delete now removes both | done |
| 13 | 4 | `can't find window: tt_ph_*` printed on disconnect | No longer appears since tmux calls became async (stderr captured) | done |
| 14 | 4 | `-t name` matches by prefix; use `=name` | Reproduced: killing `tt-loop-pro` killed `tt-loop-project`. All targets now exact | done |
| 15 | 5 | One-command install, QR connect, `termtunnel` CLI, secure defaults, short README | README is 460 lines; default binds all interfaces with no login | needs-me |
| 16 | 6 | TypeScript, split keyboard.js, remove import cycles | *(read)* | open |
| 18 | 2 | ↓ button can appear after swiping down inside a full-screen app | *(read)* client only estimates position | open |
| 19 | 4 | The × on a session kills it with one tap, no confirmation | Seen in browser | needs-me |
| 20 | 1 | One new-session connect took 4.9 s | Seen once in ~50 runs, cause unknown; 24 repeats were ~66 ms | open |
| 21 | 3 | Landscape leaves only 105-147 px of terminal with the keyboard open; consider a compact keyboard | Compact landscape keys (48/38 -> 30 px): terminal 147 -> 210 px at 844x390, 126 -> 189 at 667x375 | done |
| 22 | 5 | `termtunnel` command: not installed by setup, and `url` printed `http://<ip>:` without a `PORT` line | Reproduced; fixed, with `link` subcommand and QR in `url`. `setup.sh` step not run | done |
| 17 | 4 | Update check says "0 commits behind" instead of up to date when local is ahead | Seen: `upToDate:false, behind:0`; `update.sh` had the same. Fixed both | done |

## Keyboard feel
Top goal: as smooth as Apple's keyboard on an iPhone 15 Pro Max. First readings (median/worst): network 26/190, echo 27/181, tap 28/94 ms.

| Stage, finger down to highlight seen | Settings line | Known |
|---|---|---|
| Screen senses the finger, iOS stamps the event | none | guess; a web page cannot see it |
| iOS to WebKit to page main thread, to `pointerdown` | `tap` | 28 ms on the phone; cause unknown |
| Same, to `touchstart` | `touch` | not yet read |
| Handler: hit test, class change, send | `work` | not yet read on the phone |
| Style and paint, to just after the frame | `paint` | not yet read |
| Compositor and display scan-out | none | guess: 1-2 frames (8-17 ms each) |

Candidates for `tap`, none confirmed:
- iOS delivery itself: `tap` and `touch` both high with low `work`.
- iOS delaying `pointerdown` specifically: `tap` well above `touch`.
- Wrong measurement: a third-party report says WebKit can stamp an event with another finger's time ([element-arena #702](https://github.com/litojace/element-arena/pull/702); unverified). `2-thumb` well above `tap` would support it.
- Main thread busy (terminal drawing): `tap` low when typing at an idle prompt, high while output scrolls. Safari has no Long Tasks API.
- `touch-action`: keys use `manipulation`; the gaps between keys do not (unmeasured).
- Not latency but perception: the pressed colour is faint (`#1c2635` to `#2a3a52`) and under the finger.

Feel items:
- Key pop-up preview and a brighter pressed colour: done (desktop checked; phone untested).
- Rollover: lifting an earlier finger no longer cancels a held ⌫; no pinch/pan/double-tap gestures on the keyboard, gaps included. Gesture cancellation is a guess about iOS; phone test needed.
- Gap taps now go to the key with the closest edge (was closest centre: 14% of gap points at 393 px wide picked a farther key, e.g. 6 px from space typed `x`).
- Held toolbar arrows repeat (they sent once before).
- Double-tap shift locks capitals; space on a number or symbol page returns to letters, as on iOS.
- Not copied from iOS: auto-capitals, double-space period (both wrong for a shell). Slide from 123 to a key: open.
- Native Keyboard mode: toolbar Ctrl, ⇧ and Esc took focus from the terminal, closing the keyboard (reproduced on desktop; fixed, phone untested). Toolbar position and open/close animation: need a phone.

## Scroll feel
Reported: a little laggy. Server measured on loopback (60 messages, 12 runs): screen stops about 20 ms after the last message, no backlog even at one message per 8 ms. Not measured: network, phone redraw, a busy Mac.
- Momentum now decays at iOS's rate (was about 60% shorter). Feel untested on a phone.
- New `scroll` line in the Latency readout: message sent to screen drawn.
- Shell history is now scrolled on the phone (snapshot of 2000 lines over the terminal): by the pixel, no round trips after the first. Desktop checked only. Limits: output arriving meanwhile shows after returning; wide characters may not line up exactly; the first swipe waits one round trip.
- Open (full-screen apps only): content moves in whole lines (about 17 px), not pixels; the DOM renderer redraws every row (item 5, WebGL, needs a download).

## Claude Code
Uses `"tui": "fullscreen"` here: alternate screen with SGR mouse, so swipes become wheel events (the local history view does not apply). Measured with 2.1.336 on loopback:
- One wheel tick moves one line.
- Wheel events now go straight into the pty. During a 30-step swipe the screen kept moving about 105 ms after the last step instead of 250-350 ms, longest stall 54 ms instead of 100-115 (2 x 12 runs each; one earlier run of the old path measured only 97 ms).
- First movement is about 60 ms either way: Claude Code's own redraw (shell: about 25 ms).
- Redraws over 1 KB were sent to the phone in two halves 16 ms apart, because the pty delivers about 1 KB per read. A large first read now waits 2 ms for the rest: 42 of 45 scroll redraws arrived whole (0 of 45 before). Small output such as a keystroke echo is not delayed.
- Toolbar ⇧ then Return adds a new line without sending (checked against Claude Code: Esc Return).
- Open: Esc twice, Shift+Tab and the new-line key unchecked on a phone; copying text.

## Explore later
Not planned: the app stays lightweight unless one of these gains is wanted.

**HTTPS through `tailscale serve`**
- Would allow: notifications (for example when Claude Code finishes or asks a question; iOS 16.4+, Home Screen app), one-tap copy and paste through the browser clipboard, and Android install prompts. Not offline use.
- Costs: HTTPS certificates must be enabled in the Tailscale admin console, which puts the machine and tailnet names in public certificate logs. Another moving part to set up on each Mac. The new address means adding the Home Screen icon again, and saved settings start fresh.
- Code needed: `lib/access.js` rejects proxied requests today and would have to trust Tailscale's identity header from loopback only (a security change, review carefully); `connection.js` assumes port 3000 when the URL has none; notifications also need a new package (`web-push`) and a service worker.

## Needs me
- Copy and paste: touch and hold the terminal for about half a second; a Copy / Paste menu appears. Copy shows the history as text: select some and copy, and try Copy all. Paste: touch and hold in the box, choose Paste, then Send. Check both in the shell and in Claude Code.
- Top blur: delete the Home Screen icon, add it again, and check the first terminal line is sharp.
- Swipe between sessions: swipe left and right on the terminal. Check it feels smooth, how long the new session takes to appear over Tailscale, and that slanted scrolls never switch.
- Claude Code: scroll a long reply and watch for half-drawn frames; type a line, tap ⇧ then Return, type another, and check nothing was sent.
- Scroll: where does it lag (shell history, or inside vim, Claude Code and the like)? Late to start, choppy, or keeps moving after you stop? Send the `scroll` and `network` lines after a few swipes.
Keyboard feel (PR #13), on the iPhone after merging and restarting:
1. Close and reopen the app. Type about 50 letters with one thumb at an idle prompt, close the keyboard, open Settings, send all seven Latency lines.
2. Reopen the app (clears the samples). Type fast with two thumbs, send the lines again.
3. Reopen. Run `while true; do date; sleep 0.05; done`, type 50 letters, send the lines.
4. Is the pop-up well placed and not hidden by your thumb? Does it still feel late?
5. Two-thumb fast typing: any missed, doubled or wrong letters? Hold ⌫ and arrows; double-tap ⇧; 123 then space.
6. Native Keyboard on: do Esc, Ctrl, ⇧ keep the keyboard open? Does the toolbar jump or lag on open and close? Does typing feel as good as Apple's?
Decision pending those answers: whether Native Keyboard should become the default.

- Loop stopped after 13 iterations. Open items 16, 18 and 20 are best taken up after the phone testing below.
- Item 9: confirm Esc, Ctrl and ⇧ keep the native keyboard open.
- Item 15, what is left: secure-by-default binding and a shorter README.
- Compression: no history is kept between messages, but sizes of compressed traffic can still hint at content within one message. Acceptable behind Tailscale in my judgment; say if not.
- Phone, landscape: are 30 px keys comfortable to hit?
- Run `bash setup.sh` on a clean machine or user account: first-run install, including the new command step, is untested.
- Phone: open the keyboard, rotate both ways; check keys, toolbar and the notch/home-indicator areas.
- Phone on cellular: run `yes`, press Ctrl then C; it should stop within about a second. Reopen the app after restarting the server so it loads the new page.
- Phone: background the app, switch between Wi-Fi and cellular, come back; it should recover within a few seconds without false reconnects on a slow link.
- Should × ask for confirmation before killing a session (item 19)?
- You may have leftover `tt_ph_*` sessions from earlier kills; check `tmux ls` (the loop will not touch them).
- Phone: swipe scrolling. Speed, momentum feel, direction, tap-to-open-keyboard still working, and scrolling in vim/less/htop. The SCR button and scroll pill are gone.
- OK to download these npm packages (registry.npmjs.org, unpacked sizes)? `@xterm/xterm@5.5.0` 2.4 MB and `@xterm/addon-fit@0.10.0` 14 KB (same versions now loaded from the CDN), `@fontsource/jetbrains-mono` 1.8 MB, and for item 5 `@xterm/addon-webgl@0.18.0` 576 KB.
- Keep the `shell -i -c` tmux launch? It costs about 5-14 ms per connect; the gains are no typed command on screen and the UTF-8 fix.
- Phone check of everything: Chrome on this Mac would not go narrower than 606 px.
- Phone: type quickly and run a full-screen app (vim, htop); watch for flicker, since redraws can now arrive in two pieces.
- After merging and restarting the service: check that accented letters and symbols display, and that your usual commands are found in a new session.
- License: the public repo has none.
- Secure-by-default binding changes behaviour for existing installs; confirm before item 15 does it.
