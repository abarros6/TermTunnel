// Keeps a grouped phone session's active pane zoomed. `resize-pane -Z` toggles,
// so checks run one at a time: two overlapping ones could zoom then unzoom.
export function createZoomKeeper(session, tmux) {
  let multiPane = null; // null = not known yet
  let queue = Promise.resolve();

  async function check() {
    if (multiPane === null) multiPane = await tmux.isMultiPane(session);
    if (multiPane && !(await tmux.isZoomed(session))) await tmux.setZoomed(session);
  }

  return function ensureZoomed() {
    queue = queue.then(check).catch((err) => console.error('[tmux] zoom failed:', err.message));
    return queue;
  };
}
