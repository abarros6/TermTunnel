// Pauses the pty while the client is behind, so a slow link never queues more
// than about `high` characters of output. tmux then skips ahead instead of
// replaying everything, and Ctrl-C takes effect quickly.
export function createFlowControl({ pause, resume, high = 48 * 1024, low = 16 * 1024 }) {
  let unacked = 0;
  let paused = false;
  return {
    sent(n) {
      unacked += n;
      if (!paused && unacked > high) {
        paused = true;
        pause();
      }
    },
    ack(n) {
      unacked = Math.max(0, unacked - n);
      if (paused && unacked <= low) {
        paused = false;
        resume();
      }
    },
  };
}
