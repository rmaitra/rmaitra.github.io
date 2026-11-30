// ============ People and places ============
// scene (a pixel picture and/or map with the year and place), picture, person card.
import { h, rich, PixelArt, PixelMap } from '../dom.js';

// Scene: the year, the place and a paragraph of setting, opened by a pixel picture
// and/or a pixel map
export const scene = {
  // A scene can open with a pixel picture; its map then follows the text
  render({ step }, live, ctx) {
    const art = PixelArt(), map = PixelMap();
    const picBox = step.picture && art ? h('figure', { class: 'st-picture' }) : null;
    const mapBox = step.map && map ? h('div', { class: 'st-map' }) : null;
    const el = ctx.add(h('section', { class: 'blk st-scene' + (picBox || mapBox ? ' has-map' : '') },
      picBox || mapBox,
      h('div', { class: 'scene-year' }, step.year),
      h('div', { class: 'scene-place' }, step.place),
      h('p', {}, rich(step.text)),
      picBox ? mapBox : null));
    if (picBox) art.picture(picBox, step.picture, ctx.lesson.characters, { live });
    if (mapBox) map.render(mapBox, step.map, { live: live && !picBox });
    return el;
  }
};

// Picture: a pixel-art scene on its own (pixelart.js), with its caption
export const picture = {
  render({ step }, live, ctx) {
    const fig = ctx.add(h('figure', { class: 'blk st-picture' }));
    const art = PixelArt();
    if (art) art.picture(fig, step, ctx.lesson.characters, { live });
    return fig;
  }
};

// Person card: name, dates, place and a short biography, with a pixel portrait
// if the lesson defines a character for them (else their initials)
export const person = {
  render({ step }, live, ctx) {
    const art = PixelArt();
    const words = step.name.split(/\s+/);
    const initials = (words[0][0] + words[words.length - 1].replace(/^al-/i, '')[0]).toUpperCase();
    const who = step.character && ctx.lesson.characters && ctx.lesson.characters[step.character];
    const face = h('div', { class: who && art ? 'person-portrait' : 'monogram', 'aria-hidden': 'true' }, who && art ? null : initials);
    if (who && art) art.portrait(face, who, 72);
    return ctx.add(h('div', { class: 'blk st-person' },
      face,
      h('div', {},
        h('div', { class: 'person-name' }, step.name),
        h('div', { class: 'person-meta' }, [step.dates, step.place].filter(Boolean).join(' · ')),
        h('div', { class: 'person-bio' }, rich(step.bio)),
        who && who.note ? h('div', { class: 'person-note' }, rich(who.note)) : null)));
  }
};
