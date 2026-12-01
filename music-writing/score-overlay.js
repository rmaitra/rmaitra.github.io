// score-overlay.js — the interaction layer drawn on top of VexFlow's output.
// A second, transparent <svg> stacked exactly over the rendered score. It
// holds only transient UI: the hover "ghost" note showing where a click will
// drop a note, the hover outline over an existing note, and the selection
// outline. VexFlow's SVG is never touched by this file, and nothing here is
// redrawn by a score re-render — moving the ghost is a cheap DOM update.

const ScoreOverlay = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach((k) => node.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(node);
    return node;
  }

  function create(stage) {
    const svg = el('svg', { class: 'score-overlay', 'aria-hidden': 'true' });
    stage.appendChild(svg);
    const selectionLayer = el('g', { class: 'ov-selection' }, svg);
    const hoverLayer = el('g', { class: 'ov-hover' }, svg);
    const ghostLayer = el('g', { class: 'ov-ghost', id: 'mw-ghost-layer' }, svg);
    const loupeLayer = el('g', { class: 'ov-loupe' }, svg);
    const loupeClip = el('circle', {}, el('clipPath', { id: 'mw-loupe-clip' }, el('defs', {}, svg)));

    // Displayed size in CSS px, drawn in score-space units (see
    // NotationEngine.render) — the viewBox does the zoom scaling.
    function resize(displayW, displayH, logicalW, logicalH) {
      svg.setAttribute('width', displayW);
      svg.setAttribute('height', displayH);
      svg.setAttribute('viewBox', '0 0 ' + logicalW + ' ' + logicalH);
    }

    function clearLayer(layer) {
      while (layer.firstChild) layer.removeChild(layer.firstChild);
    }

    function outline(layer, r, cls) {
      clearLayer(layer);
      if (!r) return;
      const pad = 4;
      el('rect', { class: cls, x: r.x - pad, y: r.y - pad, width: r.w + pad * 2, height: r.h + pad * 2, rx: 4 }, layer);
    }

    // spec: { x, y, line, stave, offsetY, duration, dotted, isRest, chord, warn, accidental, label }
    //   y, stave — in the stave's own page coordinates; offsetY moves them
    //              down to that page's place in score space
    //   accidental — glyph to show: '#', 'b', 'n' (natural) or '' for none
    //   x       — left edge of the notehead
    //   y       — snapped pixel y of the notehead centre
    //   line    — top-down staff line (0 = top, 4 = bottom, .5 = spaces)
    //   stave   — the VexFlow Stave (only getYForLine is used)
    function drawGhost(spec) {
      clearLayer(ghostLayer);
      if (!spec) return;
      const { x, stave } = spec;
      const topY = stave.getYForLine(0);
      const bottomY = stave.getYForLine(4);
      // `warn`: the note won't fit in the measure it would land in.
      const g = el('g', { class: spec.warn ? 'warn' : '', transform: 'translate(0 ' + (spec.offsetY || 0) + ')' }, ghostLayer);

      // Insertion caret: shows *when* (horizontally) the note will land.
      el('line', { class: 'ghost-caret', x1: x + 6, x2: x + 6, y1: topY - 14, y2: bottomY + 14 }, g);

      if (spec.isRest) {
        const midY = stave.getYForLine(2);
        el('rect', { class: 'ghost-rest', x: x - 2, y: midY - 14, width: 16, height: 28, rx: 3 }, g);
        label(g, x + 22, midY + 4, spec.label);
        return;
      }

      const { y, line } = spec;
      // Ledger lines above/below the staff, matching what VexFlow will draw.
      for (let l = -1; l >= line; l--) ledger(g, x, stave.getYForLine(l));
      for (let l = 5; l <= line; l++) ledger(g, x, stave.getYForLine(l));

      const hollow = spec.duration === 'w' || spec.duration === 'h';
      el('ellipse', {
        class: hollow ? 'ghost-head hollow' : 'ghost-head',
        cx: x + 6, cy: y, rx: 6.2, ry: 4.4,
        transform: 'rotate(-20 ' + (x + 6) + ' ' + y + ')',
      }, g);

      // A chord preview joins an existing note, which already has the stem.
      if (spec.duration !== 'w' && !spec.chord) {
        const stemUp = line > 2; // below the middle line -> stem up (middle line stems down)
        const sx = stemUp ? x + 11.8 : x + 0.4;
        const tipY = stemUp ? y - 34 : y + 34;
        el('line', { class: 'ghost-stem', x1: sx, x2: sx, y1: y, y2: tipY }, g);
        const flags = spec.duration === '8' ? 1 : spec.duration === '16' ? 2 : 0;
        for (let i = 0; i < flags; i++) {
          const fy = tipY + (stemUp ? i * 8 : -i * 8);
          const dir = stemUp ? 1 : -1;
          el('path', {
            class: 'ghost-flag',
            d: 'M' + sx + ' ' + fy + ' q 9 ' + 8 * dir + ' 7 ' + 18 * dir,
          }, g);
        }
      }

      if (spec.dotted) {
        // Dots sit in a space: nudge up when the note is on a line.
        const dy = Number.isInteger(line) ? -5 : 0;
        el('circle', { class: 'ghost-dot', cx: x + 18, cy: y + dy, r: 1.8 }, g);
      }

      if (spec.accidental) {
        const glyph = { '#': '♯', b: '♭', n: '♮' }[spec.accidental];
        const t = el('text', { class: 'ghost-accidental', x: x - 4, y: y + 5, 'text-anchor': 'end' }, g);
        t.textContent = glyph;
      }

      label(g, x + 24, y + 4, spec.label);
    }

    function ledger(g, x, ly) {
      el('line', { class: 'ghost-ledger', x1: x - 4, x2: x + 16, y1: ly, y2: ly }, g);
    }

    function label(g, x, y, text) {
      if (!text) return;
      const t = el('text', { class: 'ghost-label', x, y }, g);
      t.textContent = text;
      // Background pill sized to the text, inserted behind it.
      const bb = t.getBBox();
      const pill = el('rect', { class: 'ghost-label-bg', x: bb.x - 4, y: bb.y - 2, width: bb.width + 8, height: bb.height + 4, rx: 3 });
      g.insertBefore(pill, t);
    }

    // Chord-symbol entry preview: a dashed box on the beat, "+ chord".
    // spec: { x, baseline } in score space.
    function drawChordGhost(spec) {
      clearLayer(ghostLayer);
      if (!spec) return;
      const g = el('g', {}, ghostLayer);
      el('line', { class: 'ghost-caret', x1: spec.x, x2: spec.x, y1: spec.baseline - 28, y2: spec.baseline + 14 }, g);
      el('rect', { class: 'chord-ghost-box', x: spec.x - 4, y: spec.baseline - 26, width: 74, height: 32, rx: 4 }, g);
      const t = el('text', { class: 'chord-ghost-text', x: spec.x + 4, y: spec.baseline - 4 }, g);
      t.textContent = '+ chord';
    }

    // Touch magnifier: a circle above the finger showing the score (and the
    // ghost note) around the finger at `mag`x, with the pitch label above it.
    // It reuses the rendered page SVGs and the ghost layer via <use>, so it
    // needs no drawing of its own.
    // spec: { fx, fy, cx, cy, r, mag, pages: [{ id, offsetY, width, height }], label, fontSize }
    //   (fx, fy) — score point to magnify; (cx, cy, r) — the circle; all score units
    function drawLoupe(spec) {
      clearLayer(loupeLayer);
      if (!spec) return;
      const { fx, fy, cx, cy, r, mag } = spec;
      loupeClip.setAttribute('cx', cx);
      loupeClip.setAttribute('cy', cy);
      loupeClip.setAttribute('r', r);
      el('circle', { class: 'loupe-bg', cx, cy, r }, loupeLayer);
      const clipped = el('g', { 'clip-path': 'url(#mw-loupe-clip)' }, loupeLayer);
      const inner = el('g', { transform: 'translate(' + cx + ' ' + cy + ') scale(' + mag + ') translate(' + -fx + ' ' + -fy + ')' }, clipped);
      spec.pages.forEach((p) => el('use', { href: '#' + p.id, x: 0, y: p.offsetY, width: p.width, height: p.height }, inner));
      el('use', { href: '#mw-ghost-layer' }, inner);
      el('circle', { class: 'loupe-ring', cx, cy, r, 'stroke-width': spec.fontSize / 6 }, loupeLayer);
      if (spec.label) {
        const t = el('text', { class: 'ghost-label', x: cx, y: cy - r - spec.fontSize * 0.8, 'text-anchor': 'middle', style: 'font-size:' + spec.fontSize + 'px' }, loupeLayer);
        t.textContent = spec.label;
        const bb = t.getBBox();
        const pad = spec.fontSize * 0.35;
        const pill = el('rect', { class: 'ghost-label-bg', x: bb.x - pad, y: bb.y - pad / 2, width: bb.width + pad * 2, height: bb.height + pad, rx: pad });
        loupeLayer.insertBefore(pill, t);
      }
    }

    return {
      resize,
      drawGhost,
      drawChordGhost,
      drawLoupe,
      setHover: (r) => outline(hoverLayer, r, 'hover-box'),
      setSelection: (r) => outline(selectionLayer, r, 'selection-box'),
    };
  }

  return { create };
})();
