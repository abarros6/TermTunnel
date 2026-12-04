// Rate-limits PTY output without delaying keystroke echo: output arriving after
// a quiet spell is sent at once; whatever follows within `windowMs` is combined
// into one send at the end of the window.
export function createOutputBatcher(send, windowMs = 16) {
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
      if (!timer && buf) flush();
    },
    stop() {
      clearTimeout(timer);
      timer = null;
      buf = '';
    },
  };
}
