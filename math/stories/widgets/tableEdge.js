import { svgEl, htmlEl } from './util.js';

// ---------- Off the edge of the table (Galileo's folio 116v) ----------
// A ball released at height H on a short ramp standing on a table runs off the
// edge horizontally and falls to the floor. Galileo's notebook page (Ms. Gal. 72,
// folio 116v, c. 1608) records the table as 828 punti high and, for four release
// heights, how far from the table's foot the ball landed. Those are the readings
// this apparatus gives: his own numbers, in punti (1 punto ≈ 0.94 mm).
//
// Each flight is drawn as the semi-parabola Galileo described: steady sideways
// motion and a fall that grows with the square of the time.
//
// For the experiment step: records { H, D } and calls done() once all four
// heights have been tried.
const DATA = [[300, 800], [600, 1172], [800, 1328], [1000, 1500]];
const TABLE = 828; // punti

export default function tableEdge(el, params, api) {
  const S = 0.1;                       // SVG units per punto
  const edge = { x: 150, y: 120 };     // the table's top edge, where the ball leaves
  const floor = edge.y + TABLE * S;
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const svg = svgEl('svg', { viewBox: '0 0 420 230', class: 'w-svg te', role: 'img', 'aria-label': 'A ball running off a table edge and landing on the floor' });
  svg.append(
    svgEl('rect', { x: 0, y: floor, width: 420, height: 230 - floor, class: 'rp-floor' }),
    svgEl('rect', { x: 20, y: edge.y, width: edge.x - 20, height: 6, class: 'te-table' }),
    svgEl('line', { x1: 32, y1: edge.y + 6, x2: 32, y2: floor, class: 'rp-leg' }),
    svgEl('line', { x1: edge.x - 8, y1: edge.y + 6, x2: edge.x - 8, y2: floor, class: 'rp-leg' }),
    svgEl('line', { x1: edge.x + 2, y1: floor + 2, x2: edge.x + 2, y2: floor + 10, class: 'rp-mark' }),
    svgEl('text', { x: edge.x - 2, y: floor + 14, class: 'rp-label', 'text-anchor': 'end' }, 'foot of the table →'),
    svgEl('text', { x: 24, y: edge.y + (floor - edge.y) / 2, class: 'rp-label' }, '828'));
  const rampLine = svgEl('line', { class: 'rp-groove' });
  const heightTick = svgEl('text', { class: 'rp-label', 'text-anchor': 'end' });
  const trails = svgEl('g', {});
  const ball = svgEl('circle', { r: 4, class: 'rp-ball' });
  svg.append(rampLine, heightTick, trails, ball);
  el.append(svg);

  const caption = htmlEl('div', 'w-caption');
  const choices = htmlEl('div', 'rp-choices');
  const go = htmlEl('button', 'primary');
  go.type = 'button';
  const controls = htmlEl('div', 'w-controls rp-controls');
  controls.append(htmlEl('span', 'rp-pick', 'Release height:'), choices, go);
  el.append(caption, controls);
  el.append(htmlEl('div', 'w-note', 'Heights and landing distances are Galileo’s own readings from folio 116v. The drawing is to scale.'));

  // The ramp for height H: a slope ending level at the table edge
  const rampTop = (H) => ({ x: edge.x - Math.max(60, H * S * 1.1), y: edge.y - H * S });
  function setRamp(H) {
    const top = rampTop(H);
    rampLine.setAttribute('x1', top.x); rampLine.setAttribute('y1', top.y);
    rampLine.setAttribute('x2', edge.x); rampLine.setAttribute('y2', edge.y);
    heightTick.setAttribute('x', top.x - 4); heightTick.setAttribute('y', top.y + 4);
    heightTick.textContent = `H = ${H}`;
    ball.setAttribute('cx', top.x); ball.setAttribute('cy', top.y - 4);
  }

  const done = new Set();
  let choice = DATA[0];
  let running = false;
  const btns = DATA.map((d) => {
    const b = htmlEl('button', 'calc-key');
    b.type = 'button';
    b.textContent = `${d[0]} punti`;
    b.addEventListener('click', () => { if (!running) select(d); });
    choices.append(b);
    return b;
  });
  function select(d) {
    choice = d;
    btns.forEach((b, i) => b.classList.toggle('active', DATA[i] === d));
    setRamp(d[0]);
    go.textContent = `Release from ${d[0]} punti`;
  }

  // Leave the flight's trail and a landing mark labelled with the distance
  function drawTrail(H, D, k) {
    const pts = [];
    for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(`${(edge.x + D * S * u).toFixed(1)},${(edge.y + TABLE * S * u * u).toFixed(1)}`); }
    trails.append(svgEl('polyline', { points: pts.join(' '), class: 'te-trail te-trail-' + k }));
    const x = edge.x + D * S;
    trails.append(svgEl('line', { x1: x, y1: floor - 3, x2: x, y2: floor + 6, class: 'te-land' }),
      svgEl('text', { x, y: floor + 6 + 10 * (1 + (k % 2)), class: 'rp-label te-dist', 'text-anchor': 'middle' }, String(D)));
  }

  function finishRun(d, k) {
    running = false;
    drawTrail(d[0], d[1], k);
    done.add(d[0]);
    api.record({ H: d[0], D: d[1] });
    const next = DATA.find((x) => !done.has(x[0]));
    caption.textContent = next
      ? `From ${d[0]} punti up the ramp, the ball landed ${d[1]} punti from the foot of the table. Try ${next[0]}.`
      : `All four flights are half-parabolas. Notice that from 300 to 1000 punti the height grew more than three times, but the distance (800 to 1500) did not even double.`;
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
    const d = choice, k = DATA.indexOf(d);
    const top = rampTop(d[0]);
    caption.textContent = 'Down the ramp, off the edge…';
    if (still) { ball.setAttribute('cx', edge.x + d[1] * S); ball.setAttribute('cy', floor - 4); finishRun(d, k); return; }
    const rollT = 0.7, flyT = 0.8; // seconds on screen
    const t0 = performance.now();
    const frame = (now) => {
      const t = (now - t0) / 1000;
      if (t < rollT) {
        const u = (t / rollT) ** 2;
        ball.setAttribute('cx', top.x + (edge.x - top.x) * u);
        ball.setAttribute('cy', top.y + (edge.y - top.y) * u - 4);
      } else {
        const u = Math.min(1, (t - rollT) / flyT);
        ball.setAttribute('cx', edge.x + d[1] * S * u);
        ball.setAttribute('cy', edge.y + TABLE * S * u * u - 4);
        if (u >= 1) { finishRun(d, k); return; }
      }
      if (el.isConnected) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  go.addEventListener('click', run);

  select(DATA[0]);
  if (api.live) {
    caption.textContent = 'Choose a height on the ramp and let the ball go. Where it lands is marked in punti from the foot of the table.';
  } else {
    DATA.forEach((d, k) => { drawTrail(d[0], d[1], k); api.record({ H: d[0], D: d[1] }); });
    controls.hidden = true;
    caption.textContent = 'Galileo’s four flights from folio 116v.';
    api.done();
  }
}
