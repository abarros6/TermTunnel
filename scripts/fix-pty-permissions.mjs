// node-pty 1.1.0 ships its macOS spawn-helper without the executable bit, and
// npm may skip node-pty's own install scripts. Without it every spawn fails
// with "posix_spawnp failed".
import { chmodSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const prebuilds = join(dirname(createRequire(import.meta.url).resolve('node-pty/package.json')), 'prebuilds');
let dirs = [];
try { dirs = readdirSync(prebuilds); } catch {}
for (const dir of dirs) {
  try { chmodSync(join(prebuilds, dir, 'spawn-helper'), 0o755); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
}
