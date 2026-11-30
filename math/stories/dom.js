// ============ Stories: DOM and text helpers ============
// Shared by the lesson player, the step types (blocks/) and the diagrams (widgets/).
// Nothing here touches the DOM at load time, so the Node tools can import it.

// h('div', { class: 'x', onclick: fn }, child, [children], 'text') → element
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// A shuffled copy of an array (Fisher–Yates)
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Text markup: \( … \) is KaTeX (rendered after insertion), *term* is a highlighted key term
export function rich(text) {
  const out = [];
  String(text || '').split(/(\\\(.*?\\\))/).forEach((part, i) => {
    if (i % 2) { out.push(part); return; }
    part.split(/\*([^*]+)\*/).forEach((t, j) => {
      if (t === '') return;
      out.push(j % 2 ? h('em', { class: 'term' }, t) : t);
    });
  });
  return out;
}

// Render every \( … \) inside an element (KaTeX auto-render, loaded as a global)
export function math(el) {
  if (typeof renderMathInElement !== 'function') return;
  try {
    renderMathInElement(el, {
      delimiters: [{ left: '\\(', right: '\\)', display: false }],
      throwOnError: false
    });
  } catch (e) { /* plain text is still readable */ }
}

// One TeX expression, rendered straight away
export function tex(src, display) {
  const span = h('span', { class: 'tex' });
  if (typeof katex !== 'undefined') {
    try { katex.render(src, span, { displayMode: !!display, throwOnError: false }); return span; } catch (e) { /* fall through */ }
  }
  span.textContent = src;
  return span;
}

// The pixel-art, map and narration libraries are classic scripts shared with
// textbooks/, so they stay globals. Each is null when its script isn't loaded.
export const PixelArt = () => globalThis.PixelArt || null;
// The map library (pixelmap.js), or null
export const PixelMap = () => globalThis.PixelMap || null;
// The read-aloud library (narration.js), or null
export const Narration = () => globalThis.Narration || null;
