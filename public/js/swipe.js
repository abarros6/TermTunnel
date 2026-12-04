// Turns a vertical finger drag into whole lines, with momentum after release.
// Pure logic (no DOM) so it can be tested. Positive lines = back into history
// (finger moving down). At most one emit per animation frame.
const FRICTION = 0.968;    // velocity kept per 16 ms of coasting (iOS: 0.998 per ms)
const MIN_VELOCITY = 0.02; // px per ms
const MAX_VELOCITY = 4;

export function createSwipe({ lineHeight, emit, frame = (cb) => requestAnimationFrame(cb) }) {
  let lastY = 0, lastT = 0, velocity = 0, distance = 0;
  let scheduled = false, touching = false, coasting = false;

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    frame(tick);
  }

  function tick(now) {
    scheduled = false;
    if (coasting) {
      const dt = Math.min(Math.max(now - lastT, 0), 32);
      lastT = now;
      distance += velocity * dt;
      velocity *= FRICTION ** (dt / 16);
      if (Math.abs(velocity) < MIN_VELOCITY) coasting = false;
    }
    const lines = Math.trunc(distance / lineHeight());
    if (lines) {
      distance -= lines * lineHeight();
      emit(lines);
    }
    if (coasting) schedule();
  }

  return {
    start(y, t) {
      touching = true;
      coasting = false;
      lastY = y;
      lastT = t;
      velocity = distance = 0;
    },
    move(y, t) {
      if (!touching) return;
      const dy = y - lastY;
      const dt = Math.max(t - lastT, 1);
      velocity = 0.8 * (dy / dt) + 0.2 * velocity;
      velocity = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, velocity));
      distance += dy;
      lastY = y;
      lastT = t;
      schedule();
    },
    end(t) {
      if (!touching) return;
      touching = false;
      // A finger resting before lifting means "stop here".
      coasting = t - lastT < 80 && Math.abs(velocity) > 0.2;
      lastT = t;
      if (coasting) schedule();
    },
    stop() {
      touching = coasting = false;
      distance = 0;
    },
  };
}
