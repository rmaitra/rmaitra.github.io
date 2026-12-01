// keyboard.js — an on-screen piano keyboard (SVG) for the Learning Engine.
//
//   const kb = PianoKeyboard.create(container, { low: 48, high: 84, onPress, onRelease });
//   kb.mark(60, 'hint')      // add a highlight class to a key ('hint', 'lit', 'good', 'bad')
//   kb.clearMarks('hint')    // remove one class from every key (or all classes)
//   kb.setDown(60, true)     // show a key as held (MIDI / computer keyboard)
//   kb.setLabels(true)       // show every note name (C keys are always labelled)
//   kb.setRange(36, 72)      // redraw with a new MIDI range
//   kb.scrollTo(60)          // scroll the container so a key is visible
//
// Mouse: press a key, or drag across keys for a glissando. Touch: tap plays;
// a horizontal swipe scrolls the keyboard (and releases the key).

const PianoKeyboard = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WHITE_W = 40;
  const WHITE_H = 160;
  const BLACK_W = 24;
  const BLACK_H = 100;
  const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

  function create(container, opts) {
    let low = opts.low;
    let high = opts.high;
    let labels = false;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'piano');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Piano keyboard');
    container.appendChild(svg);
    let keyEls = new Map(); // midi -> <g>
    const marks = new Map(); // midi -> Set of classes (survive redraws)
    let pointerKey = null; // midi held by the mouse/finger

    function whiteIndex(midi) {
      // Number of white keys from `low` up to (not including) midi.
      let n = 0;
      for (let m = low; m < midi; m++) if (!IS_BLACK[m % 12]) n++;
      return n;
    }

    function draw() {
      // Ranges must start and end on white keys.
      if (IS_BLACK[low % 12]) low--;
      if (IS_BLACK[high % 12]) high++;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      keyEls = new Map();
      const whites = whiteIndex(high) + 1;
      const w = whites * WHITE_W;
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + WHITE_H);
      // Height comes from CSS (150px, 130px on phones); width follows the key count.
      const h = parseFloat(getComputedStyle(svg).height) || 150;
      svg.style.width = (w / WHITE_H) * h + 'px';
      const whiteLayer = document.createElementNS(SVG_NS, 'g');
      const blackLayer = document.createElementNS(SVG_NS, 'g');
      svg.append(whiteLayer, blackLayer);
      for (let m = low; m <= high; m++) {
        const black = IS_BLACK[m % 12];
        const g = document.createElementNS(SVG_NS, 'g');
        g.setAttribute('class', 'pkey ' + (black ? 'black' : 'white'));
        g.dataset.midi = m;
        const rect = document.createElementNS(SVG_NS, 'rect');
        if (black) {
          const x = whiteIndex(m) * WHITE_W - BLACK_W / 2;
          rect.setAttribute('x', x);
          rect.setAttribute('width', BLACK_W);
          rect.setAttribute('height', BLACK_H);
          rect.setAttribute('rx', 3);
        } else {
          rect.setAttribute('x', whiteIndex(m) * WHITE_W + 0.5);
          rect.setAttribute('width', WHITE_W - 1);
          rect.setAttribute('height', WHITE_H);
          rect.setAttribute('rx', 4);
        }
        rect.setAttribute('y', 0);
        g.appendChild(rect);
        const octave = Math.floor(m / 12) - 1;
        const showName = labels || m % 12 === 0;
        if (showName) {
          const t = document.createElementNS(SVG_NS, 'text');
          const cx = black ? whiteIndex(m) * WHITE_W : whiteIndex(m) * WHITE_W + WHITE_W / 2;
          t.setAttribute('x', cx);
          t.setAttribute('y', black ? BLACK_H - 10 : WHITE_H - 12);
          t.setAttribute('text-anchor', 'middle');
          t.setAttribute('class', 'pkey-label');
          t.textContent = black ? NAMES[m % 12] : NAMES[m % 12] + (m % 12 === 0 || labels ? octave : '');
          g.appendChild(t);
        }
        (black ? blackLayer : whiteLayer).appendChild(g);
        keyEls.set(m, g);
        (marks.get(m) || []).forEach((c) => g.classList.add(c));
      }
    }

    function keyFromEvent(e) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const g = el && el.closest && el.closest('.pkey');
      return g && svg.contains(g) ? parseInt(g.dataset.midi, 10) : null;
    }

    function pressPointer(midi) {
      if (midi === pointerKey) return;
      releasePointer();
      if (midi == null) return;
      pointerKey = midi;
      setDown(midi, true);
      opts.onPress && opts.onPress(midi, 0.8);
    }
    function releasePointer() {
      if (pointerKey == null) return;
      const m = pointerKey;
      pointerKey = null;
      setDown(m, false);
      opts.onRelease && opts.onRelease(m);
    }

    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.pointerType === 'mouse') svg.setPointerCapture(e.pointerId);
      pressPointer(keyFromEvent(e));
      e.preventDefault();
    });
    svg.addEventListener('pointermove', (e) => {
      if (pointerKey != null && e.pointerType === 'mouse') pressPointer(keyFromEvent(e)); // glissando
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => svg.addEventListener(t, releasePointer));

    function setDown(midi, down) {
      const g = keyEls.get(midi);
      if (g) g.classList.toggle('down', down);
    }

    function mark(midi, cls) {
      if (!marks.has(midi)) marks.set(midi, new Set());
      marks.get(midi).add(cls);
      const g = keyEls.get(midi);
      if (g) g.classList.add(cls);
    }

    function clearMarks(cls) {
      marks.forEach((set, midi) => {
        const g = keyEls.get(midi);
        if (cls) {
          set.delete(cls);
          if (g) g.classList.remove(cls);
        } else {
          set.forEach((c) => g && g.classList.remove(c));
          set.clear();
        }
      });
    }

    // Briefly mark a key (e.g. 'good' / 'bad' feedback).
    function flash(midi, cls, ms) {
      mark(midi, cls);
      setTimeout(() => {
        const set = marks.get(midi);
        if (set) set.delete(cls);
        const g = keyEls.get(midi);
        if (g) g.classList.remove(cls);
      }, ms || 450);
    }

    function scrollTo(midi) {
      const g = keyEls.get(midi);
      if (!g) return;
      const box = g.getBoundingClientRect();
      const cbox = container.getBoundingClientRect();
      if (box.left < cbox.left + 20 || box.right > cbox.right - 20) {
        container.scrollLeft += box.left - cbox.left - cbox.width / 2 + box.width / 2;
      }
    }

    draw();
    return {
      mark,
      clearMarks,
      flash,
      setDown,
      scrollTo,
      setLabels(on) {
        labels = on;
        draw();
      },
      setRange(l, h) {
        if (l === low && h === high) return;
        low = l;
        high = h;
        draw();
      },
      range: () => ({ low, high }),
    };
  }

  return { create, NAMES };
})();
