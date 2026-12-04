// Detects a connection that is dead but not closed. Pings on an interval; if
// nothing at all arrives within `timeoutMs` of a ping, calls onDead once and
// stops. Pure logic so it can be tested.
export function createHeartbeat({ ping, onDead, intervalMs = 10_000, timeoutMs = 5_000 }) {
  let interval = null;
  let deadline = null;

  function stop() {
    clearInterval(interval);
    clearTimeout(deadline);
    interval = deadline = null;
  }

  function probe() {
    ping();
    deadline ??= setTimeout(() => { stop(); onDead(); }, timeoutMs);
  }

  return {
    start() {
      stop();
      interval = setInterval(probe, intervalMs);
    },
    probe, // check right now, e.g. on returning to the foreground
    received() {
      clearTimeout(deadline);
      deadline = null;
    },
    stop,
  };
}
