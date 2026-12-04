// Shift as on iOS: one tap capitalises the next letter, a quick second tap
// locks capitals, a tap while locked turns it off.
const DOUBLE_TAP_MS = 300;

export function createShift(now = () => performance.now()) {
  let mode = 'off'; // 'off' | 'once' | 'locked'
  let tappedAt = 0;
  return {
    get mode() { return mode; },
    tap() {
      const t = now();
      if (mode === 'off') mode = 'once';
      else if (mode === 'once' && t - tappedAt < DOUBLE_TAP_MS) mode = 'locked';
      else mode = 'off';
      tappedAt = t;
    },
    typed() {
      if (mode === 'once') mode = 'off';
    },
  };
}
