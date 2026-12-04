// Decisions behind the sideways swipe that switches sessions (testable, no DOM).
const SLOP = 10;          // px before a touch counts as a swipe
const SIDEWAYS = 1.5;     // how much flatter than tall a swipe must be
const FAR = 0.3;          // share of the width that switches however slowly
const FLICK = 0.4;        // px/ms that switches after only a short distance
const FLICK_MIN = 30;

// 'x' (switch sessions), 'y' (scroll) or null (still could be a tap).
export function swipeAxis(dx, dy) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (x > SLOP && x > y * SIDEWAYS) return 'x';
  if (y > 8) return 'y';
  return null;
}

// Whether releasing here switches. `velocity` is px/ms, signed like dx.
export function shouldSwitch(dx, velocity, width) {
  if (Math.abs(velocity) >= FLICK && Math.sign(velocity) !== Math.sign(dx)) return false; // flicked back
  return Math.abs(dx) > width * FAR || (Math.abs(dx) > FLICK_MIN && Math.abs(velocity) >= FLICK);
}

// The neighbour in alphabetical order, wrapping around; null if there is none.
// step is 1 for the next session, -1 for the previous one.
export function neighbour(sessions, current, step) {
  const names = [...new Set([...sessions, current])].sort((a, b) => a.localeCompare(b));
  if (names.length < 2) return null;
  const index = (names.indexOf(current) + step + names.length) % names.length;
  return { name: names[index], position: index + 1, count: names.length };
}
