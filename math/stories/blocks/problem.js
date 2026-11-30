// ============ Problems ============
// problem: an in-story problem with hints, targeted feedback for known mistakes, a
// worked solution and an optional calculator. Checked, never scored.
// application: an "Echoes today" card that can hold a diagram and/or a problem.
import { h, rich, math } from '../dom.js';
import { checkAnswer, calcEval, calcClean, calcShow, prettyCalc, answerText } from '../answers.js';
import { mountWidget } from './widget.js';

// ----- calculator strip (problems with `calculator: true`) -----
// Type an expression; the result shows as you type. Enter adds it to the tape
// above (so the working stays visible) and sets Ans. "Use" copies the result into
// the answer field; the learner still presses Check.
function calculator(inputs, isSet) {
  let ans = null;
  const tape = h('ol', { class: 'calc-tape' });
  const input = h('input', { type: 'text', class: 'calc-input', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Calculator expression', placeholder: 'e.g. 250000 × 157.5' });
  const preview = h('span', { class: 'calc-preview', 'aria-live': 'polite' });
  const useBtn = h('button', { class: 'primary calc-use', type: 'button', disabled: true, onclick: () => use() }, 'Use');
  const current = () => { try { return calcEval(input.value, ans); } catch (e) { return null; } };
  function update() {
    const v = input.value.trim() ? current() : null;
    preview.textContent = v == null ? (input.value.trim() ? '…' : '') : `= ${calcShow(v)}`;
    const shown = v != null ? v : ans;
    useBtn.disabled = shown == null;
    useBtn.textContent = shown == null ? 'Use' : `Use ${calcShow(shown)} ↑`;
  }
  function commit() {
    let v;
    try { v = calcEval(input.value, ans); } catch (e) { preview.textContent = `(${e.message})`; return; }
    tape.append(h('li', {}, h('span', { class: 'calc-expr' }, prettyCalc(input.value)), h('span', { class: 'calc-eq' }, ` = ${calcShow(v)}`)));
    ans = calcClean(v);
    input.value = '';
    update();
  }
  function use() {
    const v = input.value.trim() ? current() : ans;
    if (v == null) return;
    const target = inputs[0];
    const text = String(calcClean(v));
    target.value = isSet && target.value.trim() ? `${target.value.replace(/[\s,]+$/, '')}, ${text}` : text;
    target.focus({ preventScroll: true });
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  const insert = (txt) => {
    const a = input.selectionStart ?? input.value.length, z = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, a) + txt + input.value.slice(z);
    input.focus({ preventScroll: true });
    input.setSelectionRange(a + txt.length, a + txt.length);
    update();
  };
  const keys = [['+'], ['−'], ['×'], ['÷'], ['('], [')'], ['√'], ['²', 'x²'], ['Ans']]
    .map(([k, label]) => h('button', { class: 'calc-key', type: 'button', 'aria-label': k === '²' ? 'squared' : null, onclick: () => insert(k) }, label || k));
  const el = h('div', { class: 'calc', hidden: true },
    tape,
    h('div', { class: 'calc-row' }, input, preview),
    h('div', { class: 'calc-keys' }, keys, h('button', { class: 'calc-key calc-enter', type: 'button', onclick: () => commit() }, '='), useBtn));
  return {
    el,
    toggle(btn) {
      el.hidden = !el.hidden;
      btn.setAttribute('aria-expanded', String(!el.hidden));
      btn.classList.toggle('active', !el.hidden);
      if (!el.hidden) input.focus({ preventScroll: true });
    }
  };
}

// ----- problem card (used by `problem` steps and inside applications) -----
// A problem card: prompt, answer fields (with units), Check, a hint ladder, "Show me",
// and the calculator when `calculator: true`. A wrong answer that matches one of
// `mistakes` gets that mistake's message. When live, Next waits until it's solved
// or shown; when restored, it appears already answered.
export function problemCard(problem, live, ctx) {
  const inputs = problem.fields.map((f) => h('input', {
    type: 'text', inputmode: problem.check === 'set' ? 'text' : 'decimal', autocomplete: 'off', spellcheck: 'false',
    'aria-label': f.label, 'data-field': f.id,
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } }
  }));
  const fields = h('div', { class: 'answer-fields' }, problem.fields.map((f, i) => h('div', { class: 'field-row' },
    h('label', {}, f.label), h('div', { class: 'st-input' }, inputs[i], f.unit ? h('span', { class: 'st-unit' }, f.unit) : null))));
  const fb = h('div', { class: 'feedback', hidden: true });
  const hintBox = h('ol', { class: 'st-hints', hidden: true });
  const solution = h('div', { class: 'solution-box', hidden: true },
    h('h4', {}, 'Worked solution'), h('ol', {}, (problem.solution || []).map((s) => h('li', {}, rich(s)))),
    problem.calc ? h('p', { class: 'calc-line' }, 'On the calculator: ', h('code', {}, prettyCalc(problem.calc))) : null);
  let hintsShown = 0;
  const hints = problem.hints || [];
  const checkBtn = h('button', { class: 'primary', type: 'button', onclick: () => check() }, 'Check');
  const hintBtn = h('button', { class: 'secondary', type: 'button', onclick: () => hint() }, hints.length ? `Hint (1 of ${hints.length})` : 'Hint');
  const showBtn = h('button', { class: 'secondary', type: 'button', onclick: () => finish(false) }, 'Show me');
  const calc = problem.calculator ? calculator(inputs, problem.check === 'set') : null;
  const calcBtn = calc ? h('button', { class: 'secondary calc-toggle', type: 'button', 'aria-expanded': 'false', onclick: () => calc.toggle(calcBtn) }, 'Calculator') : null;
  const actions = h('div', { class: 'action-row' }, checkBtn, hints.length ? hintBtn : null, showBtn, calcBtn);
  const card = h('div', { class: 'blk st-problem' + (live ? ' pending' : ''), 'data-problem': problem.id },
    h('div', { class: 'eyebrow' }, 'Your turn'),
    h('div', { class: 'problem-prompt' }, rich(problem.prompt)),
    fields, actions, calc ? calc.el : null, hintBox, fb, solution);

  function hint() {
    if (hintsShown >= hints.length) return;
    const li = h('li', {}, rich(hints[hintsShown]));
    hintBox.append(li);
    hintBox.hidden = false;
    math(li);
    hintsShown++;
    hintBtn.textContent = hintsShown < hints.length ? `Hint (${hintsShown + 1} of ${hints.length})` : 'No more hints';
    hintBtn.disabled = hintsShown >= hints.length;
  }
  function check() {
    if (!card.classList.contains('pending')) return;
    const values = {};
    inputs.forEach((inp) => { values[inp.dataset.field] = inp.value; });
    const r = checkAnswer(problem, values);
    if (r.ok) { finish(true); return; }
    fb.hidden = false;
    fb.className = 'feedback bad';
    fb.replaceChildren(...rich(r.message));
    math(fb);
  }
  function finish(solved) {
    card.classList.remove('pending');
    card.classList.add(solved ? 'solved' : 'shown');
    const answers = answerText(problem);
    inputs.forEach((inp, i) => { if (!solved) inp.value = answers[i]; inp.disabled = true; });
    actions.hidden = true;
    if (calc) calc.el.hidden = true;
    fb.hidden = false;
    fb.className = 'feedback ' + (solved ? 'ok' : 'neutral');
    fb.textContent = solved ? 'Correct!' : 'Here’s how it works out.';
    solution.hidden = !(problem.solution && problem.solution.length);
    math(solution);
    if (live) ctx.release(token);
  }
  let token = null;
  if (live) {
    token = ctx.hold('Solve the problem to continue');
    requestAnimationFrame(() => inputs[0].focus({ preventScroll: true }));
  } else {
    const answers = answerText(problem);
    inputs.forEach((inp, i) => { inp.value = answers[i]; inp.disabled = true; });
    actions.hidden = true;
    solution.hidden = !(problem.solution && problem.solution.length);
  }
  return card;
}

// Problem: an in-story problem (see problemCard)
export const problem = {
  render: ({ step }, live, ctx) => ctx.add(problemCard(step, live, ctx))
};

// Application: an "Echoes today" card showing where the idea is used now, with an
// optional diagram and/or problem. Next waits for both.
export const application = {
  render({ step }, live, ctx) {
    const card = ctx.add(h('section', { class: 'blk st-app' },
      h('div', { class: 'app-field' }, step.field),
      h('h4', { class: 'app-title' }, step.title),
      h('p', {}, rich(step.text))));
    if (step.widget) card.append(mountWidget(h('div', { class: 'st-widget' }), step.widget.name, step.widget.params, live, ctx));
    if (step.problem) card.append(problemCard(step.problem, live, ctx));
    return card;
  }
};
