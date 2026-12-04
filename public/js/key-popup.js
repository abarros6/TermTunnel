// iOS-style preview above a pressed character key, where the thumb does not
// cover it. One element that stays in the page and is only moved and faded, so
// showing it does not re-lay out or repaint the keyboard.
const MIN_WIDTH = 48;
const LINGER_MS = 60; // keeps very quick taps visible

// Where the preview goes for a key's rect: wider and taller than the key,
// resting on its top edge, kept inside the screen.
export function popupBox(key, viewportWidth) {
  const width = Math.round(Math.max(MIN_WIDTH, key.width * 1.5));
  const height = Math.round(key.height * 1.2);
  const centred = key.left + key.width / 2 - width / 2;
  const x = Math.round(Math.max(2, Math.min(centred, viewportWidth - width - 2)));
  return { x, y: Math.round(key.top - height + 4), width, height };
}

// Only keys that type a visible character get a preview (not space, ⌫, ↵).
export function popupLabel(data, shifted) {
  if (data.char !== undefined) return shifted ? data.char.toUpperCase() : data.char;
  return data.send?.length === 1 && data.send > ' ' && data.send !== '\x7f' ? data.send : null;
}

let el = null;
let owner = null; // pointer whose key is shown
let hideTimer = null;

export function showKeyPopup(key, shifted, pointerId) {
  const label = popupLabel(key.dataset, shifted);
  if (label === null) return;
  if (!el) {
    el = document.createElement('div');
    el.id = 'key-popup';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  const box = popupBox(key.getBoundingClientRect(), window.innerWidth);
  clearTimeout(hideTimer);
  owner = pointerId;
  el.textContent = label;
  el.style.width = box.width + 'px';
  el.style.height = box.height + 'px';
  el.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`;
  el.classList.add('open');
}

// A second thumb may already have taken the preview over; leave it then.
export function hideKeyPopup(pointerId) {
  if (pointerId !== owner) return;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => el?.classList.remove('open'), LINGER_MS);
}
