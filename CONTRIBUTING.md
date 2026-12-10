# Contributing

Bug reports and small, focused pull requests are welcome. Development is currently paused, so replies may be slow.

TermTunnel aims to stay lightweight: no build step, few dependencies and no features that add moving parts without a clear need. Please open an issue before starting anything large.

## Working on it

```bash
npm install
npm run dev     # http://localhost:3000
npm test
```

- Put logic that does not need the DOM in its own module and test it with an injected clock; see `public/js/swipe-sessions.js`.
- Do not weaken the checks in `lib/origin.js`, `lib/access.js`, `lib/protocol.js` or the session name rule in `lib/tmux.js`.
- Test servers should not touch your real tmux sessions: set `TMUX_TMPDIR` to an empty short directory, as `scripts/bench.mjs` does.
- Desktop browsers do not behave like iOS Safari. Say in the pull request what was tried on a phone.
- Branch from `master`; pull requests are squash merged.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design.
