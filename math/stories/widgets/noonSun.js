import { htmlEl } from './util.js';

// ---------- Noon sun on an equinox ----------
// A cross-section of the Earth with sunlight arriving parallel to the equator (as
// at an equinox). Drag your latitude φ; the noon sun's height h above your horizon
// follows, and the right angle between your horizon and the Earth's radius shows
// why h + φ = 90°.
export default function noonSun(el, params, api) {
  const O = { x: 140, y: 150 }, R = 92;
  const places = params.places || [['Equator', 0], ['Rome', 41.9], ['London', 51.5], ['Far north', 70]];
  el.insertAdjacentHTML('beforeend', `
    <svg viewBox="0 0 360 300" class="w-svg ns" role="img" aria-label="The noon sun's height and your latitude">
      <g class="ns-rays"></g>
      <circle cx="${O.x}" cy="${O.y}" r="${R}" class="ns-earth"/>
      <path class="ns-night" d="M${O.x} ${O.y - R} A${R} ${R} 0 0 0 ${O.x} ${O.y + R} Z"/>
      <line x1="${O.x - R - 14}" y1="${O.y}" x2="${O.x + R + 14}" y2="${O.y}" class="ns-equator"/>
      <text x="${O.x - R - 12}" y="${O.y - 6}" class="ns-small">equator</text>
      <line x1="${O.x}" y1="${O.y - R - 10}" x2="${O.x}" y2="${O.y + R + 10}" class="ns-axis"/>
      <text x="${O.x - 22}" y="${O.y - R - 14}" class="ns-small">North Pole</text>
      <g class="ns-live"></g>
      <g class="ns-sun"><circle cx="340" cy="${O.y}" r="11" class="ns-sundisc"/><text x="322" y="${O.y + 30}" class="ns-small">sun</text></g>
    </svg>`);
  const svg = el.lastElementChild;
  const live = svg.querySelector('.ns-live');
  // parallel rays from the sun, stopping at the Earth's surface
  const rays = [];
  for (let y = O.y - R + 12; y <= O.y + R - 12; y += 20) {
    const dx = Math.sqrt(R * R - (y - O.y) * (y - O.y));
    rays.push(`<line x1="328" y1="${y}" x2="${(O.x + dx).toFixed(1)}" y2="${y}" class="ns-ray" marker-end="url(#ns-arrow)"/>`);
  }
  svg.querySelector('.ns-rays').innerHTML = `<defs><marker id="ns-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#ffd27a"/></marker></defs>` + rays.join('');

  const readout = htmlEl('div', 'ns-readout');
  const slider = htmlEl('input', 'ns-slider');
  Object.assign(slider, { type: 'range', min: 0, max: 80, step: 1 });
  slider.setAttribute('aria-label', 'Your latitude in degrees north');
  const presets = places.map(([name, lat]) => {
    const b = htmlEl('button', 'calc-key');
    b.type = 'button';
    b.textContent = name;
    b.addEventListener('click', () => { slider.value = Math.round(lat); draw(lat); api.done(); });
    return b;
  });
  const controls = htmlEl('div', 'w-controls ns-controls');
  controls.append(htmlEl('label', 'ns-label', 'Your latitude'), slider, ...presets);
  const caption = htmlEl('div', 'w-caption', 'Sunlight arrives parallel to the equator at an equinox. Your horizon touches the Earth where you stand, at right angles to the line from the centre. That right angle is why the sun\'s height \\(h\\) and your latitude \\(\\varphi\\) always add up to 90°.');
  el.append(readout, controls, caption);
  api.math(caption);

  const pt = (deg, r) => ({ x: O.x + r * Math.cos(deg * Math.PI / 180), y: O.y - r * Math.sin(deg * Math.PI / 180) });
  const arcPath = (c, r, a1, a2) => { // angles in degrees, counter-clockwise from +x
    const p1 = { x: c.x + r * Math.cos(a1 * Math.PI / 180), y: c.y - r * Math.sin(a1 * Math.PI / 180) };
    const p2 = { x: c.x + r * Math.cos(a2 * Math.PI / 180), y: c.y - r * Math.sin(a2 * Math.PI / 180) };
    return `M${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A${r} ${r} 0 0 ${a2 > a1 ? 0 : 1} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  };
  function draw(lat) {
    const phi = Math.max(0, Math.min(80, lat));
    const h = 90 - phi;
    const P = pt(phi, R);
    const out = pt(phi, R + 44); // straight up (zenith) from you
    // horizon: the tangent at P, drawn both ways
    const tdir = { x: Math.sin(phi * Math.PI / 180), y: Math.cos(phi * Math.PI / 180) };
    const H1 = { x: P.x - 58 * tdir.x, y: P.y - 58 * tdir.y }, H2 = { x: P.x + 58 * tdir.x, y: P.y + 58 * tdir.y };
    // right-angle mark between radius and horizon
    const rdir = { x: Math.cos(phi * Math.PI / 180), y: -Math.sin(phi * Math.PI / 180) };
    const k = 9, q1 = { x: P.x - k * rdir.x, y: P.y - k * rdir.y }, q2 = { x: q1.x + k * tdir.x, y: q1.y + k * tdir.y }, q3 = { x: P.x + k * tdir.x, y: P.y + k * tdir.y };
    // angle of the horizon (towards the equator side) measured counter-clockwise from +x
    const horizonAng = -(90 - phi);
    const hl = { x: P.x + 44 * Math.cos((horizonAng / 2) * Math.PI / 180), y: P.y - 44 * Math.sin((horizonAng / 2) * Math.PI / 180) };
    const fl = pt(phi / 2, 40);
    live.innerHTML = `
      <line x1="${O.x}" y1="${O.y}" x2="${out.x.toFixed(1)}" y2="${out.y.toFixed(1)}" class="ns-radius"/>
      <text x="${(out.x + 4).toFixed(1)}" y="${(out.y - 10).toFixed(1)}" class="ns-small">straight up</text>
      <line x1="${H1.x.toFixed(1)}" y1="${H1.y.toFixed(1)}" x2="${H2.x.toFixed(1)}" y2="${H2.y.toFixed(1)}" class="ns-horizon"/>
      <text x="${(H2.x + 5).toFixed(1)}" y="${(H2.y + 4).toFixed(1)}" class="ns-small ns-hlabel">your horizon</text>
      <path d="M${q1.x.toFixed(1)} ${q1.y.toFixed(1)} L${q2.x.toFixed(1)} ${q2.y.toFixed(1)} L${q3.x.toFixed(1)} ${q3.y.toFixed(1)}" class="ns-right"/>
      <line x1="${P.x.toFixed(1)}" y1="${P.y.toFixed(1)}" x2="328" y2="${P.y.toFixed(1)}" class="ns-toSun"/>
      ${phi > 0.5 ? `<path d="${arcPath(O, 30, 0, phi)}" class="ns-phiarc"/>` : ''}
      ${phi >= 4 ? `<text x="${fl.x.toFixed(1)}" y="${(fl.y + 4).toFixed(1)}" class="ns-phi">φ</text>` : ''}
      <path d="${arcPath(P, 30, horizonAng, 0)}" class="ns-harc"/>
      <text x="${hl.x.toFixed(1)}" y="${(hl.y + 4).toFixed(1)}" class="ns-h">h</text>
      <circle cx="${P.x.toFixed(1)}" cy="${P.y.toFixed(1)}" r="4.5" class="ns-you"/>
      <text x="${(P.x - 12 * rdir.x - 22).toFixed(1)}" y="${(P.y - 12 * rdir.y + 14).toFixed(1)}" class="ns-youlabel">you</text>`;
    readout.innerHTML = `Latitude <b class="ns-phi-t">φ = ${Math.round(phi)}°</b> → noon sun <b class="ns-h-t">h = ${Math.round(h)}°</b> above the horizon. &nbsp; ${Math.round(h)}° + ${Math.round(phi)}° = 90°`;
  }
  slider.addEventListener('input', () => { draw(Number(slider.value)); api.done(); });
  const start = params.start != null ? params.start : 45;
  slider.value = start;
  draw(start);
  if (!api.live) api.done();
}
