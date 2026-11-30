import { htmlEl } from './util.js';

// ---------- Balance ----------
// Two pans holding the terms on each side of an equation. Each stage is an
// action (al-jabr, al-muqabala, ...) that turns one equation into the next.
export default function balance(el, params, api) {
  const stages = params.stages;
  const beam = htmlEl('div', 'w-beam');
  beam.setAttribute('aria-hidden', 'true');
  const left = htmlEl('div', 'w-pan');
  const right = htmlEl('div', 'w-pan');
  const pans = htmlEl('div', 'w-pans');
  pans.append(left, htmlEl('div', 'w-eq', '='), right);
  const caption = htmlEl('div', 'w-caption');
  const btn = htmlEl('button', 'primary');
  btn.type = 'button';
  const controls = htmlEl('div', 'w-controls');
  controls.appendChild(btn);

  let stage = -1;
  function fill(pan, terms) {
    pan.replaceChildren(...terms.map((t, i) => {
      const chip = htmlEl('span', 'w-chip');
      chip.textContent = t;
      chip.style.animationDelay = `${i * 60}ms`;
      return chip;
    }));
  }
  function go(i) {
    stage = i;
    const s = stages[i];
    fill(left, s.left);
    fill(right, s.right);
    caption.textContent = s.caption || '';
    api.math(pans);
    api.math(caption);
    const next = stages[i + 1];
    if (next) { btn.innerHTML = next.action; api.math(btn); controls.hidden = false; }
    else { controls.hidden = true; api.done(); }
  }
  btn.addEventListener('click', () => { if (stage < stages.length - 1) go(stage + 1); });

  el.append(beam, pans, caption, controls);
  go(api.live ? 0 : stages.length - 1);
}
