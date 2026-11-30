// ============ Multiple choice ============
// check: a quick check (shuffled options, a "why" after answering).
// dialogue: a dramatised conversation. With `practice`, each of that speaker's lines
// becomes a choice ("your turn"), shown together with the lines leading up to it.
// Beat kinds 'turn' and 'lines' are also what narration.js reads aloud.
import { h, rich, math, shuffle, PixelArt } from '../dom.js';

// One answer button, with its number key shown. data-opt marks the right option
// for the walk-through test.
const choiceBtn = (content, k, onpick, orig) => h('button', { class: 'choice', 'data-opt': orig, onclick: () => onpick(k) },
  h('span', { class: 'key' }, String(k + 1)), h('span', {}, content));

// Keep each quick check's shuffled order while the page is open, so a resumed
// lesson shows the same order
const checkOrder = new WeakMap();

// Quick check: a question with shuffled options. Next waits for an answer; either
// way the right one is marked and the `why` is shown.
export const check = {
  render({ step }, live, ctx) {
    const fb = h('div', { class: 'check-fb' });
    let done = !live;
    if (!checkOrder.has(step)) checkOrder.set(step, shuffle(step.options.map((_, j) => j)));
    const order = checkOrder.get(step);
    const answerAt = order.indexOf(step.answer);
    const mark = (k) => buttons.forEach((b, j) => {
      b.disabled = true;
      if (j === answerAt) b.classList.add('correct');
      else if (j === k) b.classList.add('wrong');
    });
    const pick = (k) => {
      if (done || k >= step.options.length) return;
      done = true;
      mark(k);
      const ok = k === answerAt;
      fb.replaceChildren(h('span', { class: 'verdict ' + (ok ? 'good' : 'bad') }, ok ? 'Yes! ' : 'Not quite. '), ...rich(step.why || ''));
      math(fb);
      ctx.release(token);
    };
    let token = null;
    const buttons = order.map((j, k) => choiceBtn(rich(step.options[j]), k, pick, j));
    const el = ctx.add(h('div', { class: 'blk check' }, h('div', { class: 'eyebrow' }, 'Quick check'),
      h('div', { class: 'check-q' }, rich(step.prompt)), h('div', { class: 'choices' }, buttons), fb));
    if (live) { token = ctx.hold('Choose an answer'); ctx.setChoose(pick); }
    else { mark(answerAt); if (step.why) fb.append(...rich(step.why)); }
    return el;
  }
};

// One line of dialogue: a speech bubble (the learner's on the right), with the
// speaker's pixel portrait when the lesson defines their character
function bubble(step, line, ctx) {
  if (line.narration) return h('div', { class: 'narr' }, rich(line.narration));
  const right = line.s === step.practice;
  const speaker = step.speakers[line.s];
  const chars = ctx.lesson.characters;
  const who = speaker.character && chars && chars[speaker.character];
  const b = h('div', { class: 'bubble ' + (right ? 'right' : 'left') },
    h('div', { class: 'who' }, speaker.name), h('div', {}, rich(line.text)));
  const art = PixelArt();
  if (!who || !art) return b;
  const face = h('div', { class: 'avatar', 'aria-hidden': 'true' });
  art.portrait(face, who, 48);
  return h('div', { class: 'bubble-row ' + (right ? 'right' : 'left') }, face, b);
}

// The conversation box grows across beats; a new one starts with each dialogue step
function threadFor(step, first, ctx) {
  let thread = ctx.memo.get(step);
  if (first || !thread) {
    thread = ctx.add(h('div', { class: 'blk thread' },
      h('div', { class: 'thread-title' }, step.title || 'Conversation'),
      step.practice ? h('div', { class: 'thread-sub' }, `When it’s your turn, pick what ${step.speakers[step.practice].name.toLowerCase() === 'you' ? 'you say' : step.speakers[step.practice].name + ' says'}.`) : null));
    ctx.memo.set(step, thread);
  }
  return thread;
}

// Dialogue: lines appear a beat at a time. With `practice`, each of that speaker's
// lines is a choice between the real line and two `wrong` ones.
export const dialogue = {
  beats(step) {
    const beats = [];
    let before = [];
    let first = true;
    for (const line of step.lines) {
      if (step.practice && line.s === step.practice) {
        beats.push({ kind: 'turn', step, line, before, first });
        before = [];
        first = false;
      } else before.push(line);
    }
    if (before.length) beats.push({ kind: 'lines', step, lines: before, first });
    return beats;
  },

  render(beat, live, ctx) {
    const { step } = beat;
    const box = threadFor(step, beat.first, ctx);
    if (beat.kind === 'lines') {
      let el = box;
      for (const l of beat.lines) el = box.appendChild(bubble(step, l, ctx));
      return el;
    }
    // a turn: the lines before it, then a choice of what to say
    for (const l of beat.before) box.append(bubble(step, l, ctx));
    const reply = () => bubble(step, beat.line, ctx);
    if (!live) return box.appendChild(reply());
    const options = shuffle([{ text: beat.line.text, ok: true }, ...(beat.line.wrong || []).map((t) => ({ text: t, ok: false }))]);
    let done = false;
    const who = step.speakers[step.practice].name;
    const pick = (k) => {
      if (done || k >= options.length) return;
      done = true;
      const ok = options[k].ok;
      const r = reply();
      if (ok) (r.classList.contains('bubble') ? r : r.querySelector('.bubble')).classList.add('got');
      turnEl.replaceWith(...(ok ? [] : [h('div', { class: 'turn-miss' }, `Not quite: “${options[k].text}” A better step:`)]), r);
      math(box);
      ctx.release(token);
    };
    const turnEl = box.appendChild(h('div', { class: 'turn' }, h('div', { class: 'who' }, who === 'You' ? 'Your turn' : `You (${who})`),
      options.map((o, k) => choiceBtn(rich(o.text), k, pick, o.ok ? 'ok' : 'no'))));
    const token = ctx.hold('Choose an answer');
    ctx.setChoose(pick);
    return turnEl;
  }
};
