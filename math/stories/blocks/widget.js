// ============ Interactive diagram step ============
// Mounts a diagram from widgets/; Next waits until the diagram says it's finished.
import { h, math } from '../dom.js';
import { WIDGETS } from '../widgets/index.js';

// Also used by application cards
export function mountWidget(box, name, params, live, ctx) {
  const make = WIDGETS[name];
  if (!make) { box.textContent = `(missing widget: ${name})`; return box; }
  let finished = false;
  const token = live ? ctx.hold('Work through the diagram') : null;
  make(box, params || {}, {
    live,
    math,
    done: () => { if (finished) return; finished = true; if (live) ctx.release(token); }
  });
  return box;
}

// Widget: an interactive diagram on its own (see mountWidget)
export const widget = {
  render: ({ step }, live, ctx) => ctx.add(mountWidget(h('div', { class: 'blk st-widget' }), step.name, step.params, live, ctx))
};
