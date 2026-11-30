// ============ Kosmos: entry point ============
// index.html loads this module. It owns the tab row and decides which pane shows:
//   Stories    → stories/stories.js draws the timeline and the lesson player
//   a subject  → this file draws Learn (concepts, worked examples) and Practice
//                (generated problems from practice/, checked and scored here)
//   Code       → code/viewer.js, the source browser
// KaTeX, Highcharts and the shared pixel-art/narration scripts are globals loaded
// before it.
//
// Start-up: init() fetches each subject's Learn JSON, draws every view once, then
// hands the Stories pane to Stories.init(). Clicks on tabs call selectStories(),
// selectSubject() or selectCode(), which set state.view and call applyView().
import { SUBJECTS, SUBJECT_ORDER } from './practice/subjects.js';
import * as Stories from './stories/stories.js';
import * as CodeView from './code/viewer.js';

// ============ Data (fetched at startup) ============
// Learn content for every subject, as DATA[subject][topic] = { title, description, concepts }.
// Filled by init() from the JSON files named in practice/subjects.js.
let DATA = null;

// ============ Scratchpad quick-insert toolbar ============
// Buttons above the Practice scratchpad that type a variable or symbol at the cursor
const SCRATCH_VARS = ['x', 'y', 'z', 'i'];
// …and the symbols, in the order they appear
const SCRATCH_SYMBOLS = ['+', '−', '×', '÷', '(', ')', '^', '√', 'π', '²', '³', '='];

// ============ State ============
// view: 'stories' (the Stories tab), 'subject' (a subject's Learn/Practice) or 'code'
// (the Code tab). The view is remembered between visits; a #code… address always
// opens the Code tab.
const VIEW_KEY = 'mathStudio.view';
const CODE_HASH_KEY = 'mathStudio.codeHash'; // the last file viewed in the Code tab
// Which tab to open on arrival: a #code… address wins, then the view remembered
// from last time, else Stories.
function loadView() {
  if (location.hash.startsWith('#code')) return 'code';
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'subject' || v === 'code' ? v : 'stories';
  } catch (e) { return 'stories'; }
}

// Everything the subject views need to redraw themselves: which subject, topic,
// Learn/Practice mode and problem type are showing, the current generated problem,
// whether it has been scored yet, and its Highcharts chart (if any)
const state = {
  view: loadView(),
  subject: SUBJECT_ORDER[0],
  topic: SUBJECTS[SUBJECT_ORDER[0]].topicOrder[0],
  mode: 'learn',
  typeIndex: 0,
  problem: null,
  scored: false,
  chartInstance: null,
  chartRevealed: false
};

// ============ Scoring (localStorage) ============
// Practice scores are saved under this key as { topicKey: { correct, attempted } }.
// The name predates the Kosmos rename and is kept so existing scores survive.
const SCORE_KEY = 'algebraStudioScores_v1';
// The saved scores ({} if there are none or storage can't be read)
function loadScores() {
  try { return JSON.parse(localStorage.getItem(SCORE_KEY)) || {}; } catch (e) { return {}; }
}
// Write the scores back (silently skipped if storage is unavailable)
function saveScores(s) {
  try { localStorage.setItem(SCORE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}
// Count one checked answer for a topic and refresh the header. checkAnswer() calls
// this once per problem, so retrying after a wrong answer doesn't change the score.
function recordAttempt(topicKey, correct) {
  const scores = loadScores();
  if (!scores[topicKey]) scores[topicKey] = { correct: 0, attempted: 0 };
  scores[topicKey].attempted++;
  if (correct) scores[topicKey].correct++;
  saveScores(scores);
  renderScoreboard();
}
// The "N/M correct" total in the header, summed over every topic
function renderScoreboard() {
  const scores = loadScores();
  let correct = 0, attempted = 0;
  for (const k in scores) { correct += scores[k].correct; attempted += scores[k].attempted; }
  document.getElementById('scoreText').textContent = `${correct}/${attempted} correct`;
}
// The header's reset link: wipe all practice scores, after a confirm()
function resetScores() {
  if (confirm('Reset all practice scores? This cannot be undone.')) {
    localStorage.removeItem(SCORE_KEY);
    renderScoreboard();
  }
}

// ============ Rendering ============
// Escape text for innerHTML. The Learn and Practice views build HTML strings, so
// every piece of content passes through this first.
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Typeset every \( … \) inside an element with KaTeX's auto-render (a global).
// Does nothing if KaTeX didn't load: the raw text is still readable.
function renderMath(container) {
  if (typeof renderMathInElement !== 'function') return;
  try {
    renderMathInElement(container, {
      delimiters: [{ left: '\\(', right: '\\)', display: false }],
      throwOnError: false
    });
  } catch (e) { /* fail quietly, plain text is still readable */ }
}

// A generator's chart series → Highcharts options: lines without markers, scatter
// points with markers, and coordinate labels when there are only a few points.
function seriesForHighcharts(s) {
  const out = Object.assign({}, s);
  out.connectNulls = false;
  if (out.marker === undefined) out.marker = out.type === 'scatter' ? { enabled: true, radius: 5 } : { enabled: false };
  if (out.type === 'scatter' && out.dataLabels === undefined && out.data.length <= 4) {
    out.dataLabels = { enabled: true, format: '({point.x}, {point.y})', style: { fontSize: '10px' } };
  }
  return out;
}

// A dashed guide line (an asymptote, a directrix) in Highcharts form
function plotLineConfig(pl, color) {
  return { value: pl.value, color: color, dashStyle: 'Dash', width: 1, zIndex: 3, label: { text: pl.label || '', style: { color: color, fontSize: '10px' } } };
}

// Draw the current problem's chart, if it has one, into #chartContainer. Only the
// question's series are shown; the answer's (revealSeries and the reveal plot lines)
// wait for revealChartAnswer().
function renderProblemChart(p) {
  state.chartInstance = null;
  state.chartRevealed = false;
  if (!p.chart || typeof Highcharts === 'undefined') return;
  const c = p.chart;
  const xAxisOpts = { title: { text: c.xAxisTitle || null }, lineColor: '#333', gridLineColor: '#1e1e1e' };
  const yAxisOpts = { title: { text: c.yAxisTitle || null }, lineColor: '#333', gridLineColor: '#1e1e1e' };
  if (c.xRange) { xAxisOpts.min = c.xRange[0]; xAxisOpts.max = c.xRange[1]; }
  if (c.yRange) { yAxisOpts.min = c.yRange[0]; yAxisOpts.max = c.yRange[1]; }
  if (c.xPlotLines && c.xPlotLines.length) xAxisOpts.plotLines = c.xPlotLines.map(pl => plotLineConfig(pl, '#666'));
  if (c.yPlotLines && c.yPlotLines.length) yAxisOpts.plotLines = c.yPlotLines.map(pl => plotLineConfig(pl, '#666'));

  const chartOpts = { type: 'line' };
  if (c.aspectSquare) { chartOpts.width = 340; chartOpts.height = 340; } else { chartOpts.height = 260; }

  const totalSeriesCount = c.series.length + (c.revealSeries || []).length;

  state.chartInstance = Highcharts.chart('chartContainer', {
    chart: chartOpts,
    title: { text: undefined },
    xAxis: xAxisOpts,
    yAxis: yAxisOpts,
    legend: { enabled: totalSeriesCount > 1 },
    plotOptions: { series: { animation: false, enableMouseTracking: true } },
    series: c.series.map(seriesForHighcharts)
  });
}

// Add the answer's series and plot lines to the chart, once, when the solution shows
function revealChartAnswer(p) {
  if (!p.chart || !state.chartInstance || state.chartRevealed) return;
  state.chartRevealed = true;
  (p.chart.revealSeries || []).forEach(s => state.chartInstance.addSeries(seriesForHighcharts(s), false));
  if (p.chart.revealXPlotLines) p.chart.revealXPlotLines.forEach(pl => state.chartInstance.xAxis[0].addPlotLine(plotLineConfig(pl, '#ff6b6b')));
  if (p.chart.revealYPlotLines) p.chart.revealYPlotLines.forEach(pl => state.chartInstance.yAxis[0].addPlotLine(plotLineConfig(pl, '#ff6b6b')));
  const total = p.chart.series.length + (p.chart.revealSeries || []).length;
  if (total > 1) state.chartInstance.update({ legend: { enabled: true } }, false);
  state.chartInstance.redraw();
}

// The tab row: Stories, one tab per subject, then Code. Also names the browser tab.
function renderSubjectTabs() {
  const nav = document.getElementById('subjectTabs');
  nav.innerHTML = '';
  const stories = document.createElement('button');
  stories.className = 'subject-btn' + (state.view === 'stories' ? ' active' : '');
  stories.textContent = 'Stories';
  stories.onclick = selectStories;
  nav.appendChild(stories);
  SUBJECT_ORDER.forEach(key => {
    const btn = document.createElement('button');
    btn.className = 'subject-btn' + (state.view === 'subject' && key === state.subject ? ' active' : '');
    btn.textContent = SUBJECTS[key].label;
    btn.onclick = () => selectSubject(key);
    nav.appendChild(btn);
  });
  const code = document.createElement('button');
  code.className = 'subject-btn code-tab' + (state.view === 'code' ? ' active' : '');
  code.textContent = 'Code';
  code.title = 'Browse the source code of Kosmos';
  code.onclick = selectCode;
  nav.appendChild(code);
  // The header always reads "Kosmos · A Mathematical Voyage"; the browser tab names the view
  document.title = state.view === 'stories' ? 'Kosmos: A Mathematical Voyage'
    : state.view === 'code' ? 'Code · Kosmos' : `${SUBJECTS[state.subject].title} · Kosmos`;
}

// Shows the pane for state.view and hides the others. Opening the Code tab starts
// the viewer and shows the address in the hash (the last file viewed, or the
// overview); leaving it clears the hash.
function applyView() {
  const view = state.view;
  document.getElementById('topicNav').hidden = view !== 'subject';
  document.getElementById('subjectView').hidden = view !== 'subject';
  document.getElementById('storiesPane').hidden = view !== 'stories';
  document.getElementById('scoreboard').hidden = view !== 'subject';
  document.querySelector('main').hidden = view === 'code';
  document.getElementById('codePane').hidden = view !== 'code';
  if (view !== 'stories' && typeof Narration !== 'undefined') Narration.stop();
  try { localStorage.setItem(VIEW_KEY, view); } catch (e) { /* ignore */ }
  renderSubjectTabs();
  if (view === 'code') {
    CodeView.init(document.getElementById('codePane'));
    if (location.hash.startsWith('#code')) CodeView.route(location.hash);
    else {
      let last = null;
      try { last = localStorage.getItem(CODE_HASH_KEY); } catch (e) { /* ignore */ }
      location.hash = last || '#code'; // onHashChange routes it
    }
  } else if (location.hash.startsWith('#code')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
}

// The Code tab's address changed (a click inside it, Back/Forward, or a pasted link)
function onHashChange() {
  if (!location.hash.startsWith('#code')) {
    if (state.view === 'code') { state.view = 'stories'; applyView(); }
    return;
  }
  try { localStorage.setItem(CODE_HASH_KEY, location.hash); } catch (e) { /* ignore */ }
  if (state.view !== 'code') { state.view = 'code'; applyView(); }
  else CodeView.route(location.hash);
}

// Tab click: open the Code tab, or return to its overview if it's already open
function selectCode() {
  if (state.view === 'code') { location.hash = '#code'; return; }
  state.view = 'code';
  applyView();
}

// Tab click: back to the Stories pane (it keeps its own place: timeline or lesson)
function selectStories() {
  if (state.view === 'stories') return;
  state.view = 'stories';
  applyView();
  window.scrollTo(0, 0);
}

// Called from a Stories recap: open a subject's Practice tab on a given problem type
function openPractice(subject, topic, typeIndex) {
  selectSubject(subject);
  selectTopic(topic);
  setMode('practice');
  state.typeIndex = typeIndex || 0;
  renderPracticeShell();
  window.scrollTo(0, 0);
}

// Tab click: show a subject, starting at its first topic. Redraws the topic row,
// header, Learn pane and Practice shell for the new subject.
function selectSubject(key) {
  if (state.view !== 'subject') {
    state.view = 'subject';
    applyView();
  }
  if (key === state.subject) return;
  state.subject = key;
  state.topic = SUBJECTS[key].topicOrder[0];
  state.typeIndex = 0;
  renderSubjectTabs();
  renderTopicNav();
  renderTopicHeader();
  renderLearn();
  renderPracticeShell();
}

// The row of topic buttons for the current subject
function renderTopicNav() {
  const nav = document.getElementById('topicNav');
  nav.innerHTML = '';
  SUBJECTS[state.subject].topicOrder.forEach(key => {
    const btn = document.createElement('button');
    btn.className = 'topic-btn' + (key === state.topic ? ' active' : '');
    btn.textContent = DATA[state.subject][key].title;
    btn.onclick = () => selectTopic(key);
    nav.appendChild(btn);
  });
}

// Topic click: show that topic's Learn content and a new Practice problem of its
// first type
function selectTopic(key) {
  state.topic = key;
  state.typeIndex = 0;
  renderTopicNav();
  renderTopicHeader();
  renderLearn();
  renderPracticeShell();
}

// The topic's title and one-line description, above the Learn/Practice switch
function renderTopicHeader() {
  const topic = DATA[state.subject][state.topic];
  document.getElementById('topicHeader').innerHTML = `
    <h2>${escapeHtml(topic.title)}</h2>
    <p class="topic-desc">${escapeHtml(topic.description)}</p>
  `;
}

// Switch between the Learn and Practice panes: mode is 'learn' or 'practice'
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  document.getElementById('learnPane').hidden = mode !== 'learn';
  document.getElementById('practicePane').hidden = mode !== 'practice';
}

// The Learn pane: each concept with its explanation and worked examples (the steps
// fold away in a <details>)
function renderLearn() {
  const topic = DATA[state.subject][state.topic];
  const pane = document.getElementById('learnPane');
  let html = '';
  topic.concepts.forEach(concept => {
    html += `<div class="concept-card">
      <h3>${escapeHtml(concept.name)}</h3>
      <p class="concept-explanation">${escapeHtml(concept.explanation)}</p>`;
    concept.examples.forEach(ex => {
      html += `<div class="example">
        <p class="example-problem"><span class="tag">Problem</span> ${escapeHtml(ex.problem)}</p>
        <details>
          <summary>Show steps</summary>
          <ol>${ex.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
        </details>
        <p class="example-solution"><span class="tag tag-solution">Solution</span> ${escapeHtml(ex.solution)}</p>
      </div>`;
    });
    html += `</div>`;
  });
  pane.innerHTML = html;
  renderMath(pane);
}

// The Practice pane: one button per problem type in this topic, then a problem of
// the selected type
function renderPracticeShell() {
  const pane = document.getElementById('practicePane');
  const types = SUBJECTS[state.subject].typeMeta[state.topic];
  let typeBtns = types.map((t, i) =>
    `<button class="type-btn${i === state.typeIndex ? ' active' : ''}" data-idx="${i}">${escapeHtml(t.label)}</button>`
  ).join('');
  pane.innerHTML = `
    <div class="type-nav">${typeBtns}</div>
    <div id="problemArea"></div>
  `;
  pane.querySelectorAll('.type-btn').forEach(btn => {
    btn.onclick = () => {
      state.typeIndex = parseInt(btn.dataset.idx, 10);
      pane.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadProblem();
    };
  });
  loadProblem();
}

// Make a new problem of the selected type with its generator (practice/algebra.js
// or practice/arithmetic.js) and draw it. Each new problem can be scored once.
function loadProblem() {
  const gen = SUBJECTS[state.subject].generators[state.topic][state.typeIndex];
  state.problem = gen();
  state.scored = false;
  renderProblem();
}

// Draw the current problem: its prompt and chart, the scratchpad with its symbol
// toolbar, the answer fields, and the Check / Show Solution / New Problem buttons.
function renderProblem() {
  const p = state.problem;
  const area = document.getElementById('problemArea');
  const fieldsHtml = p.fields.map(f =>
    `<div class="field-row">
      <label>${escapeHtml(f.label)}</label>
      <input type="text" inputmode="${f.type === 'number' ? 'decimal' : 'text'}" data-field="${f.id}" autocomplete="off" spellcheck="false">
    </div>`
  ).join('');

  area.innerHTML = `
    <div class="problem-card">
      <div class="problem-type-label">${escapeHtml(SUBJECTS[state.subject].typeMeta[state.topic][state.typeIndex].label)}</div>
      <div class="problem-prompt">${escapeHtml(p.prompt)}</div>
      ${p.chart ? `<div id="chartContainer" class="chart-container"${p.chart.aspectSquare ? ' data-square="true"' : ''}></div>` : ''}
      <label class="scratch-label">Your work <span>(scratchpad — not graded, just for you)</span></label>
      <div class="scratch-toolbar" id="scratchToolbar">
        ${SCRATCH_VARS.map(v => `<button type="button" class="symbol-btn var-btn" data-insert="${v}">${v}</button>`).join('')}
        ${SCRATCH_SYMBOLS.map(s => `<button type="button" class="symbol-btn" data-insert="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}
      </div>
      <textarea id="scratchpad" rows="4" placeholder="Write out your steps here..."></textarea>
      <div class="answer-fields">${fieldsHtml}</div>
      <div class="action-row">
        <button id="checkBtn" class="primary">Check Answer</button>
        <button id="showSolBtn" class="secondary">Show Solution</button>
        <button id="newProblemBtn" class="secondary">New Problem</button>
      </div>
      <div class="feedback" id="feedback" hidden></div>
      <div class="solution-box" id="solutionBox" hidden>
        <h4>Worked Solution</h4>
        <ol id="solutionSteps"></ol>
        <p class="final-answer">Final answer: <strong id="finalAnswerText"></strong></p>
      </div>
    </div>
  `;

  document.getElementById('checkBtn').onclick = checkAnswer;
  document.getElementById('showSolBtn').onclick = showSolution;
  document.getElementById('newProblemBtn').onclick = loadProblem;
  area.querySelectorAll('.answer-fields input').forEach(inp => {
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
  });
  area.querySelectorAll('.symbol-btn').forEach(btn => {
    btn.addEventListener('click', () => insertAtCursor(document.getElementById('scratchpad'), btn.dataset.insert));
  });
  renderMath(document.querySelector('.problem-prompt'));
  renderProblemChart(p);
}

// Type `text` into a textarea at the cursor (used by the scratchpad toolbar)
function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
  const newPos = start + text.length;
  textarea.focus();
  textarea.setSelectionRange(newPos, newPos);
}

// The answer fields' current text, as { fieldId: text }
function collectValues() {
  const values = {};
  document.querySelectorAll('.answer-fields input').forEach(inp => {
    values[inp.dataset.field] = inp.value;
  });
  return values;
}

// Check button (or Enter in a field): run the problem's own check(values), show
// the verdict, score only the first attempt, and show the worked solution when right.
function checkAnswer() {
  const p = state.problem;
  const values = collectValues();
  const result = p.check(values);
  const fb = document.getElementById('feedback');
  fb.hidden = false;
  fb.textContent = result.message || (result.ok ? 'Correct!' : 'Not quite.');
  fb.className = 'feedback ' + (result.ok ? 'ok' : 'bad');

  if (!state.scored) {
    state.scored = true;
    recordAttempt(state.topic, result.ok);
  }
  if (result.ok) showSolution();
}

// Show the worked steps and the final answer, and reveal the answer on the chart
function showSolution() {
  const p = state.problem;
  const box = document.getElementById('solutionBox');
  box.hidden = false;
  document.getElementById('solutionSteps').innerHTML = p.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('');
  document.getElementById('finalAnswerText').innerHTML = escapeHtml(p.finalAnswer);
  renderMath(box);
  revealChartAnswer(p);
}

// ============ Init ============
// Start-up, on DOMContentLoaded: give Highcharts the dark theme, fetch each subject's
// Learn JSON, draw every view, start the Stories tab, and connect the mode buttons,
// the reset link and the Code tab's hash routing.
async function init() {
  if (typeof Highcharts !== 'undefined') {
    Highcharts.setOptions({
      chart: { backgroundColor: 'transparent', style: { fontFamily: "'Space Grotesk', sans-serif" } },
      credits: { enabled: false },
      accessibility: { enabled: false },
      title: { text: undefined },
      xAxis: { labels: { style: { color: '#aaaaaa' } }, title: { style: { color: '#aaaaaa' } } },
      yAxis: { labels: { style: { color: '#aaaaaa' } }, title: { style: { color: '#aaaaaa' } } },
      legend: { itemStyle: { color: '#aaaaaa' }, itemHoverStyle: { color: '#e0e0e0' } },
      tooltip: { backgroundColor: '#16181a', style: { color: '#e0e0e0' }, borderColor: '#1e1e1e' }
    });
  }
  DATA = {};
  try {
    for (const key of SUBJECT_ORDER) {
      const s = SUBJECTS[key];
      const res = await fetch(s.dataFile);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + s.dataFile);
      const json = await res.json();
      DATA[key] = json[s.dataKey];
    }
  } catch (e) {
    document.querySelector('main').innerHTML =
      '<p style="color:#ff6b6b;padding:2rem 0;">Couldn\'t load practice data (' + escapeHtml(e.message) + '). ' +
      'This page needs to be served over http(s) — try running a local server instead of opening the file directly.</p>';
    return;
  }
  renderSubjectTabs();
  renderTopicNav();
  renderTopicHeader();
  renderLearn();
  renderPracticeShell();
  renderScoreboard();
  applyView();
  Stories.init(document.getElementById('storiesPane'), { openPractice });
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.onclick = () => setMode(btn.dataset.mode);
  });
  document.getElementById('resetScoreLink').onclick = (e) => { e.preventDefault(); resetScores(); };
  window.addEventListener('hashchange', onHashChange);
}

document.addEventListener('DOMContentLoaded', init);
