// Turns `tmux capture-pane -e` output into lines of styled runs. Only colour and
// text attributes are kept; every other escape sequence is dropped. The caller
// puts the text into the page with textContent, never as HTML.
const ESCAPE = /\x1b(?:\[([0-9;:]*)([@-~])|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][0-9A-Za-z]|.)|[\x0e\x0f\r]/g;

const hex = (n) => n.toString(16).padStart(2, '0');

// xterm's 256-colour palette; `base` supplies the first 16.
export function paletteColor(n, base) {
  if (n < 16) return base[n];
  if (n > 231) { const v = hex(8 + (n - 232) * 10); return `#${v}${v}${v}`; }
  const level = (i) => hex(i ? 55 + i * 40 : 0);
  const c = n - 16;
  return `#${level(Math.floor(c / 36))}${level(Math.floor(c / 6) % 6)}${level(c % 6)}`;
}

function applySgr(style, params, base) {
  const p = params === '' ? [0] : params.split(/[;:]/).map(Number);
  for (let i = 0; i < p.length; i++) {
    const n = p[i];
    if (n === 0) style = {};
    else if (n === 1) style.bold = true;
    else if (n === 2) style.dim = true;
    else if (n === 4) style.underline = true;
    else if (n === 7) style.inverse = true;
    else if (n === 22) { delete style.bold; delete style.dim; }
    else if (n === 24) delete style.underline;
    else if (n === 27) delete style.inverse;
    else if (n >= 30 && n <= 37) style.fg = base[n - 30];
    else if (n >= 90 && n <= 97) style.fg = base[n - 82];
    else if (n >= 40 && n <= 47) style.bg = base[n - 40];
    else if (n >= 100 && n <= 107) style.bg = base[n - 92];
    else if (n === 39) delete style.fg;
    else if (n === 49) delete style.bg;
    else if (n === 38 || n === 48) {
      let color;
      if (p[i + 1] === 5) { color = paletteColor(p[i + 2] & 255, base); i += 2; }
      else if (p[i + 1] === 2) { color = `#${p.slice(i + 2, i + 5).map((v) => hex(v & 255)).join('')}`; i += 4; }
      if (color) style[n === 38 ? 'fg' : 'bg'] = color;
    }
  }
  return style;
}

export function parseAnsi(text, base) {
  let style = {};
  return text.split('\n').map((line) => {
    const runs = [];
    let from = 0;
    const push = (to) => {
      if (to > from) runs.push({ text: line.slice(from, to), ...style });
    };
    for (const m of line.matchAll(ESCAPE)) {
      push(m.index);
      from = m.index + m[0].length;
      if (m[2] === 'm') style = applySgr({ ...style }, m[1], base);
    }
    push(line.length);
    return runs;
  });
}
