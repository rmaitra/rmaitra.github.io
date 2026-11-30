// Validates the Stories lessons. Run from the repo root:  node math/tools/check-stories.mjs
//
// - lessons/index.json: every lesson has a unique id and order 1..N, a known act and
//   known strands; lessons marked "built" have a lessons/<id>.json and vice versa
// - every lesson file has goals, sources and a role, and its "id" matches its name
// - every step type is one the player knows (stories/blocks/index.js)
// - every problem's own answer passes the real checker from stories/answers.js, and
//   every `mistakes` value fails it (so the targeted feedback can actually show)
// - quick-check answers are in range; dialogue speakers exist; each practice
//   turn has 2 hand-written wrong options
// - widgets and experiment apparatus exist in stories/widgets/; experiments have
//   columns and a source; quantity answers have units; practice links point at
//   real subjects/topics
// - KaTeX \( \) delimiters and *term* markers are balanced in every string
// - calculator problems have a `calc` line that the real calculator evaluates to the answer
// - code/files.json (the Code tab's file list) matches the files on disk
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
// The app's own modules touch no DOM at load time, so they load in Node as they are
import { checkAnswer, calcEval } from '../stories/answers.js';
import { BLOCKS } from '../stories/blocks/index.js';
import { WIDGETS } from '../stories/widgets/index.js';
import { SUBJECTS } from '../practice/subjects.js';
import { buildList, text as listText, OUT as CODE_LIST } from './build-code-index.mjs';

// math/
const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
// math/lessons/
const lessonDir = join(dir, 'lessons');
// Read a JSON file from lessons/
const readJson = (file) => JSON.parse(readFileSync(join(lessonDir, file), 'utf8'));
// lessons/index.json, with each built lesson's file added as data.content[id]
const data = readJson('index.json');
// Every problem found; the script exits with code 1 if there are any
const errors = [];
// Record a problem with where it was found
const err = (where, msg) => errors.push(`${where}: ${msg}`);

// Lesson files: lessons/<id>.json for each built lesson
data.content = {};
// The lesson files present in lessons/ (all but index.json)
const files = readdirSync(lessonDir).filter((f) => f.endsWith('.json') && f !== 'index.json');
for (const f of files) {
  const id = f.replace(/\.json$/, '');
  try {
    const c = readJson(f);
    if (c.id !== id) err(`lessons/${f}`, `"id" is ${JSON.stringify(c.id)}, expected "${id}"`);
    data.content[id] = c;
  } catch (e) { err(`lessons/${f}`, `not valid JSON: ${e.message}`); }
}
for (const l of data.lessons) {
  if (l.built && !data.content[l.id]) err(`lesson ${l.order} (${l.id})`, `marked built but lessons/${l.id}.json is missing`);
  if (!l.built && data.content[l.id]) err(`lesson ${l.order} (${l.id})`, `lessons/${l.id}.json exists but the lesson isn't marked "built": true`);
}

// Kit part names from pixelart.js (a classic script shared with textbooks/; DOM-free at load time)
const artBox = { window: {} };
vm.runInNewContext(readFileSync(join(dir, 'pixelart.js'), 'utf8') + '\nwindow.PixelArt = PixelArt;', artBox);
// Picture parts pixelart.js knows, for checking picture layers
const kits = artBox.window.PixelArt.kits;

// Diagram names, from stories/widgets/index.js
const widgetNames = Object.keys(WIDGETS);
// Step type names, from stories/blocks/index.js
const stepTypes = Object.keys(BLOCKS);

// ---- lesson list ----
// Known Act and strand ids, and the lesson ids and orders seen so far
const acts = new Set(data.acts.map((a) => a.id));
const strands = new Set(data.strands.map((s) => s.id));
const ids = new Set();
const orders = data.lessons.map((l) => l.order).sort((a, b) => a - b);
orders.forEach((o, i) => { if (o !== i + 1) err('lessons', `orders are not 1..${orders.length} (found ${o} at position ${i + 1})`); });
for (const l of data.lessons) {
  const where = `lesson ${l.order} (${l.id})`;
  if (ids.has(l.id)) err(where, 'duplicate id');
  ids.add(l.id);
  if (!acts.has(l.act)) err(where, `unknown act ${l.act}`);
  for (const s of l.strands) if (!strands.has(s)) err(where, `unknown strand ${s}`);
  for (const k of ['year', 'place', 'title']) if (!l[k]) err(where, `missing ${k}`);
}

// ---- string checks ----
// A string's \( \) and *term* markers must be balanced
function checkString(where, s) {
  if (typeof s !== 'string') return;
  const open = (s.match(/\\\(/g) || []).length, close = (s.match(/\\\)/g) || []).length;
  if (open !== close) err(where, `unbalanced \\( \\) in "${s.slice(0, 60)}…"`);
  const outside = s.replace(/\\\(.*?\\\)/g, '');
  if ((outside.match(/\*/g) || []).length % 2) err(where, `unbalanced *term* markers in "${s.slice(0, 60)}…"`);
}
// Run checkString on every string inside a value
function walkStrings(where, v) {
  if (typeof v === 'string') checkString(where, v);
  else if (Array.isArray(v)) v.forEach((x) => walkStrings(where, x));
  else if (v && typeof v === 'object') for (const k in v) walkStrings(where, v[k]);
}

// ---- problems ----
// One problem: its own answer must pass the real checker, every `mistakes` value
// must fail with its message, it needs a worked solution, and a calculator problem's
// `calc` line must evaluate to the answer.
function checkProblem(where, p) {
  if (!p.id) err(where, 'problem without id');
  if (!Array.isArray(p.fields) || !p.fields.length) { err(where, 'problem without fields'); return; }
  if (!['number', 'set', 'quantity'].includes(p.check)) err(where, `unknown check "${p.check}"`);
  if (p.check === 'quantity') for (const f of p.fields) if (!f.unit) err(where, `quantity field "${f.id}" has no unit`);
  const field = p.fields[0].id;
  const asInput = (v) => (Array.isArray(v) ? v.join(', ') : String(v));
  const values = {};
  for (const f of p.fields) values[f.id] = asInput(p.answer[f.id]);
  const r = checkAnswer(p, values);
  if (!r.ok) err(where, `own answer is rejected: ${JSON.stringify(values)} → ${r.message}`);
  for (const m of p.mistakes || []) {
    const mv = { ...values, [field]: asInput(m.value) };
    const rm = checkAnswer(p, mv);
    if (rm.ok) err(where, `mistake value ${JSON.stringify(m.value)} is accepted as correct`);
    else if (rm.message !== m.say) err(where, `mistake value ${JSON.stringify(m.value)} doesn't trigger its feedback`);
  }
  if (!(p.solution || []).length) err(where, 'problem without a worked solution');
  // Calculator problems: the worked `calc` line must evaluate to the answer
  if (p.calculator) {
    if (!p.calc) err(where, 'calculator problem without a "calc" line');
    else if (p.check === 'set') err(where, 'calculator is only supported on number and quantity problems');
    else {
      try {
        const v = calcEval(p.calc, null);
        const want = p.answer[field], tol = p.tol != null ? p.tol : p.check === 'quantity' ? 0.01 : 1e-6;
        if (Math.abs(v - want) > tol * Math.max(1, Math.abs(want))) err(where, `calc "${p.calc}" gives ${v}, not ${want}`);
      } catch (e) { err(where, `calc "${p.calc}" doesn't parse: ${e.message}`); }
    }
  } else if (p.calc) err(where, '"calc" given but calculator is not switched on');
}

// ---- built lessons ----
for (const [id, c] of Object.entries(data.content || {})) {
  const where = `lessons/${id}.json`;
  if (!ids.has(id)) err(where, 'no lesson with this id in the lesson list');
  for (const k of ['role', 'goals', 'sources', 'steps']) if (!c[k] || (Array.isArray(c[k]) && !c[k].length)) err(where, `missing ${k}`);
  walkStrings(where, c);
  for (const p of c.practiceLinks || []) {
    const subject = SUBJECTS[p.subject];
    if (!subject) { err(where, `practice link to unknown subject ${p.subject}`); continue; }
    if (!subject.topicOrder.includes(p.topic)) err(where, `practice link to unknown topic ${p.topic}`);
    else if (!(p.type >= 0 && p.type < subject.generators[p.topic].length)) err(where, `practice link to unknown problem type ${p.type} in ${p.topic}`);
  }
  const problemIds = new Set();
  c.steps.forEach((s, i) => {
    const at = `${where} step ${i + 1} (${s.type})`;
    if (!stepTypes.includes(s.type)) err(at, `unknown step type "${s.type}" (known: ${stepTypes.join(', ')})`);
    const problems = s.type === 'problem' ? [s] : s.type === 'application' && s.problem ? [s.problem] : [];
    for (const p of problems) {
      if (problemIds.has(p.id)) err(at, `duplicate problem id ${p.id}`);
      problemIds.add(p.id);
      checkProblem(at, p);
    }
    if (s.type === 'check') {
      if (!(s.answer >= 0 && s.answer < s.options.length)) err(at, 'answer index out of range');
      if (!s.why) err(at, 'quick check without a "why"');
    }
    if (s.type === 'widget' && !widgetNames.includes(s.name)) err(at, `unknown widget ${s.name} (known: ${widgetNames.join(', ')})`);
    if (s.type === 'experiment') {
      if (!widgetNames.includes(s.apparatus)) err(at, `unknown apparatus ${s.apparatus} (known: ${widgetNames.join(', ')})`);
      if (!(s.columns || []).length) err(at, 'experiment without columns for its readings');
      if (!s.source) err(at, 'experiment without a "source" saying where the original is described');
      if (!s.title) err(at, 'experiment without a title');
    }
    if (s.type === 'dialogue') {
      for (const line of s.lines) {
        if (line.narration) continue;
        if (!s.speakers[line.s]) err(at, `undeclared speaker ${line.s}`);
        if (s.practice && line.s === s.practice && (!line.wrong || line.wrong.length !== 2)) err(at, `practice line needs 2 wrong options: "${line.text}"`);
      }
    }
    if (s.type === 'derive' && !(s.lines || []).length) err(at, 'empty derivation');
    const chars = c.characters || {};
    const pic = s.type === 'picture' ? s : s.type === 'scene' ? s.picture : null;
    if (pic) {
      for (const l of pic.layers || []) if (!kits.includes(l.kit)) err(at, `unknown picture kit "${l.kit}" (known: ${kits.join(', ')})`);
      for (const who of pic.cast || []) if (!chars[who.who]) err(at, `picture cast "${who.who}" is not in characters`);
      if (!pic.caption) err(at, 'picture without a caption');
    }
    if (s.type === 'person' && s.character && !chars[s.character]) err(at, `person character "${s.character}" is not in characters`);
    if (s.type === 'dialogue') for (const sp of Object.values(s.speakers)) if (sp.character && !chars[sp.character]) err(at, `speaker character "${sp.character}" is not in characters`);
    if (s.type === 'scene' && s.map) {
      const m = s.map;
      const lonLat = (p) => Array.isArray(p) && p.length === 2 && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
      if (!lonLat(m.center) || !(m.span > 0)) err(at, 'map needs center [lon, lat] and a positive span');
      if (m.from && (!lonLat(m.from.center) || !(m.from.span > 0))) err(at, 'map "from" needs center and span');
      const pts = [...(m.pins || []), ...(m.places || []), ...(m.labels || [])].map((x) => x.at)
        .concat(...(m.routes || []).map((r) => r.path || [r.from, r.to]));
      pts.forEach((p) => { if (!lonLat(p)) err(at, `bad map coordinate ${JSON.stringify(p)} (use [lon, lat])`); });
      if (!(m.pins || []).length) err(at, 'map without a pin');
      if (!m.caption) err(at, 'map without a caption');
    }
  });
}

// ---- the Code tab's file list ----
// The Code tab's file list as saved, compared with a fresh one
let codeList = '';
try { codeList = readFileSync(CODE_LIST, 'utf8'); } catch (e) { /* missing */ }
if (codeList !== listText(buildList())) err('code/files.json', 'out of date (a file was added, moved or deleted): run node math/tools/build-code-index.mjs');

// How many lessons are built, for the summary line
const built = Object.keys(data.content || {}).length;
if (errors.length) {
  console.error(errors.map((e) => '✗ ' + e).join('\n'));
  console.error(`\n${errors.length} problem(s) found.`);
  process.exit(1);
}
console.log(`✓ lessons OK: ${data.lessons.length} lessons listed, ${built} built.`);
