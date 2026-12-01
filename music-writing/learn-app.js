// learn-app.js — the Learning Engine page (learn.html): Unit 1 lessons and
// sight-reading practice, with a staff (notation-engine.js, strip mode)
// linked both ways to a piano keyboard (keyboard.js), a built-in synth
// (audio.js) and MIDI input (midi.js). Lesson content: theory/unit1.json.

(function () {
  const E = NotationEngine;
  const $ = (id) => document.getElementById(id);
  const IS_TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const COLOR = { current: '#1f6fd6', good: '#1e9e57', bad: '#d23c3c' };
  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  const els = {
    midiStatus: $('midiStatus'),
    midiBtn: $('midiBtn'),
    soundBtn: $('soundBtn'),
    labelsBtn: $('labelsBtn'),
    lessonSelect: $('lessonSelect'),
    lessonModeBtn: $('lessonModeBtn'),
    practiceModeBtn: $('practiceModeBtn'),
    lessonPanel: $('lessonPanel'),
    lessonTitle: $('lessonTitle'),
    stepCounter: $('stepCounter'),
    stepProgressBar: $('stepProgressBar'),
    stepText: $('stepText'),
    stepPrompt: $('stepPrompt'),
    choiceRow: $('choiceRow'),
    feedback: $('feedback'),
    backBtn: $('backBtn'),
    nextBtn: $('nextBtn'),
    practicePanel: $('practicePanel'),
    pClef: $('pClef'),
    pLedger: $('pLedger'),
    pAccidentals: $('pAccidentals'),
    pLength: $('pLength'),
    pExact: $('pExact'),
    sAccuracy: $('sAccuracy'),
    sStreak: $('sStreak'),
    sBest: $('sBest'),
    sSpeed: $('sSpeed'),
    practiceMsg: $('practiceMsg'),
    hintBtn: $('hintBtn'),
    newMelodyBtn: $('newMelodyBtn'),
    weakNotes: $('weakNotes'),
    staffCard: $('staffCard'),
    staffStage: $('staffStage'),
    staffHost: $('staffHost'),
    keyboardWrap: $('keyboardWrap'),
    octaveInfo: $('octaveInfo'),
  };

  // ---- small helpers ---------------------------------------------------------
  function loadJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v && typeof v === 'object' ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // storage full/blocked: progress just isn't remembered
    }
  }
  const midiOf = (key) => E.keyToMidi(key);
  const pretty = (key) => E.formatPitch(key); // "f#/4" -> "F♯4"
  const prettyLetter = (key) => pretty(key).replace(/-?\d+$/, ''); // "F♯"
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // `count` random items from `pool`, never the same one twice in a row.
  function randomSequence(pool, count) {
    const out = [];
    while (out.length < count) {
      const k = pick(pool);
      if (pool.length > 1 && k === out[out.length - 1]) continue;
      out.push(k);
    }
    return out;
  }

  // ---- state -----------------------------------------------------------------
  let unit = null;
  let mode = 'lesson';
  let lessonIndex = 0;
  let stepIndex = 0;
  let step = null; // current step definition
  let st = null; // current step's runtime state
  const progress = loadJSON('mw:learn:progress', { lessons: {}, current: 0 });
  const stats = loadJSON('mw:learn:stats', {}); // midi -> { seen, missed }
  let showLabels = !!loadJSON('mw:learn:prefs', {}).labels;

  // ---- keyboard + sound + input --------------------------------------------------
  const kb = PianoKeyboard.create(els.keyboardWrap, {
    low: 48,
    high: 84,
    onPress: (m, v) => noteOn(m, v),
    onRelease: (m) => noteOff(m),
  });

  function noteOn(midi, velocity) {
    Synth.noteOn(midi, velocity);
    kb.setDown(midi, true);
    if (mode === 'practice') practiceOnPlayed(midi);
    else lessonOnPlayed(midi);
  }
  function noteOff(midi) {
    Synth.noteOff(midi);
    kb.setDown(midi, false);
  }

  // Computer keyboard as a piano: A W S E D F T G Y H U J K O L P ; covers
  // C to the E above; Z / X shift the octave.
  const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 };
  let baseC = 60;
  const heldKeys = new Map(); // key -> midi (so release matches even after an octave shift)
  function showOctave() {
    els.octaveInfo.textContent = IS_TOUCH ? '' : 'Computer keys A–; play ' + pretty(E.midiToKey(baseC)) + '–' + pretty(E.midiToKey(baseC + 16)) + ' · Z / X change octave';
  }
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'x') {
      baseC = Math.max(24, Math.min(96, baseC + (k === 'z' ? -12 : 12)));
      showOctave();
      return;
    }
    if (!(k in KEYMAP) || e.repeat) return;
    e.preventDefault();
    const midi = baseC + KEYMAP[k];
    heldKeys.set(k, midi);
    noteOn(midi, 0.8);
    kb.scrollTo(midi);
  });
  document.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (!heldKeys.has(k)) return;
    noteOff(heldKeys.get(k));
    heldKeys.delete(k);
  });
  showOctave();

  // MIDI keyboard
  const midiHandlers = {
    onNoteOn: (m, v) => {
      noteOn(m, v);
      kb.scrollTo(m);
    },
    onNoteOff: (m) => noteOff(m),
    onStatus: (text, state) => {
      els.midiStatus.textContent = text;
      els.midiStatus.dataset.state = state;
      els.midiBtn.hidden = state === 'on';
    },
  };
  els.midiBtn.addEventListener('click', () => MidiInput.connect(midiHandlers));
  MidiInput.autoConnect(midiHandlers);
  if (!MidiInput.supported()) els.midiBtn.title = "This browser can't use MIDI keyboards (try Chrome or Edge).";

  els.soundBtn.addEventListener('click', () => {
    Synth.setMuted(!Synth.isMuted());
    els.soundBtn.textContent = Synth.isMuted() ? '🔇 Sound off' : '🔊 Sound on';
    els.soundBtn.setAttribute('aria-pressed', String(!Synth.isMuted()));
  });
  function applyLabels() {
    els.labelsBtn.classList.toggle('active', showLabels);
    els.labelsBtn.setAttribute('aria-pressed', String(showLabels));
    kb.setLabels(showLabels || !!(mode === 'lesson' && step && step.labels));
  }
  els.labelsBtn.addEventListener('click', () => {
    showLabels = !showLabels;
    saveJSON('mw:learn:prefs', { labels: showLabels });
    applyLabels();
  });

  // Fit the keyboard to a set of notes (plus a little room either side).
  function fitKeyboard(keys, fallbackLow, fallbackHigh) {
    const ms = keys.map(midiOf).filter((m) => m != null);
    let low = ms.length ? Math.min(...ms) : fallbackLow;
    let high = ms.length ? Math.max(...ms) : fallbackHigh;
    low = Math.min(low, fallbackLow);
    high = Math.max(high, fallbackHigh);
    kb.setRange(low - (low % 12), high + (12 - (high % 12)) % 12);
  }

  // ---- staff --------------------------------------------------------------------
  // A view: { clef: 'treble'|'bass'|'grand', notes: [keys] } or, for grand,
  // { treble: [...], bass: [...] } (simultaneous). colors: { index: color }.
  const overlay = ScoreOverlay.create(els.staffStage);
  let view = null;
  let rendered = null; // { result, scale, staffIdFor(i), clefFor(staffId) }

  function buildSong(v) {
    const grand = v.clef === 'grand';
    const staves = grand
      ? [{ id: 'rh', clef: 'treble', voiceCount: 1 }, { id: 'lh', clef: 'bass', voiceCount: 1 }]
      : [{ id: 's', clef: v.clef || 'treble', voiceCount: 1 }];
    const voices = {};
    staves.forEach((s) => (voices[s.id] = []));
    const staffOf = []; // note index -> staff id
    const ev = (type, k) => (type === 'space' ? { type: 'space', duration: 'q' } : { type: 'note', duration: 'q', keys: [k] });
    // One or two notes alone would sit right against the clef: lead in with
    // an invisible beat so short examples sit comfortably on the staff.
    const lead = (v.notes || []).length > 0 && (v.notes || []).length <= 2 ? 1 : 0;
    for (let i = 0; i < lead; i++) staves.forEach((s) => voices[s.id].push(ev('space')));
    if (grand && (v.treble || v.bass)) {
      (v.treble || []).forEach((k) => voices.rh.push(ev('note', k)));
      (v.bass || []).forEach((k) => voices.lh.push(ev('note', k)));
    } else {
      (v.notes || []).forEach((k, i) => {
        if (!grand) {
          voices.s.push(ev('note', k));
          staffOf[i] = 's';
        } else {
          const top = midiOf(k) >= 60;
          voices.rh.push(ev(top ? 'note' : 'space', k));
          voices.lh.push(ev(top ? 'space' : 'note', k));
          staffOf[i] = top ? 'rh' : 'lh';
        }
      });
    }
    const len = Math.max(4, ...Object.values(voices).map((a) => a.length));
    const measureStaves = {};
    staves.forEach((s) => (measureStaves[s.id] = { voices: [{ id: 'v1', notes: voices[s.id] }] }));
    return {
      song: {
        version: 2, id: 'learn', title: '', composer: '', key: 'C',
        timeSignature: { beats: len, beatUnit: 4 }, tempo: { bpm: 0, label: '' },
        staves, staveGroups: [{ id: 'g', staves: staves.map((s) => s.id), connector: grand ? 'brace' : 'none' }],
        sections: [], measures: [{ id: 'm', lyrics: '', lyricsStaff: staves[0].id, staves: measureStaves, chords: [] }],
      },
      staffOf,
      staves,
      lead,
    };
  }

  function renderStaff(v) {
    view = v;
    els.staffCard.hidden = !v;
    overlay.drawGhost(null);
    if (!v) {
      rendered = null;
      return;
    }
    const built = buildSong(v);
    const hostW = els.staffHost.clientWidth || 600;
    // Draw a little larger than VexFlow's default staff size.
    const logicalW = Math.max(280, Math.min(1000, hostW / 1.3));
    const noteColors = {};
    Object.entries(v.colors || {}).forEach(([i, c]) => {
      const sid = built.staffOf[i] || 's';
      noteColors['0:' + sid + ':v1:' + (+i + built.lead)] = c;
    });
    const result = E.render(built.song, els.staffHost, { strip: { width: logicalW, hideTimeSignature: true }, noteColors });
    const scale = hostW / logicalW;
    overlay.resize(hostW, result.pageHeight * scale, logicalW, result.pageHeight);
    rendered = { result, scale, built };
  }

  function rerenderStaff() {
    if (view) renderStaff(view);
  }
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rerenderStaff, 120);
  });

  // Staff region (hitRegion) that would show `key`: the clef's staff, or on a
  // grand staff the treble for middle C and up.
  function regionForKey(key) {
    if (!rendered) return null;
    const regions = rendered.result.hitRegions;
    if (regions.length === 1) return regions[0];
    return regions.find((r) => r.staffId === (midiOf(key) >= 60 ? 'rh' : 'lh')) || regions[0];
  }

  // Head x of the i-th note in the view.
  function noteX(i) {
    if (!rendered) return null;
    const sid = rendered.built.staffOf[i] || 's';
    const r = rendered.result.noteRegions.find((n) => n.staffId === sid && n.noteIndex === i + rendered.built.lead);
    return r ? r.headX : null;
  }

  // Faint note drawn by the overlay, e.g. "you played this".
  function showGhost(key, x, label, warn) {
    const region = regionForKey(key);
    if (!region || x == null) return overlay.drawGhost(null);
    const line = E.keyToStaffLine(key, region.clef);
    if (line < -7 || line > 11) return overlay.drawGhost(null); // too far off the staff to draw usefully
    const acc = (key.match(/^[a-g]([#b])/) || [])[1] || '';
    overlay.drawGhost({ x, y: region.stave.getYForLine(line), line, stave: region.stave, offsetY: 0, duration: 'q', accidental: acc, label, warn });
  }

  // Pointer on the staff -> snapped natural pitch (or null).
  function staffPointToKey(e) {
    if (!rendered) return null;
    const r = els.staffStage.getBoundingClientRect();
    const x = (e.clientX - r.left) / rendered.scale;
    const y = (e.clientY - r.top) / rendered.scale;
    const region = rendered.result.hitRegions.find((h) => x >= h.xStart && x <= h.xEnd && y >= h.yTop && y <= h.yBottom);
    if (!region) return null;
    const snap = E.snapToStaff(region.stave, region.clef, y);
    return { key: snap.pitch, x, region, snap };
  }

  // Hover: in explain/explore steps, light the key under the pointer (the
  // staff -> keyboard direction of the mirror); in place steps, preview.
  els.staffStage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const hit = staffPointToKey(e);
    kb.clearMarks('lit');
    if (mode === 'lesson' && step) applyStepHighlights();
    if (!hit) {
      if (!(st && st.ghostLocked)) overlay.drawGhost(null);
      return;
    }
    const canPeek = mode === 'lesson' && step && (step.type === 'explain' || step.type === 'explore');
    if (canPeek) {
      kb.mark(midiOf(hit.key), 'lit');
      overlay.drawGhost({ x: hit.x - 6, y: hit.snap.y, line: hit.snap.line, stave: hit.region.stave, offsetY: 0, duration: 'q', label: pretty(hit.key) });
    } else if (mode === 'lesson' && step && step.type === 'place' && !(st && st.ghostLocked)) {
      overlay.drawGhost({ x: hit.x - 6, y: hit.snap.y, line: hit.snap.line, stave: hit.region.stave, offsetY: 0, duration: 'q' });
    }
  });
  els.staffStage.addEventListener('pointerleave', () => {
    kb.clearMarks('lit');
    if (mode === 'lesson' && step) applyStepHighlights();
    if (!(st && st.ghostLocked)) overlay.drawGhost(null);
  });
  els.staffStage.addEventListener('pointerdown', (e) => {
    if (mode !== 'lesson' || !step || step.type !== 'place' || st.done) return;
    const hit = staffPointToKey(e);
    if (hit) placeAnswer(hit);
  });

  // ---- lessons ------------------------------------------------------------------
  function lesson() {
    return unit.lessons[lessonIndex];
  }

  function populateLessonSelect() {
    els.lessonSelect.innerHTML = '';
    unit.lessons.forEach((l, i) => {
      const o = document.createElement('option');
      o.value = i;
      const done = progress.lessons[l.id] && progress.lessons[l.id].done;
      o.textContent = (done ? '✓ ' : '') + l.id + '  ' + l.title;
      els.lessonSelect.appendChild(o);
    });
    els.lessonSelect.value = String(lessonIndex);
  }

  function saveProgress() {
    progress.current = lessonIndex;
    const p = progress.lessons[lesson().id] || {};
    p.step = stepIndex;
    progress.lessons[lesson().id] = p;
    saveJSON('mw:learn:progress', progress);
  }

  function openLesson(i, atStep) {
    lessonIndex = i;
    const p = progress.lessons[lesson().id];
    stepIndex = typeof atStep === 'number' ? atStep : p && !p.done ? Math.min(p.step || 0, lesson().steps.length - 1) : 0;
    populateLessonSelect();
    renderStep();
  }

  function setFeedback(text, kind) {
    els.feedback.textContent = text || '';
    els.feedback.className = 'feedback' + (kind ? ' ' + kind : '');
  }

  function stepDone(message) {
    st.done = true;
    els.nextBtn.disabled = false;
    if (message) setFeedback(message, 'good');
  }

  function applyStepHighlights() {
    (step.highlight || []).forEach((k) => kb.mark(midiOf(k), 'lit'));
    if (step.type === 'stepSize' && st && st.pair) st.pair.forEach((k) => kb.mark(midiOf(k), 'lit'));
    if (step.type === 'press' && step.guide && st && !st.done) kb.mark(midiOf(st.targets[st.i]), 'hint');
  }

  // Play `keys` one after another, colouring each note on the staff as it sounds.
  let demoTimers = [];
  function playDemo(keys) {
    demoTimers.forEach(clearTimeout);
    demoTimers = keys.map((k, i) =>
      setTimeout(() => {
        Synth.play(midiOf(k), 0.5);
        if (view && view.notes) renderStaff(Object.assign({}, view, { colors: { [i]: COLOR.current } }));
        if (i === keys.length - 1) demoTimers.push(setTimeout(() => view && renderStaff(Object.assign({}, view, { colors: {} })), 550));
      }, i * 520)
    );
  }

  function renderStep() {
    demoTimers.forEach(clearTimeout);
    const L = lesson();
    step = L.steps[stepIndex];
    st = { done: false, i: 0 };
    saveProgress();

    els.lessonTitle.textContent = 'Lesson ' + L.id + ' · ' + L.title;
    els.stepCounter.textContent = 'Step ' + (stepIndex + 1) + ' of ' + L.steps.length;
    els.stepProgressBar.style.width = ((stepIndex + 1) / L.steps.length) * 100 + '%';
    els.stepText.innerHTML = step.text || '';
    els.stepPrompt.hidden = true;
    els.choiceRow.hidden = true;
    els.choiceRow.innerHTML = '';
    setFeedback('');
    els.backBtn.disabled = stepIndex === 0 && lessonIndex === 0;
    els.nextBtn.textContent = stepIndex === L.steps.length - 1 ? (lessonIndex === unit.lessons.length - 1 ? 'Finish ✓' : 'Next lesson ▶') : 'Next ▶';
    els.nextBtn.disabled = true;

    kb.clearMarks();
    const [rlow, rhigh] = (L.range || ['c/3', 'c/6']).map(midiOf);
    kb.setRange(rlow, rhigh);
    applyLabels();
    overlay.drawGhost(null);

    const setup = STEP_TYPES[step.type] || STEP_TYPES.explain;
    setup();
    applyStepHighlights();
    const focusKeys = (step.highlight || []).concat(st.targets ? [st.targets[0]] : []);
    if (focusKeys.length) kb.scrollTo(midiOf(focusKeys[0]));
  }

  const STEP_TYPES = {
    explain() {
      renderStaff(step.staff ? { clef: step.staff.clef, notes: step.staff.notes, treble: step.staff.treble, bass: step.staff.bass } : null);
      stepDone();
      if (step.play && step.staff) {
        const keys = step.staff.notes && step.staff.notes.length ? step.staff.notes : (step.staff.treble || []).concat(step.staff.bass || []);
        playDemo(keys);
      }
    },

    press() {
      st.targets = step.notes || randomSequence(step.pool, step.count || 4);
      st.missed = false;
      const clef = step.clef || (step.staff && step.staff.clef) || 'treble';
      if (step.prompt === 'name' || step.prompt === 'text' || step.hideStaff) {
        renderStaff(null);
        if (step.prompt === 'name') {
          els.stepPrompt.hidden = false;
          els.stepPrompt.textContent = pretty(st.targets[0]);
        }
      } else {
        st.clef = clef;
        renderStaff({ clef, notes: st.targets, colors: { 0: COLOR.current } });
      }
    },

    name() {
      st.questions = step.notes || randomSequence(step.pool, step.count || 4);
      showNameQuestion();
    },

    place() {
      st.clef = (step.staff && step.staff.clef) || 'treble';
      renderStaff({ clef: st.clef, notes: [] });
      if (IS_TOUCH) setFeedback('Tap the staff.');
    },

    explore() {
      st.played = [];
      st.goalHits = new Set();
      st.mirror = !!(step.staff && step.staff.mirror);
      st.clef = (step.staff && step.staff.clef) || 'treble';
      renderStaff(st.mirror ? { clef: st.clef, notes: [] } : null);
      if (!step.goal) stepDone();
      else updateExploreGoal();
    },

    stepSize() {
      st.pairs = step.pairs.slice();
      showStepSizeQuestion();
    },
  };

  function showNameQuestion() {
    const key = st.questions[st.i];
    const clef = step.clef || 'treble';
    renderStaff({ clef, notes: [key] });
    els.choiceRow.hidden = false;
    els.choiceRow.innerHTML = '';
    els.stepCounter.textContent = 'Step ' + (stepIndex + 1) + ' of ' + lesson().steps.length + ' · question ' + (st.i + 1) + ' of ' + st.questions.length;
    let options;
    const letter = key[0].toUpperCase();
    if (step.choices === 'octave') {
      const oct = parseInt(key.split('/')[1], 10);
      const near = LETTERS[(LETTERS.indexOf(letter) + 1) % 7];
      options = shuffle([letter + oct, letter + (oct + 1), letter + (oct - 1), near + oct]);
    } else if (step.choices === 'accidentals') {
      const name = prettyLetter(key);
      const enh = prettyLetter(E.midiToKey(midiOf(key), !/b/.test(key.split('/')[0].slice(1))));
      const other = letter + (name.includes('♯') ? '♭' : '♯');
      options = shuffle(Array.from(new Set([name, enh, letter, other])));
    } else {
      options = LETTERS.slice();
    }
    const answer = step.choices === 'octave' ? pretty(key) : step.choices === 'accidentals' ? prettyLetter(key) : letter;
    options.forEach((opt) => {
      const b = document.createElement('button');
      b.textContent = opt;
      b.addEventListener('click', () => {
        if (st.done || b.classList.contains('wrong')) return;
        if (opt === answer) {
          b.classList.add('right');
          Synth.play(midiOf(key), 0.5);
          renderStaff({ clef, notes: [key], colors: { 0: COLOR.good } });
          setFeedback('Yes, ' + pretty(key) + '.', 'good');
          st.i++;
          if (st.i >= st.questions.length) stepDone('Yes, ' + pretty(key) + '. All done!');
          else setTimeout(showNameQuestion, 750);
        } else {
          b.classList.add('wrong');
          setFeedback('Not ' + opt + '. Try again.', 'bad');
        }
      });
      els.choiceRow.appendChild(b);
    });
    if (st.i > 0) setFeedback('');
  }

  function showStepSizeQuestion() {
    st.pair = st.pairs[st.i];
    kb.clearMarks('lit');
    applyStepHighlights();
    kb.scrollTo(midiOf(st.pair[0]));
    renderStaff({ clef: 'treble', notes: st.pair });
    els.choiceRow.hidden = false;
    els.choiceRow.innerHTML = '';
    const dist = Math.abs(midiOf(st.pair[1]) - midiOf(st.pair[0]));
    ['Half step', 'Whole step'].forEach((label, idx) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', () => {
        if (st.done || b.classList.contains('wrong')) return;
        if (dist === idx + 1) {
          b.classList.add('right');
          playDemo(st.pair);
          setFeedback(pretty(st.pair[0]) + ' to ' + pretty(st.pair[1]) + ' is a ' + label.toLowerCase() + '.', 'good');
          st.i++;
          if (st.i >= st.pairs.length) stepDone(pretty(st.pair[0]) + ' to ' + pretty(st.pair[1]) + ' is a ' + label.toLowerCase() + '. All done!');
          else setTimeout(showStepSizeQuestion, 1100);
        } else {
          b.classList.add('wrong');
          setFeedback('Count the keys: ' + (dist === 1 ? 'there is no key in between.' : 'there is one key in between.'), 'bad');
        }
      });
      els.choiceRow.appendChild(b);
    });
  }

  function placeAnswer(hit) {
    const want = step.answer;
    if (midiOf(hit.key) === midiOf(want)) {
      st.ghostLocked = true;
      overlay.drawGhost(null);
      renderStaff({ clef: st.clef, notes: [hit.key], colors: { 0: COLOR.good } });
      Synth.play(midiOf(hit.key), 0.5);
      kb.mark(midiOf(hit.key), 'lit');
      stepDone('Yes, that\'s ' + pretty(want) + '.');
    } else {
      renderStaff({ clef: st.clef, notes: [hit.key], colors: { 0: COLOR.bad } });
      Synth.play(midiOf(hit.key), 0.4);
      setFeedback('That spot is ' + pretty(hit.key) + '. Try again.', 'bad');
      st.ghostLocked = true;
      setTimeout(() => {
        if (st.done) return;
        st.ghostLocked = false;
        renderStaff({ clef: st.clef, notes: [] });
      }, 1100);
    }
  }

  function updateExploreGoal() {
    const g = step.goal;
    if (!g) return;
    let have;
    let need;
    if (g.pressAll) {
      need = g.pressAll.length;
      have = g.pressAll.filter((k) => st.goalHits.has(midiOf(k))).length;
    } else {
      need = g.count;
      have = st.goalHits.size;
    }
    if (have >= need) stepDone('Got it!');
    else setFeedback(have + ' of ' + need);
  }

  // A key was played while in lesson mode.
  function lessonOnPlayed(midi) {
    if (!step || !st) return;
    if (step.type === 'press' && !st.done) {
      const target = st.targets[st.i];
      if (midi === midiOf(target)) {
        kb.flash(midi, 'good');
        recordStat(midi, false);
        st.i++;
        overlay.drawGhost(null);
        if (st.i >= st.targets.length) {
          kb.clearMarks('hint');
          if (st.clef) renderStaff({ clef: st.clef, notes: st.targets, colors: allColors(st.targets.length, COLOR.good) });
          stepDone(st.targets.length > 1 ? 'All correct!' : 'Correct!');
          return;
        }
        setFeedback('');
        if (st.clef) {
          const colors = allColors(st.i, COLOR.good);
          colors[st.i] = COLOR.current;
          renderStaff({ clef: st.clef, notes: st.targets, colors });
        }
        if (step.prompt === 'name') els.stepPrompt.textContent = pretty(st.targets[st.i]);
        if (step.guide) {
          kb.clearMarks('hint');
          kb.mark(midiOf(st.targets[st.i]), 'hint');
        }
      } else {
        kb.flash(midi, 'bad');
        recordStat(midiOf(target), true);
        const played = E.midiToKey(midi, /b/.test(target.split('/')[0].slice(1)));
        const hint = midi < midiOf(target) ? 'too low' : 'too high';
        setFeedback('That was ' + pretty(played) + ', ' + hint + '. Try again.', 'bad');
        if (st.clef) showGhost(played, noteX(st.i) != null ? noteX(st.i) + 22 : null, 'You played ' + pretty(played), true);
      }
    } else if (step.type === 'explore') {
      const key = E.midiToKey(midi);
      if (st.mirror) {
        st.played = st.played.concat([key]).slice(-8);
        renderStaff({ clef: st.clef, notes: st.played, colors: { [st.played.length - 1]: COLOR.current } });
      }
      const g = step.goal;
      if (g && !st.done) {
        if (g.pressAll && g.pressAll.some((k) => midiOf(k) === midi)) st.goalHits.add(midi);
        if (g.pitchClass && key.split('/')[0] === g.pitchClass) st.goalHits.add(midi);
        updateExploreGoal();
      }
    } else if (step.type === 'explain' && !step.staff && !rendered) {
      // keyboard-only explain steps: nothing to mirror
    }
  }

  const allColors = (n, c) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, c]));

  els.nextBtn.addEventListener('click', () => {
    if (els.nextBtn.disabled) return;
    const L = lesson();
    if (stepIndex < L.steps.length - 1) {
      stepIndex++;
      renderStep();
      return;
    }
    progress.lessons[L.id] = { step: 0, done: true };
    saveJSON('mw:learn:progress', progress);
    if (lessonIndex < unit.lessons.length - 1) openLesson(lessonIndex + 1, 0);
    else {
      populateLessonSelect();
      setMode('practice');
    }
  });
  els.backBtn.addEventListener('click', () => {
    if (stepIndex > 0) {
      stepIndex--;
      renderStep();
    } else if (lessonIndex > 0) {
      openLesson(lessonIndex - 1, unit.lessons[lessonIndex - 1].steps.length - 1);
    }
  });
  els.lessonSelect.addEventListener('change', () => {
    openLesson(parseInt(els.lessonSelect.value, 10));
    if (mode !== 'lesson') setMode('lesson');
  });

  // ---- practice ------------------------------------------------------------------
  // Natural-note ranges per clef: inside the staff, or with up to two ledger
  // lines either side.
  const RANGES = {
    treble: { staff: ['e/4', 'f/5'], ledger: ['a/3', 'c/6'] },
    bass: { staff: ['g/2', 'a/3'], ledger: ['c/2', 'e/4'] },
  };
  const NATURALS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
  const CAN_SHARP = new Set(['c', 'd', 'f', 'g', 'a']);
  const CAN_FLAT = new Set(['d', 'e', 'g', 'a', 'b']);

  function naturalsBetween(lo, hi) {
    const out = [];
    for (let m = midiOf(lo); m <= midiOf(hi); m++) {
      const k = E.midiToKey(m);
      if (!k.includes('#')) out.push(k);
    }
    return out;
  }

  const P = {
    settings: Object.assign({ clef: 'treble', ledger: false, accidentals: false, length: 8, exact: true }, loadJSON('mw:learn:practice', {})),
    melody: [],
    clef: 'treble',
    i: 0,
    missedThis: false,
    startTime: 0,
    lastClef: 'bass',
    session: { notes: 0, firstTry: 0, streak: 0, best: 0, speed: null },
  };

  // Defaults follow the furthest lesson reached (until the learner changes them).
  function defaultPracticeSettings() {
    const reached = Math.max(lessonIndex, ...unit.lessons.map((l, i) => (progress.lessons[l.id] && progress.lessons[l.id].done ? i + 1 : 0)));
    const id = unit.lessons[Math.min(reached, unit.lessons.length - 1)].id;
    const n = parseFloat(id);
    return { clef: n >= 1.4 ? 'both' : 'treble', ledger: n >= 1.6, accidentals: n >= 1.9 };
  }

  function syncPracticeControls() {
    els.pClef.value = P.settings.clef;
    els.pLedger.checked = P.settings.ledger;
    els.pAccidentals.checked = P.settings.accidentals;
    els.pLength.value = String(P.settings.length);
    els.pExact.checked = P.settings.exact;
  }

  function readPracticeControls() {
    P.settings = {
      clef: els.pClef.value,
      ledger: els.pLedger.checked,
      accidentals: els.pAccidentals.checked,
      length: parseInt(els.pLength.value, 10),
      exact: els.pExact.checked,
      custom: true,
    };
    saveJSON('mw:learn:practice', P.settings);
    newMelody();
  }
  [els.pClef, els.pLedger, els.pAccidentals, els.pLength, els.pExact].forEach((c) => c.addEventListener('change', readPracticeControls));

  function missRate(midi) {
    const s = stats[midi];
    return s ? (s.missed + 0.5) / (s.seen + 2) : 0.25;
  }

  function recordStat(midi, missed) {
    const s = stats[midi] || (stats[midi] = { seen: 0, missed: 0 });
    if (missed) s.missed++;
    else s.seen++;
    saveJSON('mw:learn:stats', stats);
  }

  // A singable random melody: mostly steps, some skips, occasional leaps,
  // leaning toward notes the learner tends to miss.
  function makeMelody(pool, length, accidentals) {
    const n = pool.length;
    const weight = (i) => 1 + 3 * missRate(midiOf(pool[i]));
    let idx = Math.floor(n / 2 + (Math.random() - 0.5) * n * 0.5);
    const out = [];
    for (let k = 0; k < length; k++) {
      if (k > 0) {
        const r = Math.random();
        const moves = r < 0.6 ? [-1, 1] : r < 0.88 ? [-2, 2, -3, 3] : null;
        if (moves) {
          const options = moves.map((d) => idx + d).filter((j) => j >= 0 && j < n);
          const ws = options.map(weight);
          let t = Math.random() * ws.reduce((a, b) => a + b, 0);
          idx = options.find((_, j) => (t -= ws[j]) <= 0) ?? options[0];
        } else {
          const ws = pool.map((_, j) => weight(j));
          let t = Math.random() * ws.reduce((a, b) => a + b, 0);
          idx = pool.findIndex((_, j) => (t -= ws[j]) <= 0);
          if (idx < 0) idx = n - 1;
        }
      }
      let key = pool[idx];
      if (accidentals && Math.random() < 0.3) {
        const [l, o] = key.split('/');
        const opts = [];
        if (CAN_SHARP.has(l)) opts.push(l + '#/' + o);
        if (CAN_FLAT.has(l)) opts.push(l + 'b/' + o);
        if (opts.length) key = pick(opts);
      }
      // No note three times in a row.
      if (out.length >= 2 && out[out.length - 1] === key && out[out.length - 2] === key) {
        k--;
        continue;
      }
      out.push(key);
    }
    return out;
  }

  function newMelody() {
    const s = P.settings;
    P.clef = s.clef === 'both' ? (P.lastClef === 'treble' ? 'bass' : 'treble') : s.clef;
    P.lastClef = P.clef;
    const [lo, hi] = RANGES[P.clef][s.ledger ? 'ledger' : 'staff'];
    const pool = naturalsBetween(lo, hi);
    P.melody = makeMelody(pool, s.length, s.accidentals);
    P.i = 0;
    P.missedThis = false;
    P.startTime = 0;
    fitKeyboard(P.melody, P.clef === 'treble' ? 60 : 36, P.clef === 'treble' ? 84 : 60);
    kb.clearMarks();
    overlay.drawGhost(null);
    drawPractice();
    kb.scrollTo(midiOf(P.melody[0]));
    els.practiceMsg.textContent = 'Play the notes from left to right.';
    els.practiceMsg.className = 'feedback';
    showWeakNotes();
  }

  function drawPractice() {
    const colors = allColors(P.i, COLOR.good);
    if (P.i < P.melody.length) colors[P.i] = COLOR.current;
    renderStaff({ clef: P.clef, notes: P.melody, colors });
  }

  function sameNote(midi, key) {
    const t = midiOf(key);
    return P.settings.exact ? midi === t : ((midi - t) % 12 + 12) % 12 === 0;
  }

  function practiceOnPlayed(midi) {
    if (P.i >= P.melody.length) return;
    if (!P.startTime) P.startTime = performance.now();
    const target = P.melody[P.i];
    if (sameNote(midi, target)) {
      kb.flash(midi, 'good');
      kb.clearMarks('hint');
      overlay.drawGhost(null);
      recordStat(midiOf(target), false);
      P.session.notes++;
      if (!P.missedThis) {
        P.session.firstTry++;
        P.session.streak++;
        P.session.best = Math.max(P.session.best, P.session.streak);
      }
      P.missedThis = false;
      P.i++;
      drawPractice();
      if (P.i >= P.melody.length) {
        const secs = (performance.now() - P.startTime) / 1000;
        if (secs > 0.5 && P.melody.length > 1) P.session.speed = Math.round(((P.melody.length - 1) / secs) * 60);
        els.practiceMsg.textContent = 'Melody complete! Next one coming up…';
        els.practiceMsg.className = 'feedback good';
        setTimeout(newMelody, 1300);
      } else {
        kb.scrollTo(midiOf(P.melody[P.i]));
        els.practiceMsg.textContent = '';
      }
    } else {
      kb.flash(midi, 'bad');
      if (!P.missedThis) recordStat(midiOf(target), true);
      P.missedThis = true;
      P.session.streak = 0;
      const played = E.midiToKey(midi, /b/.test(target.split('/')[0].slice(1)));
      const x = noteX(P.i);
      showGhost(played, x != null ? x + 22 : null, 'You played ' + pretty(played), true);
      els.practiceMsg.textContent = 'That was ' + pretty(played) + '. Try again.';
      els.practiceMsg.className = 'feedback bad';
    }
    updateScore();
  }

  function updateScore() {
    const s = P.session;
    els.sAccuracy.textContent = s.notes ? Math.round((s.firstTry / s.notes) * 100) + '%' : '–';
    els.sStreak.textContent = s.streak;
    els.sBest.textContent = s.best;
    els.sSpeed.textContent = s.speed == null ? '–' : s.speed;
  }

  function showWeakNotes() {
    const weak = Object.entries(stats)
      .filter(([, s]) => s.seen + s.missed >= 4 && s.missed > 0)
      .sort((a, b) => missRate(+b[0]) - missRate(+a[0]))
      .slice(0, 4)
      .map(([m]) => pretty(E.midiToKey(+m)));
    els.weakNotes.textContent = weak.length ? 'Notes you miss most (they come up more often): ' + weak.join(', ') : '';
  }

  els.newMelodyBtn.addEventListener('click', newMelody);
  els.hintBtn.addEventListener('click', () => {
    if (P.i >= P.melody.length) return;
    const m = midiOf(P.melody[P.i]);
    P.missedThis = true; // a hinted note doesn't count as first try
    kb.mark(m, 'hint');
    kb.scrollTo(m);
    els.practiceMsg.textContent = 'This one is ' + pretty(P.melody[P.i]) + '.';
    els.practiceMsg.className = 'feedback';
  });

  // ---- modes ---------------------------------------------------------------------
  function setMode(m) {
    mode = m;
    els.lessonModeBtn.classList.toggle('active', m === 'lesson');
    els.practiceModeBtn.classList.toggle('active', m === 'practice');
    els.lessonModeBtn.setAttribute('aria-selected', String(m === 'lesson'));
    els.practiceModeBtn.setAttribute('aria-selected', String(m === 'practice'));
    els.lessonPanel.hidden = m !== 'lesson';
    els.practicePanel.hidden = m !== 'practice';
    demoTimers.forEach(clearTimeout);
    if (m === 'practice') {
      if (!P.settings.custom) Object.assign(P.settings, defaultPracticeSettings());
      syncPracticeControls();
      applyLabels();
      newMelody();
    } else {
      renderStep();
    }
  }
  els.lessonModeBtn.addEventListener('click', () => setMode('lesson'));
  els.practiceModeBtn.addEventListener('click', () => setMode('practice'));

  // ---- boot ---------------------------------------------------------------------
  fetch('theory/unit1.json')
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((data) => {
      unit = data;
      lessonIndex = Math.min(progress.current || 0, unit.lessons.length - 1);
      openLesson(lessonIndex);
      updateScore();
    })
    .catch(() => {
      els.stepText.textContent = "Couldn't load the lessons (theory/unit1.json). If you opened this page as a file, serve the folder over http instead (e.g. python3 -m http.server).";
    });
})();
