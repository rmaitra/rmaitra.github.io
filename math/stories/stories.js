// ============ Stories ============
// History-of-mathematics lessons (see STORIES.md). The lesson player follows the
// Italiano Studio pattern: a lesson is a list of steps, flattened into "beats";
// each press of Next reveals one beat at the bottom of the page. Problems,
// quick checks, widgets and dialogue turns hold Next until they are answered.
// Nothing here is scored: in-story problems are checked, never recorded.
//
// Data: lessons/index.json is the timeline (acts, strands, all 55 lessons; built
// ones have "built": true). Each built lesson's steps, characters and sources are
// in lessons/<id>.json, fetched when the lesson is opened.
//
// This file has the timeline home and the player loop. What each step type looks
// like and does is in blocks/; the interactive diagrams are in widgets/.
import { h, rich, math, Narration } from './dom.js';
import { BLOCKS } from './blocks/index.js';

// localStorage key for Stories progress: { lessons: { id: { pos, total, done } },
// lesson (the open one, or null), view ('time' | 'strand') }
const STORE_KEY = 'mathStudio.stories.v1';
// Act numbers
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

let index = null;              // lessons/index.json
const content = new Map();     // id → lesson file, once loaded
const loading = new Map();     // id → Promise of the lesson file
// The #storiesPane element, given by init()
let root = null;
// Functions from app.js, e.g. openPractice for the recap's "Practise this" buttons
let hooks = {};
// The saved progress (see STORE_KEY), loaded by init()
let state = null;
// Keyboard shortcuts for the open lesson (→/Space/Enter for Next, 1–9 for choices),
// or null on the home page
let keyHandler = null;

// ---------- persistence ----------
// Read saved progress, filling in defaults
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && typeof s === 'object') return { lessons: {}, lesson: null, view: 'time', ...s };
  } catch (e) { /* storage unavailable or corrupt */ }
  return { lessons: {}, lesson: null, view: 'time' };
}
// Write progress back (silently skipped if storage is unavailable)
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}
// pos = the last beat shown; total = the lesson's beat count (for the meter on the home page)
const progress = (id) => state.lessons[id] || { pos: 0, done: false };
// Update one lesson's saved progress
function setProgress(id, patch) {
  state.lessons[id] = { ...progress(id), ...patch };
  save();
}

// ---------- data ----------
// All 55 timeline entries in order
const lessons = () => index.lessons.slice().sort((a, b) => a.order - b.order);
// Whether a lesson exists yet (its timeline entry says "built": true)
const isBuilt = (l) => !!l.built;
// A timeline entry merged with its lesson file (which must be loaded)
const fullLesson = (l) => ({ ...l, ...content.get(l.id) });
// The Act a lesson belongs to
const actOf = (l) => index.acts.find((a) => a.id === l.act);
// …and its Roman numeral
const actNumber = (l) => ROMAN[index.acts.indexOf(actOf(l))];
// A strand id → its label ("algebra" → "Algebra")
const strandLabel = (id) => (index.strands.find((s) => s.id === id) || {}).label || id;

// Fetch lessons/<id>.json once, keep it in `content`. A failed fetch can be retried.
export function loadLesson(id) {
  if (!loading.has(id)) {
    const p = fetch(`lessons/${id}.json`).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then((json) => { content.set(id, json); return json; });
    p.catch(() => loading.delete(id)); // allow a retry
    loading.set(id, p);
  }
  return loading.get(id);
}

// One beat per press of Next. Most steps are one beat; a step type can split itself
// (derivations reveal a line per beat, dialogues pause at each of your turns).
export function lessonBeats(lesson) {
  const beats = [];
  for (const step of lesson.steps) {
    const block = BLOCKS[step.type];
    if (block && block.beats) beats.push(...block.beats(step));
    else beats.push({ kind: step.type, step });
  }
  beats.push({ kind: 'recap' });
  return beats;
}

// ---------- home: the timeline ----------
// The timeline home: the tagline, By time / By strand, a "Ready now" strip of built
// lessons, then every lesson by Act or by strand. Built lessons are buttons showing
// Start / Continue / Review with a progress meter; planned ones are greyed out.
function renderHome() {
  const all = lessons();
  const ready = all.filter(isBuilt).length;
  const view = state.view === 'strand' ? 'strand' : 'time';
  const pill = (id, label) => h('button', { class: 'pill' + (view === id ? ' active' : ''), onclick: () => { state.view = id; save(); render(); } }, label);

  root.append(
    h('header', { class: 'st-home-head' },
      h('h2', { class: 'st-tagline' }, 'A finite journey through infinite ideas.'),
      h('p', { class: 'st-intro' }, 'Mathematics and physics, told through the people who worked them out. Each lesson puts you in a real time and place, has you solve the problem they faced, then shows where the same idea is used today.'),
      h('div', { class: 'st-home-bar' },
        h('div', { class: 'pills' }, pill('time', 'By time'), pill('strand', 'By strand')),
        h('span', { class: 'st-count' }, `${ready} of ${all.length} lessons ready · the rest are planned`))));

  const card = (l) => {
    const built = isBuilt(l);
    const p = progress(l.id);
    const started = built && !p.done && p.pos > 0;
    const status = !built ? 'Coming later' : p.done ? 'Review ✓' : started ? 'Continue' : 'Start';
    const body = [
      h('span', { class: 'tl-year' }, l.year),
      h('span', { class: 'tl-body' },
        h('span', { class: 'tl-title' }, h('span', { class: 'tl-num' }, `${l.order}.`), ' ', l.title),
        h('span', { class: 'tl-meta' }, [l.place, ...(l.people.length ? [l.people.join(', ')] : [])].join(' · ')),
        h('span', { class: 'tl-strands' }, l.strands.map((s) => h('span', { class: 'chip chip-' + s }, strandLabel(s)))),
        started && p.total ? h('span', { class: 'meter' }, h('span', { style: `width:${Math.round(100 * (p.pos + 1) / p.total)}%` })) : null),
      h('span', { class: 'tl-go' }, status)
    ];
    const cls = 'tl-card' + (built ? '' : ' locked') + (p.done ? ' done' : '') + (l.review ? ' review' : '');
    return h('li', { class: 'tl-item' }, built
      ? h('button', { class: cls, onclick: () => openLesson(l.id) }, body)
      : h('div', { class: cls, title: 'Planned. Not built yet.', 'aria-disabled': 'true' }, body));
  };

  const readyNow = all.filter(isBuilt);
  if (readyNow.length) {
    root.append(h('section', { class: 'tl-ready' },
      h('h3', { class: 'tl-act-head' }, 'Ready now', h('span', {}, 'grey lessons below are planned')),
      h('ol', { class: 'tl-list flat' }, readyNow.map(card))));
  }

  if (view === 'time') {
    for (const act of index.acts) {
      const items = all.filter((l) => l.act === act.id);
      root.append(h('section', { class: 'tl-act' },
        h('h3', { class: 'tl-act-head' }, `Act ${ROMAN[index.acts.indexOf(act)]} · ${act.title}`, h('span', {}, act.span)),
        h('ol', { class: 'tl-list' }, items.map(card))));
    }
  } else {
    for (const strand of index.strands) {
      const items = all.filter((l) => l.strands.includes(strand.id));
      if (!items.length) continue;
      root.append(h('section', { class: 'tl-act' },
        h('h3', { class: 'tl-act-head' }, strand.label, h('span', {}, `${items.length} lessons`)),
        h('ol', { class: 'tl-list' }, items.map(card))));
    }
  }
}

// ---------- lesson player ----------
// Open a lesson (from the timeline or a recap)
function openLesson(id) {
  state.lesson = id;
  save();
  render();
  window.scrollTo(0, 0);
}
// Back to the timeline
function closeLesson() {
  state.lesson = null;
  save();
  render();
  window.scrollTo(0, 0);
}

// The lesson player. Draws the header, then reveals beats into the lesson as Next
// is pressed: each beat's step type (blocks/) draws it, and can hold Next until a
// problem, question or diagram is finished. Saves the position after every beat; on
// reopening, earlier beats are redrawn already answered and the current one live.
// Also handles keyboard shortcuts, scrolling to reading height and read-aloud.
function renderLesson(meta) {
  const narr = Narration();
  const lesson = fullLesson(meta);
  const beats = lessonBeats(lesson);
  const last = beats.length - 1;
  let pos = -1;
  // Next is held while anything on screen is still waiting (a problem, a question, a
  // diagram). Each hold returns a token; Next frees up once every token is released.
  let holds = [];
  let choose = null; // answers the open multiple-choice question by index (keys 1–9)

  const flow = h('div', { class: 'lesson-flow' });
  const nextBtn = h('button', { class: 'primary st-next', onclick: () => advance() }, 'Next');
  const fill = h('span');
  const counter = h('span', { class: 'st-counter' });
  // Narration: with a narrator chosen, each newly revealed beat is read aloud, and
  // the listen button replays (or stops) the current one.
  let posEl = null;
  const listenBtn = h('button', { class: 'secondary st-listen', type: 'button', 'aria-label': 'Read this step aloud', onclick: () => listen() });
  function listen() {
    if (narr.isPlaying()) narr.stop();
    else speak(posEl);
  }
  function speak(el) {
    narr.play(narr.beatText(beats[pos]), el, updateListen);
    updateListen();
  }
  function updateListen() {
    listenBtn.hidden = !narr || !narr.enabled();
    listenBtn.textContent = narr && narr.isPlaying() ? '■ Stop' : '▶ Listen';
  }
  const bar = h('div', { class: 'st-bar' }, h('span', { class: 'meter' }, fill), counter, narr ? listenBtn : null, nextBtn);

  root.append(
    h('div', { class: 'st-top' },
      h('button', { class: 'link-btn', onclick: closeLesson }, '← All stories'),
      h('div', { class: 'st-top-right' },
        narr ? narr.control(() => { updateListen(); if (narr.enabled() && posEl) speak(posEl); }) : null,
        h('button', { class: 'link-btn', onclick: () => { setProgress(lesson.id, { pos: 0 }); render(); window.scrollTo(0, 0); } }, 'restart'))),
    h('header', { class: 'st-head' },
      h('div', { class: 'eyebrow' }, `Act ${actNumber(lesson)} · Lesson ${lesson.order} · ${lesson.year} · ${lesson.place}`),
      h('h2', {}, lesson.title),
      lesson.subtitle ? h('p', { class: 'st-subtitle' }, lesson.subtitle) : null,
      h('div', { class: 'st-role' }, 'You are ', h('strong', {}, lesson.role), '.'),
      h('div', { class: 'goals-label' }, 'By the end you’ll be able to:'),
      h('ul', { class: 'goals' }, lesson.goals.map((g) => h('li', {}, rich(g))))),
    flow, bar);
  math(root);

  keyHandler = (e) => {
    const n = Number(e.key);
    const t = e.target.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA') return;
    if (choose && n >= 1 && n <= 9) { choose(n - 1); return; }
    if (e.key === 'ArrowRight' || ((e.key === ' ' || e.key === 'Enter') && t !== 'BUTTON' && t !== 'A')) {
      e.preventDefault();
      advance();
    }
  };

  function advance() {
    if (holds.length || pos >= last) return;
    reveal(pos + 1, true, true);
  }
  // `fresh` is a beat revealed by Next (read aloud if narrating), not one restored
  // on reopening the lesson.
  function reveal(i, live, fresh) {
    pos = i;
    holds = [];
    choose = null;
    const el = renderBeat(beats[i], live);
    // A dialogue thread or derivation grows across beats, so render math in the whole block
    const block = flow.lastElementChild || flow;
    math(block);
    // Beats restored on reopening appear at once; only newly revealed ones animate in
    if (!live && block !== flow) [block, ...block.querySelectorAll('*')].forEach((n) => n.classList.add('no-anim'));
    setProgress(lesson.id, i === last ? { pos, total: beats.length, done: true } : { pos, total: beats.length });
    updateBar();
    if (live && el) bringIntoView(el, true);
    posEl = el;
    if (narr) {
      if (fresh && narr.enabled()) speak(el);
      else narr.stop();
    }
    return el;
  }
  function hold(reason) {
    const token = { reason };
    holds.push(token);
    updateBar();
    return token;
  }
  function release(token) {
    holds = holds.filter((x) => x !== token);
    updateBar();
    if (holds.length) return;
    choose = null;
    nextBtn.focus({ preventScroll: true });
  }
  function updateBar() {
    fill.style.width = `${Math.round(100 * (pos + 1) / beats.length)}%`;
    counter.textContent = `${pos + 1} / ${beats.length}`;
    nextBtn.disabled = holds.length > 0;
    nextBtn.textContent = holds.length ? holds[0].reason : 'Next';
    bar.hidden = pos >= last;
    flow.classList.toggle('finished', pos >= last);
  }

  // Put a newly revealed step at reading height, about a third of the way down the
  // screen, instead of at the bottom edge. A step too tall to fit there (a picture,
  // a diagram, a problem) gets its top near the top of the screen instead, so it's
  // never cut off at the start. The spacer below the lesson (.lesson-flow) makes room
  // to scroll the last step up this far.
  function bringIntoView(el, smooth) {
    const r = el.getBoundingClientRect();
    const view = window.innerHeight;
    const room = view - bar.offsetHeight - view * 0.33;
    const anchor = r.height <= room ? 0.33 : 0.08;
    const top = window.scrollY + r.top - view * anchor;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, top), behavior: smooth && !still ? 'smooth' : 'auto' });
  }

  // What the step types in blocks/ can do (see blocks/index.js)
  const ctx = {
    lesson,
    add: (node) => flow.appendChild(node),
    hold,
    release,
    setChoose: (fn) => { choose = fn; },
    memo: new Map()
  };

  // Appends one beat to the page; returns the element to scroll to
  function renderBeat(beat, live) {
    if (beat.kind === 'recap') return ctx.add(renderRecap(lesson));
    const block = BLOCKS[beat.step.type];
    if (!block) return ctx.add(h('div', { class: 'blk' }, `(unknown step: ${beat.step.type})`));
    return block.render(beat, live, ctx);
  }

  // Resume where the learner left off: earlier beats render already answered,
  // the current one renders live so an open problem can still be answered.
  const start = Math.min(progress(lesson.id).pos, last);
  let lastEl = null;
  for (let i = 0; i <= start; i++) lastEl = reveal(i, i === start && i !== last);
  if (start > 0 && lastEl) requestAnimationFrame(() => bringIntoView(lastEl, false));
  updateListen();
}

// The final beat: notebook pages from the lesson, "Practise this" links into
// Practice, the sources, and a link to the next built lesson
function renderRecap(lesson) {
  const pages = lesson.steps.filter((s) => s.notebook).map((s) => s.notebook);
  const all = lessons();
  const nextBuilt = all.find((l) => l.order > lesson.order && isBuilt(l));
  const nextInLine = all.find((l) => l.order === lesson.order + 1);
  return h('section', { class: 'blk recap' },
    h('h3', { class: 'l-h' }, 'Lesson complete'),
    pages.length ? h('div', {},
      h('div', { class: 'list-title' }, 'Added to your notebook'),
      pages.map((p) => h('div', { class: 'notebook-page' }, h('div', { class: 'nb-title' }, p.title), h('div', {}, rich(p.text))))) : null,
    (lesson.practiceLinks || []).length ? h('div', { class: 'recap-block' },
      h('div', { class: 'list-title' }, 'Practise this'),
      h('div', { class: 'action-row' }, lesson.practiceLinks.map((p) => h('button', {
        class: 'secondary', type: 'button', onclick: () => hooks.openPractice && hooks.openPractice(p.subject, p.topic, p.type)
      }, `${p.label} →`)))) : null,
    h('div', { class: 'recap-block' },
      h('div', { class: 'list-title' }, 'Sources'),
      h('ul', { class: 'st-sources' }, (lesson.sources || []).map((s) => h('li', {},
        s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title) : s.title)))),
    h('div', { class: 'action-row' },
      nextBuilt ? h('button', { class: 'primary', type: 'button', onclick: () => openLesson(nextBuilt.id) }, `Next lesson: ${nextBuilt.title} →`) : null,
      h('button', { class: 'secondary', type: 'button', onclick: closeLesson }, 'All stories')),
    !nextBuilt && nextInLine ? h('p', { class: 'l-p muted' }, `Next on the timeline: “${nextInLine.title}” (${nextInLine.year}, ${nextInLine.place}), coming later.`) : null);
}

// ---------- mounting ----------
// Draw the home page or the open lesson. A lesson file that isn't loaded yet is
// fetched first ("Loading…" meanwhile). Called after every navigation.
export function render() {
  if (!root) return;
  const narr = Narration();
  if (narr) narr.stop();
  keyHandler = null;
  root.replaceChildren();
  if (!index) { root.append(h('p', { class: 'l-p muted' }, 'Loading stories…')); return; }
  const open = state.lesson && index.lessons.find((l) => l.id === state.lesson && isBuilt(l));
  if (!open) { renderHome(); return; }
  if (content.has(open.id)) { renderLesson(open); return; }
  // First visit to this lesson in this page: fetch its file, then draw it (unless the
  // learner has gone elsewhere meanwhile)
  root.append(h('p', { class: 'l-p muted' }, `Loading “${open.title}”…`));
  loadLesson(open.id).then(() => { if (state.lesson === open.id) render(); }, (e) => {
    if (state.lesson !== open.id) return;
    root.replaceChildren(
      h('p', { class: 'feedback bad' }, `Couldn't load this lesson (${e.message}).`),
      h('button', { class: 'secondary', type: 'button', onclick: closeLesson }, '← All stories'));
  });
}

// Called once by app.js: remember the pane and hooks, load progress, listen for
// keys, then fetch lessons/index.json and draw
export async function init(el, hookFns) {
  root = el;
  hooks = hookFns || {};
  state = load();
  document.addEventListener('keydown', (e) => {
    if (keyHandler && !root.hidden && !e.metaKey && !e.ctrlKey && !e.altKey) keyHandler(e);
  });
  render();
  try {
    const res = await fetch('lessons/index.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    index = await res.json();
  } catch (e) {
    root.replaceChildren(h('p', { class: 'feedback bad' }, `Couldn't load stories (${e.message}). This page needs to be served over http(s).`));
    return;
  }
  render();
}
