// Rate-limits PTY output without delaying keystroke echo: output arriving after
// a quiet spell is sent at once; whatever follows within `windowMs` is combined
// into one send at the end of the window.
// The pty delivers about 1 KB per read, so one screen redraw arrives in pieces a
// moment apart. A large first piece therefore waits `settleMs` for the rest, or
// the phone would draw half a screen and the other half a window later.
const LARGE = 256; // characters; a keystroke echo is far smaller

export function createOutputBatcher(send, windowMs = 16, settleMs = 2) {
  let buf = '';
  let timer = null;

  function flush() {
    const out = buf;
    buf = '';
    send(out);
    timer = setTimeout(onWindowEnd, windowMs);
  }

  function onWindowEnd() {
    timer = null;
    if (buf) flush();
  }

  return {
    push(data) {
      buf += data;
      if (timer || !buf) return;
      if (buf.length < LARGE) flush();
      else timer = setTimeout(flush, settleMs);
    },
    stop() {
      clearTimeout(timer);
      timer = null;
      buf = '';
    },
  };
}
