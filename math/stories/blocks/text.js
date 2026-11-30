// ============ Text steps ============
// heading, text, quote, thenNow, note, meanwhile, list: one beat each, nothing to answer.
import { h, rich } from '../dom.js';

// Heading: a section title inside the lesson
export const heading = {
  render: ({ step }, live, ctx) => ctx.add(h('h3', { class: 'blk l-h' }, rich(step.text)))
};

// Text: a paragraph of the story
export const text = {
  render: ({ step }, live, ctx) => ctx.add(h('p', { class: 'blk l-p' }, rich(step.text)))
};

// Quote: words from a primary source, with its citation
export const quote = {
  render: ({ step }, live, ctx) => ctx.add(h('figure', { class: 'blk st-quote' },
    h('blockquote', {}, rich(step.text)),
    h('figcaption', {}, '— ', step.cite)))
};

// Then/now: the historical wording beside modern notation
export const thenNow = {
  render: ({ step }, live, ctx) => ctx.add(h('div', { class: 'blk st-thennow' },
    h('div', { class: 'tn-col' }, h('div', { class: 'tn-label' }, 'Then'), h('div', { class: 'tn-then' }, rich(step.then))),
    h('div', { class: 'tn-arrow', 'aria-hidden': 'true' }, '→'),
    h('div', { class: 'tn-col' }, h('div', { class: 'tn-label' }, 'Now'), h('div', { class: 'tn-now' }, rich(step.now))),
    step.note ? h('div', { class: 'tn-note' }, rich(step.note)) : null))
};

// Note: an aside in a callout box (optional `label`, default "Note")
export const note = {
  render: ({ step }, live, ctx) => ctx.add(h('aside', { class: 'blk callout' },
    h('div', { class: 'callout-label' }, step.label || 'Note'), h('div', {}, rich(step.text))))
};

// Meanwhile: what was happening elsewhere at the time
export const meanwhile = {
  render: ({ step }, live, ctx) => ctx.add(h('aside', { class: 'blk callout meanwhile' },
    h('div', { class: 'callout-label' }, `Meanwhile · ${step.place}`), h('div', {}, rich(step.text))))
};

// List: rows of then → now pairs under an optional title
export const list = {
  render: ({ step }, live, ctx) => ctx.add(h('div', { class: 'blk' },
    step.title ? h('div', { class: 'list-title' }, rich(step.title)) : null,
    h('div', { class: 'st-list' }, step.items.map((it) => h('div', { class: 'st-list-row' },
      h('span', { class: 'tn-then' }, rich(it.then)), h('span', {}, rich(it.now)))))))
};
