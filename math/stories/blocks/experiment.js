// ============ Experiment ============
// A re-run of a real historical experiment (physics lessons): a simulated apparatus
// from widgets/, a table that fills with the readings the learner takes, and a
// line saying where the original is described.
//
// In a lesson:
//   { "type": "experiment", "title": "…", "text": "what to do",
//     "apparatus": "ramp", "params": { … },             a diagram from widgets/
//     "columns": [{ "key": "f", "label": "Distance", "unit": "of the groove" }, …],
//     "source": "Two New Sciences (1638), Third Day, pp. 178–179" }
//
// The apparatus gets the usual diagram api plus record(row): each call adds a row
// to the table (row keys match the column keys; numbers are shown as they come).
// It calls done() once enough readings are in, which releases Next.
import { h, rich, math } from '../dom.js';
import { WIDGETS } from '../widgets/index.js';

export const experiment = {
  render({ step }, live, ctx) {
    const cols = step.columns || [];
    const body = h('tbody');
    const empty = h('tr', { class: 'xp-empty' }, h('td', { colspan: String(cols.length) }, 'No readings yet.'));
    body.append(empty);
    const table = h('table', { class: 'xp-table' },
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', {}, c.label, c.unit ? h('span', { class: 'xp-unit' }, c.unit) : null)))),
      body);
    const box = h('div', { class: 'st-widget xp-apparatus' });
    const card = ctx.add(h('section', { class: 'blk st-experiment' },
      h('div', { class: 'eyebrow' }, 'Experiment'),
      h('h4', { class: 'xp-title' }, rich(step.title)),
      step.text ? h('p', { class: 'xp-text' }, rich(step.text)) : null,
      box,
      h('div', { class: 'xp-readings' }, h('div', { class: 'list-title' }, 'Your readings'), table),
      step.source ? h('div', { class: 'xp-source' }, 'Original: ', rich(step.source)) : null));

    const make = WIDGETS[step.apparatus];
    if (!make) { box.textContent = `(missing apparatus: ${step.apparatus})`; return card; }
    let finished = false;
    const token = live ? ctx.hold('Take the readings') : null;
    make(box, step.params || {}, {
      live,
      math,
      record(row) {
        empty.remove();
        const tr = h('tr', { class: live ? 'xp-new' : '' }, cols.map((c) => h('td', {}, row[c.key] == null ? '' : String(row[c.key]))));
        body.append(tr);
      },
      done() { if (finished) return; finished = true; if (live) ctx.release(token); }
    });
    return card;
  }
};
