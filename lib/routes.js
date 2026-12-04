// REST API routes: health, version/update checks, Tailscale peer discovery,
// and tmux session listing/killing.
import express from 'express';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as tmux from './tmux.js';

const execFileAsync = promisify(execFile);

async function run(file, args, options = {}) {
  const { stdout } = await execFileAsync(file, args, { timeout: 15_000, ...options });
  return stdout.trim();
}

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
  // GIT_TERMINAL_PROMPT=0: fail instead of waiting for credentials nobody can type.
  const git = (...args) => run('git', args, { cwd: __dirname, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  router.get('/api/version', async (_req, res) => {
    try {
      const [hash, date, branch] = await Promise.all([
        git('rev-parse', 'HEAD'),
        git('log', '-1', '--format=%ci', 'HEAD'),
        git('rev-parse', '--abbrev-ref', 'HEAD'),
      ]);
      res.json({ hash, shortHash: hash.slice(0, 7), date, branch });
    } catch {
      res.json({ hash: 'unknown', shortHash: 'unknown', date: null, branch: 'unknown' });
    }
  });

  router.get('/api/check-update', async (_req, res) => {
    try {
      await git('fetch', '--quiet');
      // Count what is missing here; a copy that is only ahead is up to date.
      const behind = parseInt(await git('rev-list', '--count', 'HEAD..origin/master'), 10);
      if (behind === 0) return res.json({ upToDate: true, behind: 0 });
      const remote = await git('rev-parse', 'origin/master');
      const latestDate = await git('log', '-1', '--format=%ci', 'origin/master');
      res.json({ upToDate: false, behind, latestHash: remote.slice(0, 7), latestDate });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/api/peers', async (_req, res) => {
    try {
      const raw = await run('tailscale', ['status', '--json'], { maxBuffer: 8 << 20 });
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

  router.get('/api/sessions', async (_req, res) => {
    res.json({ sessions: await tmux.listSessions() });
  });

  router.delete('/api/sessions/:name', async (req, res) => {
    if (!tmux.tmuxPath) return res.status(503).json({ error: 'tmux not available' });
    const name = req.params.name;
    if (!tmux.isValidSessionName(name)) return res.status(400).json({ error: 'Invalid session name' });
    try {
      await tmux.killSession(name);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to kill session' });
    }
  });

  return router;
}
