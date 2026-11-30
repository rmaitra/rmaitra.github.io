import { htmlEl } from './util.js';

// ---------- Sun rays (Eratosthenes) ----------
// Parallel sunlight on a curved Earth: no shadow at Syene, a shadow at Alexandria,
// and the same angle again at the Earth's centre. The angle is drawn larger than
// the real 7.2° so it can be seen.
export default function sunRays(el, params, api) {
  const R = 250, O = { x: 180, y: 330 }, L = 30;
  const th = (params.drawAngle || 22) * Math.PI / 180;
  const S = { x: O.x, y: O.y - R };
  const A = { x: O.x - R * Math.sin(th), y: O.y - R * Math.cos(th) };
  const u = { x: -Math.sin(th), y: -Math.cos(th) }; // "up" at Alexandria
  const T = { x: A.x + L * u.x, y: A.y + L * u.y }; // tip of Alexandria's gnomon
  const s = -L * Math.tan(th); // shadow along the ground, away from Syene
  const P = { x: A.x + s * Math.cos(th), y: A.y - s * Math.sin(th) };
  const surfaceY = (x) => O.y - Math.sqrt(Math.max(0, R * R - (x - O.x) * (x - O.x)));
  const arc = (c, r, a1, a2) => {
    const p1 = { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) }, p2 = { x: c.x + r * Math.cos(a2), y: c.y + r * Math.sin(a2) };
    return `M${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A${r} ${r} 0 0 ${a2 > a1 ? 1 : 0} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  };
  const ang = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
  const rays = [];
  for (let x = 30; x <= 330; x += 25) rays.push(`<line class="sr-ray" x1="${x}" y1="0" x2="${x}" y2="${surfaceY(x).toFixed(1)}"/>`);
  const svg = `
    <svg viewBox="0 0 360 340" class="w-svg sr" role="img" aria-label="Sun rays on the curved Earth">
      <defs><marker id="sr-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L6 3 L0 6 Z" class="sr-arrowhead"/></marker></defs>
      <circle cx="${O.x}" cy="${O.y}" r="${R}" class="sr-earth"/>
      <g class="sr-rays">${rays.join('')}<line class="sr-ray sr-ray-a" x1="${T.x.toFixed(1)}" y1="0" x2="${P.x.toFixed(1)}" y2="${P.y.toFixed(1)}"/></g>
      <text x="352" y="14" class="sr-text" text-anchor="end">sunlight</text>
      <g class="w-part sr-radii"><line class="sr-radius" x1="${O.x}" y1="${O.y}" x2="${S.x}" y2="${S.y}"/><line class="sr-radius" x1="${O.x}" y1="${O.y}" x2="${A.x.toFixed(1)}" y2="${A.y.toFixed(1)}"/>
        <path class="sr-angle" d="${arc(O, 46, ang(O, A), ang(O, S))}"/><text class="sr-alpha" x="${O.x - 16}" y="${O.y - 52}">α</text>
        <circle cx="${O.x}" cy="${O.y}" r="3" class="sr-dot"/><text class="sr-text" x="${O.x + 8}" y="${O.y - 4}">centre</text></g>
      <path class="w-part sr-arcpath" d="M${A.x.toFixed(1)} ${A.y.toFixed(1)} A${R} ${R} 0 0 1 ${S.x} ${S.y}"/>
      <line class="sr-gnomon" x1="${S.x}" y1="${S.y}" x2="${S.x}" y2="${S.y - L}"/>
      <line class="sr-gnomon" x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${T.x.toFixed(1)}" y2="${T.y.toFixed(1)}"/>
      <g class="w-part sr-shadow"><line class="sr-shade" x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${P.x.toFixed(1)}" y2="${P.y.toFixed(1)}"/>
        <path class="sr-angle" d="${arc(T, 16, ang(T, A), ang(T, P))}"/><text class="sr-alpha" x="${(T.x + 6).toFixed(1)}" y="${(T.y + 26).toFixed(1)}">α</text></g>
      <g class="w-part sr-syene"><circle cx="${S.x}" cy="${S.y - L}" r="7" class="sr-ring"/></g>
      <text class="sr-label" x="${S.x + 8}" y="${S.y + 16}">Syene</text>
      <text class="sr-label" x="${(A.x - 64).toFixed(1)}" y="${(A.y + 18).toFixed(1)}">Alexandria</text>
      <text class="w-part sr-arclabel" x="${((A.x + S.x) / 2 - 20).toFixed(1)}" y="${((A.y + S.y) / 2 - 22).toFixed(1)}">5,000 stades</text>
    </svg>`;
  el.insertAdjacentHTML('beforeend', svg);
  const root = el.lastElementChild;
  const part = (cls) => root.querySelector('.' + cls);
  const caption = htmlEl('div', 'w-caption');
  const btn = htmlEl('button', 'primary');
  btn.type = 'button';
  const controls = htmlEl('div', 'w-controls');
  controls.appendChild(btn);
  const note = htmlEl('div', 'w-note', 'The angle is drawn much larger than the real one so you can see it.');
  el.append(caption, controls, note);

  const stages = [
    { on: [], caption: 'The sun is so far away that its rays arrive parallel. Two upright sticks (*gnomons*) stand on the curved Earth: one at Syene, one at Alexandria.', action: 'Look at Syene at noon' },
    { on: ['sr-syene'], caption: 'At Syene the stick points straight at the sun. The light runs along it, so it casts no shadow.', action: 'Look at Alexandria' },
    { on: ['sr-shadow'], caption: 'At the same moment in Alexandria, the stick leans away from the sunlight and casts a shadow. The angle between stick and ray, \\(\\alpha\\), is \\(\\tfrac{1}{50}\\) of a circle.', action: 'Extend the sticks into the Earth' },
    { on: ['sr-shadow', 'sr-radii'], caption: 'Both sticks point straight out from the Earth\'s centre. Extend them and they meet there. The ray at Alexandria and the line through Syene are parallel, so the angle at the centre is the same \\(\\alpha\\) (alternate angles).', action: 'Measure the Earth' },
    { on: ['sr-shadow', 'sr-radii', 'sr-arcpath', 'sr-arclabel'], caption: 'So the arc from Syene to Alexandria is \\(\\tfrac{1}{50}\\) of the whole circle. The whole circle is \\(50 \\times 5000 = 250{,}000\\) stades.' }
  ];
  let stage = -1;
  function go(i) {
    stage = i;
    const st = stages[i];
    ['sr-syene', 'sr-shadow', 'sr-radii', 'sr-arcpath', 'sr-arclabel'].forEach((c) => part(c).classList.toggle('on', st.on.includes(c)));
    caption.innerHTML = st.caption.replace(/\*([^*]+)\*/g, '<em class="term">$1</em>');
    api.math(caption);
    if (st.action) { btn.textContent = st.action; controls.hidden = false; }
    else { controls.hidden = true; api.done(); }
  }
  btn.addEventListener('click', () => { if (stage < stages.length - 1) go(stage + 1); });
  go(api.live ? 0 : stages.length - 1);
}
