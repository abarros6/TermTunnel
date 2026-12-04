// Server side of swipe-to-scroll. Positive `lines` scroll back into history.
//   - normal screen: drives tmux copy mode (-e leaves it again at the bottom)
//   - full-screen apps: wheel events if the app asked for the mouse, else arrows
// Wheel events (what Claude Code gets) are written straight into the tmux
// client's pty, which passes them to the pane. Starting a tmux process per step
// fell behind during a swipe.
// Operations run one at a time, and input typed while scrolled back waits until
// copy mode has been left, so keystrokes are not eaten by it.
const STATE = '#{pane_in_mode} #{alternate_on} #{mouse_any_flag} #{mouse_sgr_flag}';
// How long a "this app takes the wheel" answer is trusted without asking again.
const WHEEL_TRUST_MS = 1000;
const MAX_WHEEL_STEPS = 20;

export const HISTORY_LINES = 2000;

export function createScroller(session, run, { capture = run, write, now = Date.now } = {}) {
  const target = `=${session}:`; // "=" stops tmux matching by prefix
  let queue = Promise.resolve();
  let scrolled = false; // true while we may have left the pane in copy mode
  let pending = 0;      // queued operations
  let wheelUntil = 0;

  // Row 2 is inside the pane wherever the status line is.
  const sendWheel = (lines) =>
    write(`\x1b[<${lines > 0 ? 64 : 65};2;2M`.repeat(Math.min(Math.abs(lines), MAX_WHEEL_STEPS)));

  function enqueue(task) {
    pending++;
    queue = queue.then(task)
      .catch((err) => console.error('[tmux] scroll failed:', err.message))
      .finally(() => { pending--; });
    return queue;
  }

  async function state() {
    const out = await run(['display-message', '-p', '-t', target, STATE]);
    const [inMode, alternate, mouse, sgr] = out.split(' ').map((v) => v === '1');
    return { inMode, alternate, mouse, sgr };
  }

  const copyCommand = (...args) => run(['send-keys', '-t', target, '-X', ...args]);

  async function scroll(lines) {
    const up = lines > 0;
    const n = String(Math.abs(lines));
    const { inMode, alternate, mouse, sgr } = await state();
    if (!inMode && alternate) {
      if (mouse && sgr) {
        wheelUntil = now() + WHEEL_TRUST_MS;
        sendWheel(lines);
      } else {
        await run(['send-keys', '-t', target, '-N', n, up ? 'Up' : 'Down']);
      }
      return;
    }
    if (!inMode) {
      if (!up) return;
      await run(['copy-mode', '-e', '-t', target]);
    }
    scrolled = true;
    await copyCommand('-N', n, up ? 'scroll-up' : 'scroll-down');
  }

  async function leave() {
    if (!scrolled) return;
    scrolled = false;
    if ((await state()).inMode) await copyCommand('cancel');
  }

  // History plus the visible screen, for the client to scroll by itself. Null
  // for full-screen apps, which have none and keep using scroll().
  async function history() {
    const [alternate, rows] = (await run(['display-message', '-p', '-t', target, '#{alternate_on} #{pane_height}'])).split(' ');
    if (alternate === '1') return null;
    const text = await capture(['capture-pane', '-p', '-e', '-t', target, '-S', `-${HISTORY_LINES}`]);
    return { text, rows: Number(rows) };
  }

  return {
    history: () => history().catch((err) => {
      console.error('[tmux] history failed:', err.message);
      return null;
    }),
    scroll(lines) {
      if (pending === 0 && now() < wheelUntil) return sendWheel(lines);
      return enqueue(() => scroll(lines));
    },
    end: () => enqueue(leave),
    // Runs `write` now, or after leaving copy mode, preserving input order.
    input(send) {
      wheelUntil = 0; // typing may leave the app
      if (!scrolled && pending === 0) return send();
      enqueue(async () => { await leave(); send(); });
    },
  };
}
