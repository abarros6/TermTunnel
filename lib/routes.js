// REST API routes: health, version/update checks, Tailscale peer discovery,
// and tmux session listing/killing.
import express from 'express';
import { execSync, execFileSync } from 'child_process';
import * as tmux from './tmux.js';

async function probeTermTunnel(ip, port) {
  try {
    const r = await fetch(`http://${ip}:${port}/health`, {
      signal: AbortSignal.timeout(600),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export function createApiRouter({ __dirname, port }) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  router.get('/api/version', (_req, res) => {
    try {
      const hash    = execSync('git rev-parse HEAD',              { cwd: __dirname }).toString().trim();
      const date    = execSync('git log -1 --format=%ci HEAD',    { cwd: __dirname }).toString().trim();
      const branch  = execSync('git rev-parse --abbrev-ref HEAD', { cwd: __dirname }).toString().trim();
      res.json({ hash, shortHash: hash.slice(0, 7), date, branch });
    } catch {
      res.json({ hash: 'unknown', shortHash: 'unknown', date: null, branch: 'unknown' });
    }
  });

  router.get('/api/check-update', (_req, res) => {
    try {
      execFileSync('git', ['fetch', '--quiet'], { cwd: __dirname });
      const local  = execSync('git rev-parse HEAD',            { cwd: __dirname }).toString().trim();
      const remote = execSync('git rev-parse origin/master',   { cwd: __dirname }).toString().trim();
      if (local === remote) return res.json({ upToDate: true, behind: 0 });
      const behind = parseInt(
        execSync('git rev-list --count HEAD..origin/master', { cwd: __dirname }).toString().trim(), 10
      );
      const latestDate = execSync('git log -1 --format=%ci origin/master', { cwd: __dirname }).toString().trim();
      res.json({ upToDate: false, behind, latestHash: remote.slice(0, 7), latestDate });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/api/peers', async (_req, res) => {
    try {
      const raw = execSync('tailscale status --json 2>/dev/null').toString();
      const status = JSON.parse(raw);
      const candidates = [];
      if (status.Self) {
        candidates.push({ name: status.Self.HostName, ip: status.Self.TailscaleIPs?.[0], self: true });
      }
      for (const peer of Object.values(status.Peer || {})) {
        if (peer.Online) {
          candidates.push({ name: peer.HostName, ip: peer.TailscaleIPs?.[0], self: false });
        }
      }
      const results = await Promise.allSettled(
        candidates.map(p => probeTermTunnel(p.ip, port))
      );
      const peers = candidates.filter((_, i) => results[i].value === true);
      res.json({ peers });
    } catch {
      res.json({ peers: [] });
    }
  });

  router.get('/api/sessions', (_req, res) => {
    res.json({ sessions: tmux.listSessions() });
  });

  router.delete('/api/sessions/:name', (req, res) => {
    if (!tmux.tmuxPath) return res.status(503).json({ error: 'tmux not available' });
    const name = req.params.name;
    if (!tmux.isValidSessionName(name)) return res.status(400).json({ error: 'Invalid session name' });
    try {
      tmux.killSession(name);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to kill session' });
    }
  });

  return router;
}
