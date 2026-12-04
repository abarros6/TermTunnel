// On-device latency readout, shown in Settings. Keeps recent samples of:
//   network - ping to pong
//   echo    - keystroke sent until the reply has been drawn
//   tap     - finger down until our key handler runs
// Pure logic (the clock is injectable) so it can be tested.
const KEEP = 50;

export function createLatency(now = () => performance.now()) {
  const samples = { network: [], echo: [], tap: [] };
  let pingAt = null;
  let keyAt = null;

  function add(kind, ms) {
    samples[kind].push(ms);
    if (samples[kind].length > KEEP) samples[kind].shift();
  }

  function describe(kind) {
    const sorted = [...samples[kind]].sort((a, b) => a - b);
    if (!sorted.length) return `${kind} –`;
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    return `${kind} ${Math.round(median)} ms (worst ${Math.round(sorted.at(-1))})`;
  }

  return {
    tap: (ms) => add('tap', ms),
    pingSent() { pingAt = now(); },
    pong() {
      if (pingAt !== null) add('network', now() - pingAt);
      pingAt = null;
    },
    keySent() { keyAt ??= now(); },
    drawn() {
      // Output long after a keystroke is not its echo (e.g. a slow command).
      if (keyAt !== null && now() - keyAt < 2000) add('echo', now() - keyAt);
      keyAt = null;
    },
    summary: () => ['network', 'echo', 'tap'].map(describe).join('\n'),
  };
}

export const latency = createLatency();
