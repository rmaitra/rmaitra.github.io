import { htmlEl } from './util.js';

// ---------- Sieve of Eratosthenes ----------
// Circle the next number still standing and cross out its multiples. Once the
// next prime squared passes the limit, everything left standing is prime.
export default function sieve(el, params, api) {
  const max = params.max || 50;
  const grid = htmlEl('div', 'sv-grid');
  const cells = {};
  for (let n = 1; n <= max; n++) {
    const c = htmlEl('span', 'sv-cell' + (n === 1 ? ' sv-one' : ''));
    c.textContent = n;
    cells[n] = c;
    grid.appendChild(c);
  }
  const caption = htmlEl('div', 'w-caption');
  const btn = htmlEl('button', 'primary');
  btn.type = 'button';
  const controls = htmlEl('div', 'w-controls');
  controls.appendChild(btn);
  el.append(grid, caption, controls);

  const crossed = new Set([1]);
  const primesUsed = [];
  const nextPrime = () => { for (let n = (primesUsed[primesUsed.length - 1] || 1) + 1; n <= max; n++) if (!crossed.has(n)) return n; return null; };
  const standing = () => { let k = 0; for (let n = 2; n <= max; n++) if (!crossed.has(n)) k++; return k; };
  function sweep(p, animate) {
    primesUsed.push(p);
    cells[p].classList.add('sv-prime');
    for (let m = 2 * p; m <= max; m += p) {
      if (crossed.has(m)) continue;
      crossed.add(m);
      cells[m].classList.add('sv-out');
      if (animate) cells[m].classList.add('sv-new');
    }
  }
  function finish() {
    for (let n = 2; n <= max; n++) if (!crossed.has(n)) cells[n].classList.add('sv-prime');
    const q = nextPrime();
    caption.textContent = (q ? `The next number left is ${q}, and ${q} × ${q} = ${q * q} is bigger than ${max}, so anything still standing has no smaller factor. ` : '') +
      `Every number still standing is prime: ${standing()} primes up to ${max}.`;
    controls.hidden = true;
    api.done();
  }
  function step(animate) {
    grid.querySelectorAll('.sv-new').forEach((c) => c.classList.remove('sv-new'));
    const p = nextPrime();
    if (!p || p * p > max) { finish(); return; }
    sweep(p, animate);
    const q = nextPrime();
    caption.textContent = `${p} is prime, so every multiple of ${p} (${2 * p}, ${3 * p}, …) is crossed out. ${standing()} numbers are still standing.`;
    btn.textContent = q && q * q <= max ? `Circle ${q} and cross out its multiples` : 'Finish: circle everything left';
  }
  btn.addEventListener('click', () => step(true));
  if (api.live) {
    caption.textContent = `Every number from 2 to ${max}. 1 is not prime. Start with 2, the first prime.`;
    btn.textContent = 'Circle 2 and cross out its multiples';
  } else {
    while (true) { const p = nextPrime(); if (!p || p * p > max) break; sweep(p, false); }
    finish();
  }
}
