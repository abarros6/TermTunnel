// Hold-to-repeat. The repeat belongs to the finger that started it, so lifting
// another finger (normal in two-thumb typing) does not end it.
export function createKeyRepeat({ delay = 320, every = 80 } = {}) {
  let owner = null;
  let timer = null;
  let interval = null;

  function stop() {
    clearTimeout(timer);
    clearInterval(interval);
    owner = null;
  }

  return {
    start(pointerId, fire) {
      stop();
      owner = pointerId;
      timer = setTimeout(() => { interval = setInterval(fire, every); }, delay);
    },
    release(pointerId) {
      if (pointerId === owner) stop();
    },
    stop,
  };
}
