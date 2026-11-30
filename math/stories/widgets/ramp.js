import { svgEl, htmlEl } from './util.js';

// ---------- Ramp and water clock (Galileo, Two New Sciences, Third Day) ----------
// Galileo's apparatus as he describes it: a groove about 12 cubits long with one end
// raised, a bronze ball, and a water clock (a raised vessel whose thin jet fills a
// glass while the ball rolls; the water is then weighed). The learner picks how far
// down the groove the ball runs, releases it, and the weight of water is recorded.
//
// The physics is real: a ball rolling (not sliding) down a slope of 1 in 12 speeds
// up at 5/7 · g · sin θ ≈ 0.58 m/s², so the whole groove (12 braccia ≈ 7.0 m) takes
// about 4.9 s. The jet is taken as 100 grains of water a second, and each weighing
// has about ±1% of scatter, like a real reading. Runs are animated at real speed.
//
// For the experiment step: records { f: '¼' | '½' | '¾' | 'all', w: grains } and
// calls done() once all four distances have been measured.
export default function ramp(el, params, api) {
  const FULL_TIME = 4.9;                      // seconds for the whole groove
  const FLOW = params.flow || 100;            // grains of water per second
  const stops = [{ f: 0.25, label: '¼' }, { f: 0.5, label: '½' }, { f: 0.75, label: '¾' }, { f: 1, label: 'all' }];
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Geometry (SVG units): the groove runs from A (raised end) to B
  const A = { x: 96, y: 74 }, B = { x: 420, y: 150 };
  const at = (f) => ({ x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f });
  const ang = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI;

  const svg = svgEl('svg', { viewBox: '0 0 440 210', class: 'w-svg rp', role: 'img', 'aria-label': 'Galileo’s inclined plane with a water clock' });
  // floor, trestles and the board with its groove
  svg.append(
    svgEl('rect', { x: 0, y: 190, width: 440, height: 20, class: 'rp-floor' }),
    svgEl('line', { x1: A.x + 10, y1: A.y + 8, x2: A.x + 10, y2: 190, class: 'rp-leg' }),
    svgEl('line', { x1: B.x - 14, y1: B.y + 4, x2: B.x - 14, y2: 190, class: 'rp-leg' }),
    svgEl('line', { x1: at(0.62).x, y1: at(0.62).y + 6, x2: at(0.62).x, y2: 190, class: 'rp-leg' }),
    svgEl('line', { x1: A.x, y1: A.y + 4, x2: B.x, y2: B.y + 4, class: 'rp-board' }),
    svgEl('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'rp-groove' }));
  // distance marks along the groove
  for (const s of stops) {
    const p = at(s.f);
    svg.append(svgEl('line', { x1: p.x, y1: p.y - 5, x2: p.x, y2: p.y + 9, class: 'rp-mark' }),
      svgEl('text', { x: p.x, y: p.y + 22, class: 'rp-label', 'text-anchor': 'middle' }, s.f === 1 ? 'end' : s.label));
  }
  // the stop block, moved to the chosen distance
  const gate = svgEl('rect', { width: 4, height: 12, class: 'rp-gate' });
  svg.append(gate);
  // the water clock: vessel on a stand, pipe, jet, glass, and the balance's reading
  svg.append(
    svgEl('rect', { x: 14, y: 14, width: 44, height: 30, rx: 3, class: 'rp-vessel' }),
    svgEl('rect', { x: 16, y: 20, width: 40, height: 22, class: 'rp-water' }),
    svgEl('line', { x1: 22, y1: 44, x2: 22, y2: 190, class: 'rp-leg' }),
    svgEl('line', { x1: 50, y1: 44, x2: 50, y2: 190, class: 'rp-leg' }),
    svgEl('line', { x1: 36, y1: 44, x2: 36, y2: 52, class: 'rp-pipe' }));
  const jet = svgEl('line', { x1: 36, y1: 52, x2: 36, y2: 110, class: 'rp-jet' });
  // the glass stands on a little stool under the jet
  svg.append(svgEl('rect', { x: 24, y: 122, width: 24, height: 3, class: 'rp-stool' }),
    svgEl('line', { x1: 27, y1: 125, x2: 27, y2: 190, class: 'rp-leg' }), svgEl('line', { x1: 45, y1: 125, x2: 45, y2: 190, class: 'rp-leg' }));
  const glass = svgEl('rect', { x: 28, y: 100, width: 16, height: 22, class: 'rp-glass' });
  const fill = svgEl('rect', { x: 29, y: 121, width: 14, height: 0, class: 'rp-fill' });
  const ball = svgEl('circle', { r: 6, class: 'rp-ball' });
  const readout = svgEl('text', { x: 36, y: 96, class: 'rp-read', 'text-anchor': 'middle' }, '');
  svg.append(jet, fill, glass, ball, readout);
  svg.append(svgEl('text', { x: 36, y: 10, class: 'rp-label', 'text-anchor': 'middle' }, 'water clock'));
  el.append(svg);

  const caption = htmlEl('div', 'w-caption');
  const choices = htmlEl('div', 'rp-choices');
  const go = htmlEl('button', 'primary');
  go.type = 'button';
  const controls = htmlEl('div', 'w-controls rp-controls');
  const pickLabel = htmlEl('span', 'rp-pick', 'Let it run:');
  controls.append(pickLabel, choices, go);
  el.append(caption, controls);

  const done = new Set();
  let choice = stops[0];
  let running = false;
  const btns = stops.map((s) => {
    const b = htmlEl('button', 'calc-key');
    b.type = 'button';
    b.textContent = s.f === 1 ? 'the whole groove' : `${s.label} of the way`;
    b.addEventListener('click', () => { if (!running) select(s); });
    choices.append(b);
    return b;
  });
  function select(s) {
    choice = s;
    btns.forEach((b, i) => b.classList.toggle('active', stops[i] === s));
    const p = at(s.f);
    gate.setAttribute('x', p.x + 5);
    gate.setAttribute('y', p.y - 6);
    gate.setAttribute('transform', `rotate(${ang} ${p.x + 7} ${p.y})`);
    go.textContent = `Release the ball (${s.f === 1 ? 'whole groove' : s.label})`;
  }
  const place = (f) => { const p = at(f); ball.setAttribute('cx', p.x + 3 * Math.sin(ang * Math.PI / 180)); ball.setAttribute('cy', p.y - 6); };
  // Weight of water for a run to fraction f: t = T·√f, with ±1% scatter
  const weigh = (f, rnd) => Math.round(FLOW * FULL_TIME * Math.sqrt(f) * (1 + (rnd() - 0.5) * 0.02));
  const setGlass = (frac) => { const hgt = Math.max(0, Math.min(20, frac * 20)); fill.setAttribute('y', 121 - hgt); fill.setAttribute('height', hgt); };

  function finishRun(s, w) {
    running = false;
    jet.classList.remove('on');
    readout.textContent = `${w} grains`;
    done.add(s.f);
    api.record({ f: s.f === 1 ? 'the whole groove' : `${s.label} of the groove`, w });
    const next = stops.find((x) => !done.has(x.f));
    caption.textContent = next
      ? `The glass held ${w} grains of water: that is how long the ball took. Now try ${next.f === 1 ? 'the whole groove' : next.label + ' of the way'}.`
      : `The glass held ${w} grains. You have all four distances. Compare the quarter with the whole groove: how many times more water did the whole run take?`;
    go.disabled = false;
    btns.forEach((b) => { b.disabled = false; });
    if (next) select(next);
    else api.done();
  }

  function run() {
    if (running) return;
    running = true;
    go.disabled = true;
    btns.forEach((b) => { b.disabled = true; });
    const s = choice;
    const T = FULL_TIME * Math.sqrt(s.f);     // seconds to roll distance f
    const w = weigh(s.f, Math.random);
    readout.textContent = '';
    setGlass(0);
    place(0);
    jet.classList.add('on');
    caption.textContent = 'The ball rolls; the jet runs into the glass…';
    if (still) { place(s.f); setGlass(w / (FLOW * FULL_TIME)); finishRun(s, w); return; }
    const t0 = performance.now();
    const frame = (now) => {
      const t = Math.min(T, (now - t0) / 1000);
      place(s.f * (t / T) * (t / T));        // distance grows with the square of the time
      setGlass((FLOW * t) / (FLOW * FULL_TIME));
      if (t < T && el.isConnected) requestAnimationFrame(frame);
      else finishRun(s, w);
    };
    requestAnimationFrame(frame);
  }
  go.addEventListener('click', run);

  select(stops[0]);
  place(0);
  if (api.live) {
    caption.textContent = 'Choose how far the ball may roll, then release it. While it rolls, the jet fills the glass; the more water, the longer the run.';
  } else {
    // A resumed lesson: show a typical set of readings
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const s of stops) api.record({ f: s.f === 1 ? 'the whole groove' : `${s.label} of the groove`, w: weigh(s.f, rnd) });
    controls.hidden = true;
    place(1);
    caption.textContent = 'Four runs, four weighings of water.';
    api.done();
  }
}
