// Which key a tap in a gap means: the one whose edge is closest. Distance to
// the centre would favour small neighbours over wide keys such as space.
export function nearestByEdge(keys, x, y) {
  let nearest = null;
  let min = Infinity;
  for (const key of keys) {
    const { left, right, top, bottom } = key.r;
    const d = Math.max(left - x, 0, x - right) ** 2 + Math.max(top - y, 0, y - bottom) ** 2;
    if (d < min) { min = d; nearest = key; }
  }
  return nearest;
}
