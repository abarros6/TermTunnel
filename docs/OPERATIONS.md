# Running TermTunnel

Setup is in the [README](../README.md#quick-start); access control is in [SECURITY.md](../SECURITY.md).

## The service

`setup.sh` installs a launchd service (macOS) or a systemd user service (Linux) that starts at login and restarts after a crash. It also puts a `termtunnel` command on your PATH (by hand: `bash bin/termtunnel link`).

```bash
termtunnel url        # connection URL and QR code
termtunnel status     # is it running?
termtunnel logs       # follow ~/.termtunnel/server.log
termtunnel restart    # also: start, stop
termtunnel run        # run in the foreground
```

On macOS, `bash status.sh` also shows URLs, sleep settings and tmux sessions, and `bash stop.sh` stops the service.

The underlying commands, if you prefer them:

```bash
# macOS
launchctl kickstart -k gui/$(id -u)/com.termtunnel.server
launchctl load ~/Library/LaunchAgents/com.termtunnel.server.plist
# Linux
systemctl --user restart termtunnel
```

### Keep the Mac awake
A sleeping Mac cannot be reached. To stop system sleep (the display can still sleep):

```bash
sudo pmset -a sleep 0 disksleep 0
```

## Updating

```bash
cd ~/termtunnel && bash update.sh
```

It lists the new commits, asks, pulls, installs dependencies if they changed, and restarts. The ⚙ panel's **Check** button says whether you are behind without changing anything.

The service serves files straight from the checkout, so editing files there changes what your phone loads. Develop in a separate clone or worktree.

## Sessions

```bash
tmux ls
tmux attach -t termtunnel         # open the same session on the Mac
tmux kill-session -t termtunnel   # next connect starts fresh
```

`termtunnel` is the default session name. Sessions survive disconnects but not a reboot. Names starting `tt_ph_` are the phone's grouped copies and are hidden in the app. The × on a session in the app ends it immediately, without asking.

To hide tmux's status bar: `echo 'set -g status off' >> ~/.tmux.conf`.

## Shell prompt

`setup.sh` adds a block to `~/.zshrc` (or `~/.bashrc`) that shortens the prompt when `TERMTUNNEL` is set, so your normal terminal is unaffected:

```zsh
if [[ -n "$TERMTUNNEL" ]]; then
  PROMPT='%F{green}%1~%f %# '
fi
```

Existing sessions pick up changes only after being killed.

## Several Macs

Run `setup.sh` on each and add each one to the Home Screen from its own address, with a name you will recognise.

## Colour per machine

Set `THEME_COLOR=#102030` in `.env` and re-run `setup.sh` for a distinct icon. This edits `public/manifest.json` and `public/icon.png`, which are tracked by git, so a later update that touches them will need those local changes set aside.

## Linux

`setup.sh` handles apt, dnf and pacman and installs a systemd user service. Node 18 or later is required; distribution packages are often older, so [nvm](https://github.com/nvm-sh/nvm) may be needed. Open the port if you run a firewall (`sudo ufw allow 3000/tcp`).

## Windows (WSL 2, untested)

Native Windows is not supported. Inside WSL 2, follow the Linux steps, and connect from the phone to the Windows machine's Tailscale address. Expect to arrange start-at-boot and port forwarding yourself.

## Uninstalling

```bash
# macOS
launchctl unload ~/Library/LaunchAgents/com.termtunnel.server.plist
rm ~/Library/LaunchAgents/com.termtunnel.server.plist
# Linux
systemctl --user disable --now termtunnel && rm ~/.config/systemd/user/termtunnel.service
# both
rm "$(command -v termtunnel)"
rm -rf ~/.termtunnel
```

Then delete the cloned folder, remove the "TermTunnel — compact prompt" block from your shell's rc file and delete the Home Screen icon. Homebrew, Node.js, tmux and qrencode are left installed.

## Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| Phone cannot reach `100.x.x.x:3000` | Tailscale off on one side | Connect both |
| Connection refused | Server not running | `termtunnel status`, then `termtunnel start` |
| Times out | Firewall blocking Node | Allow Node in System Settings → Network → Firewall |
| "Forbidden" or "Unauthorized" | Origin or login check | See [SECURITY.md](../SECURITY.md); check the log |
| Server exits at start | Bad config or missing dependency | `termtunnel logs` |
| `posix_spawnp failed` | `node-pty` helper not executable | `npm install` again |
| Prompt still shows `user@host` | Session older than the prompt change | Kill the session and reconnect |
| Blurred top edge after an update | iOS keeps the status bar style from install time | Delete the Home Screen icon and add it again |
| Wrong size or garbled screen | Size mismatch | Rotate the phone or change the font size |
