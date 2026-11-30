// ============ Diagram helpers ============
// Small element builders shared by the diagrams in this folder.
const SVG_NS = 'http://www.w3.org/2000/svg';

// An SVG element with attributes (and optional text)
export function svgEl(tag, attrs, text) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (text != null) el.textContent = text;
  return el;
}

// An HTML element with a class (and optional inner HTML)
export function htmlEl(tag, cls, html) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html != null) el.innerHTML = html;
  return el;
}
