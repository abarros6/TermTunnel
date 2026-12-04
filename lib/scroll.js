// Server side of swipe-to-scroll. Positive `lines` scroll back into history.
//   - normal screen: drives tmux copy mode (-e leaves it again at the bottom)
//   - full-screen apps: wheel events if the app asked for the mouse, else arrows
// Operations run one at a time, and input typed while scrolled back waits until
// copy mode has been left, so keystrokes are not eaten by it.
const STATE = '#{pane_in_mode} #{alternate_on} #{mouse_any_flag} #{mouse_sgr_flag}';

export function createScroller(session, run) {
  const target = `=${session}:`; // "=" stops tmux matching by prefix
  let queue = Promise.resolve();
  let scrolled = false; // true while we may have left the pane in copy mode
  let pending = 0;      // queued operations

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
        const wheel = `\x1b[<${up ? 64 : 65};1;1M`;
        await run(['send-keys', '-t', target, '-l', wheel.repeat(Math.min(Number(n), 20))]);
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

  return {
    scroll: (lines) => enqueue(() => scroll(lines)),
    end: () => enqueue(leave),
    // Runs `write` now, or after leaving copy mode, preserving input order.
    input(write) {
      if (!scrolled && pending === 0) return write();
      enqueue(async () => { await leave(); write(); });
    },
  };
}
