// ============ Derivation ============
// A worked derivation revealed one line per beat, each with its reason. An optional
// `notebook` page appears under the last line (and again in the recap).
import { h, rich, tex } from '../dom.js';

// Derivation: one line of maths per beat, each with its reason (`why`). Every line
// is added to the same box; the notebook page, if any, follows the last.
export const derive = {
  beats: (step) => step.lines.map((line, i) => ({ kind: 'derive', step, line, first: i === 0, last: i === step.lines.length - 1 })),

  render(beat, live, ctx) {
    const { step } = beat;
    let box = ctx.memo.get(step);
    if (beat.first || !box) { box = ctx.add(h('div', { class: 'blk st-derive' })); ctx.memo.set(step, box); }
    const row = box.appendChild(h('div', { class: 'derive-row' },
      h('div', { class: 'derive-math' }, tex(beat.line.math, true)),
      h('div', { class: 'derive-why' }, rich(beat.line.why))));
    if (beat.last && step.notebook) {
      return box.appendChild(h('div', { class: 'notebook-page' },
        h('div', { class: 'callout-label' }, 'Notebook'),
        h('div', { class: 'nb-title' }, step.notebook.title),
        h('div', {}, rich(step.notebook.text))));
    }
    return row;
  }
};
