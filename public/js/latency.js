// On-device latency readout, shown in Settings. Keeps recent samples of:
//   network - ping to pong
//   echo    - keystroke sent until the reply has been drawn
//   tap     - touch event stamp until our pointerdown handler runs
//   touch   - the same for touchstart, to see if iOS delays one of the two
//   work    - time spent inside the pointerdown handler
//   paint   - touch event stamp until just after the highlight's frame
//   2-thumb - "tap" while another finger was already down. Kept apart because
//             WebKit may stamp those events with the other finger's time.
//   scroll  - scroll message sent until the moved screen has been drawn
// Pure logic (the clock is injectable) so it can be tested.
const KEEP = 50;
const KINDS = ['network', 'echo', 'tap', 'touch', 'work', 'paint', '2-thumb', 'scroll'];

export function createLatency(now = () => performance.now()) {
  const samples = Object.fromEntries(KINDS.map((k) => [k, []]));
  let pingAt = null;
  let keyAt = null;
  let scrollAt = null;

  function add(kind, ms) {
    samples[kind].push(ms);
    if (samples[kind].length > KEEP) samples[kind].shift();
  }

  function describe(kind) {
    const sorted = [...samples[kind]].sort((a, b) => a - b);
    if (!sorted.length) return `${kind} –`;
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    return `${kind} ${Math.round(median)} ms (worst ${Math.round(sorted.at(-1))}, n ${sorted.length})`;
  }

  return {
    add,
    pingSent() { pingAt = now(); },
    pong() {
      if (pingAt !== null) add('network', now() - pingAt);
      pingAt = null;
    },
    keySent() { keyAt ??= now(); },
    scrollSent() { scrollAt ??= now(); },
    drawn() {
      // At the end of history nothing moves, so late output is not the reply.
      if (scrollAt !== null && now() - scrollAt < 1000) add('scroll', now() - scrollAt);
      scrollAt = null;
      // Output long after a keystroke is not its echo (e.g. a slow command).
      if (keyAt !== null && now() - keyAt < 2000) add('echo', now() - keyAt);
      keyAt = null;
    },
    summary: () => KINDS.map(describe).join('\n'),
  };
}

export const latency = createLatency();
