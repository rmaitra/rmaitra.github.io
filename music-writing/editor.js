// editor.js — UI state machine over a song JSON object: current tool,
// active staff+voice target, selection, pointer/keyboard handlers. Delegates
// all VexFlow work and model rules to notation-engine.js and all
// hover/selection drawing to score-overlay.js.

(function () {
  const E = NotationEngine;
  const DURATION_NAMES = { w: 'whole', h: 'half', q: 'quarter', 8: 'eighth', 16: 'sixteenth' };
  const DURATION_KEYS = { 1: 'w', 2: 'h', 3: 'q', 4: '8', 5: '16' };
  const PX_PER_STEP = 5; // half of VexFlow's 10px line spacing = one diatonic step
  const CONTAINER_PADDING = 40; // .staff-container's horizontal padding
  const REAL_SIZE_PX = 816; // a US Letter page's width at 100% (8.5in at 96 CSS px/in)

  const $ = (id) => document.getElementById(id);
  // Phones/tablets: no hover, coarse pointer. Switches the hint text, the
  // default zoom and shows the touch-only toolbar buttons (CSS does the same
  // test for those).
  const IS_TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const els = {
    newSongBtn: $('newSongBtn'),
    newSongPanel: $('newSongPanel'),
    cancelNewSong: $('cancelNewSong'),
    presetBtns: document.querySelectorAll('.preset-btn'),
    titleInput: $('titleInput'),
    composerInput: $('composerInput'),
    keySelect: $('keySelect'),
    beatsInput: $('beatsInput'),
    beatUnitSelect: $('beatUnitSelect'),
    tempoInput: $('tempoInput'),
    targetGroup: $('targetGroup'),
    targetSelect: $('targetSelect'),
    addVoiceBtn: $('addVoiceBtn'),
    durationBtns: document.querySelectorAll('.duration-buttons button'),
    dottedToggle: $('dottedToggle'),
    restToggle: $('restToggle'),
    accidentalBtns: document.querySelectorAll('.accidental-buttons button'),
    addMeasureBtn: $('addMeasureBtn'),
    deleteMeasureBtn: $('deleteMeasureBtn'),
    deleteLastNoteBtn: $('deleteLastNoteBtn'),
    staffContainer: $('staffContainer'),
    zoomSelect: $('zoomSelect'),
    chordModeBtn: $('chordModeBtn'),
    deleteNoteBtn: $('deleteNoteBtn'),
    saveStatus: $('saveStatus'),
    songsBtn: $('songsBtn'),
    importBtn: $('importBtn'),
    exportBtn: $('exportBtn'),
    importFile: $('importFile'),
    songsPanel: $('songsPanel'),
    closeSongsBtn: $('closeSongsBtn'),
    songList: $('songList'),
    toast: $('toast'),
    printBtn: $('printBtn'),
    hint: $('hint'),
  };

  // Score stage: VexFlow renders one .score-page per page into pagesHost; the
  // overlay <svg> is stacked over all of them at the same origin. Pages are
  // stacked with the engine's page gap at one uniform scale (`zoomScale`), so
  // a pointer maps into the engine's score space by dividing by that scale.
  const stage = document.createElement('div');
  stage.className = 'score-stage';
  const pagesHost = document.createElement('div');
  pagesHost.className = 'score-pages';
  stage.appendChild(pagesHost);
  els.staffContainer.appendChild(stage);
  const overlay = ScoreOverlay.create(stage);

  // ---- state ----------------------------------------------------------
  let song = E.createSong('piano'); // replaced at boot by the last-open saved song, if any
  let selectedMeasureIndex = 0;
  let activeStaffId = song.staves[0].id;
  let activeVoiceId = 'v1';
  let currentDuration = 'q';
  let isDotted = false;
  let isRest = false;
  // Accidental *mode* for new notes: 'key' follows the key signature,
  // 'n' forces natural, '#'/'b' force sharp/flat.
  let currentAccidental = 'key';
  let hitRegions = [];
  let noteRegions = [];
  let slots = [];
  let chordRegions = [];
  let chordItems = [];
  let chordEdit = null; // { measureIndex, beat } while the chord input is open
  // { measureIndex, staffId, voiceId, noteIndex, keyIndex } — keyIndex is the
  // focused chord tone (index into the note's keys[]) or null for the whole note.
  let selected = null;
  let drag = null; // { startY, origKeys, steps }
  let layout = null; // page geometry from the last render
  let zoomScale = 1; // CSS px per score-space unit
  let lastPointer = null; // { x, y, shiftKey } — to refresh hover after re-render / Shift press

  // ---- helpers ----------------------------------------------------------
  function staffDef(staffId) {
    return song.staves.find((s) => s.id === staffId);
  }

  function staffLabel(staffId) {
    const sd = staffDef(staffId);
    return sd.label || sd.id;
  }

  // Which voice a click on `staffId` writes into: keep the active voice if
  // that staff has it, else fall back to voice 1.
  function targetVoiceId(staffId) {
    const voiceNum = parseInt(activeVoiceId.slice(1), 10);
    return voiceNum <= staffDef(staffId).voiceCount ? activeVoiceId : 'v1';
  }

  function voiceData(measureIndex, staffId, voiceId) {
    return E.getVoice(song, measureIndex, staffId, voiceId);
  }

  function noteAtRef(ref) {
    if (!ref || !song.measures[ref.measureIndex]) return null;
    return voiceData(ref.measureIndex, ref.staffId, ref.voiceId).notes[ref.noteIndex] || null;
  }

  function selectedNote() {
    return noteAtRef(selected);
  }

  // Indices into note.keys that an edit applies to: the focused chord tone,
  // or every tone.
  function targetKeyIndices(note) {
    if (selected && typeof selected.keyIndex === 'number' && note.keys.length > 1) return [selected.keyIndex];
    return note.keys.map((_, i) => i);
  }

  function sameNote(a, b) {
    return !!(a && b) && a.measureIndex === b.measureIndex && a.staffId === b.staffId && a.voiceId === b.voiceId && a.noteIndex === b.noteIndex;
  }

  function regionFor(ref) {
    return noteRegions.find((r) => sameNote(r, ref)) || null;
  }

  function hitRegionFor(measureIndex, staffId) {
    return hitRegions.find((r) => r.measureIndex === measureIndex && r.staffId === staffId) || null;
  }

  function splitDuration(token) {
    return { base: token.replace(/d$/, ''), dotted: /d$/.test(token) };
  }

  function currentDurationToken() {
    return currentDuration + (isDotted ? 'd' : '');
  }

  // The accidental glyph a pitch needs against the key signature (ignoring
  // earlier accidentals in the bar): '#', 'b', 'n' or ''.
  function displayAccidental(pitch) {
    const m = pitch.match(/^([a-g])([#b]{0,2})\//);
    if (!m) return '';
    const inKey = E.keyAccidental(song.key, m[1]);
    if (m[2] === inKey) return '';
    return m[2] || 'n';
  }

  // Accidental mode that describes an existing pitch (for palette sync).
  function accidentalModeOf(pitch) {
    const m = pitch.match(/^([a-g])([#b]{0,2})\//);
    if (!m) return 'key';
    if (m[2] === E.keyAccidental(song.key, m[1])) return 'key';
    return m[2] || 'n';
  }

  function populateKeySelect() {
    els.keySelect.innerHTML = '';
    [['Major', E.MAJOR_KEYS, ' major'], ['Minor', E.MINOR_KEYS, ' minor']].forEach(([label, keys, suffix]) => {
      const og = document.createElement('optgroup');
      og.label = label;
      keys.forEach((k) => {
        const opt = document.createElement('option');
        opt.value = k;
        opt.textContent = k.replace(/m$/, '').replace('#', '♯').replace(/(.)b/, '$1♭') + suffix;
        og.appendChild(opt);
      });
      els.keySelect.appendChild(og);
    });
  }

  function populateTargetSelect() {
    const combos = [];
    song.staves.forEach((sd) => {
      for (let i = 1; i <= sd.voiceCount; i++) {
        combos.push({ staffId: sd.id, voiceId: 'v' + i, label: (sd.label || sd.id) + (sd.voiceCount > 1 ? ' — Voice ' + i : '') });
      }
    });
    els.targetGroup.hidden = combos.length <= 1;
    els.targetSelect.innerHTML = '';
    combos.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.staffId + '::' + c.voiceId;
      opt.textContent = c.label;
      if (c.staffId === activeStaffId && c.voiceId === activeVoiceId) opt.selected = true;
      els.targetSelect.appendChild(opt);
    });
    els.addVoiceBtn.textContent = '+ Voice to ' + staffLabel(activeStaffId);
    els.addVoiceBtn.disabled = staffDef(activeStaffId).voiceCount >= 4;
  }

  function syncMetadataUI() {
    els.titleInput.value = song.title;
    els.composerInput.value = song.composer;
    els.keySelect.value = song.key;
    els.beatsInput.value = song.timeSignature.beats;
    els.beatUnitSelect.value = String(song.timeSignature.beatUnit);
    els.tempoInput.value = song.tempo.bpm;
  }

  // Reflect the tool state (or the selected note's properties) in the palette.
  function syncPaletteUI() {
    els.durationBtns.forEach((b) => b.classList.toggle('active', b.dataset.dur === currentDuration));
    els.accidentalBtns.forEach((b) => b.classList.toggle('active', b.dataset.acc === currentAccidental));
    els.dottedToggle.checked = isDotted;
    els.restToggle.checked = isRest;
    els.deleteNoteBtn.disabled = !selectedNote();
  }

  if (IS_TOUCH) {
    els.hint.innerHTML =
      '<strong>Press and hold</strong> the staff, slide to the pitch you want, and lift to place the note (slide off the staff to cancel). Swipe to scroll, pinch to zoom.' +
      '<span class="keys">Tap a note to select it; press and hold a note to drag its pitch. Turn on <strong>Chord</strong> to add pitches to the selected note. Tap above the staff for chord symbols.</span>';
  }
  const DEFAULT_HINT = els.hint.innerHTML;
  function updateHint() {
    const note = selectedNote();
    if (!note) {
      els.hint.innerHTML = DEFAULT_HINT;
      return;
    }
    const { base, dotted } = splitDuration(note.duration);
    const focused = typeof selected.keyIndex === 'number' && note.keys.length > 1;
    let what;
    if (note.type === 'rest') what = 'rest';
    else if (focused) what = E.formatPitch(note.keys[selected.keyIndex]) + ' in chord ' + note.keys.map(E.formatPitch).join(' ');
    else what = note.keys.map(E.formatPitch).join(' + ');
    const where = staffLabel(selected.staffId) + (staffDef(selected.staffId).voiceCount > 1 ? ' voice ' + selected.voiceId.slice(1) : '');
    const chordKeys = note.keys.length > 1 ? ' · <kbd>Alt</kbd>+<kbd>↑</kbd><kbd>↓</kbd> pick chord tone' : '';
    els.hint.innerHTML =
      '<strong>Selected:</strong> ' + what + ' — ' + (dotted ? 'dotted ' : '') + DURATION_NAMES[base] +
      ' · ' + where + ', measure ' + (selected.measureIndex + 1) +
      '<span class="keys"><kbd>↑</kbd><kbd>↓</kbd> pitch (or drag) · <kbd>Ctrl</kbd>+<kbd>↑</kbd><kbd>↓</kbd> octave' + chordKeys +
      ' · <kbd>←</kbd><kbd>→</kbd> prev/next · <kbd>1</kbd>–<kbd>5</kbd> whole…16th · <kbd>.</kbd> dot · <kbd>#</kbd> <kbd>b</kbd> <kbd>n</kbd> accidental' +
      ' · <kbd>Shift</kbd>+click add pitch · <kbd>R</kbd> rest · <kbd>Del</kbd> delete · <kbd>Esc</kbd> deselect</span>';
  }

  // Size the pages and overlay for the current zoom. No re-render needed:
  // the page SVGs scale through their viewBox.
  // zoomMode: 'fit' (page width = available width) or a fraction of real
  // paper size (1 = 100%). Remembered per device.
  const ZOOM_KEY = 'mw:zoom';
  const ZOOM_MIN = 0.3;
  const ZOOM_MAX = 3;
  let zoomMode = 'fit';
  try {
    const stored = localStorage.getItem(ZOOM_KEY);
    if (stored === 'fit') zoomMode = 'fit';
    else if (stored && !isNaN(parseFloat(stored))) zoomMode = parseFloat(stored);
    else if (IS_TOUCH && window.innerWidth < 760) zoomMode = 1.25; // phones: big enough to touch
  } catch (e) {
    // storage blocked: keep the default
  }

  function setZoomMode(mode) {
    zoomMode = mode === 'fit' ? 'fit' : Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, mode));
    try {
      localStorage.setItem(ZOOM_KEY, String(zoomMode));
    } catch (e) {
      // non-essential
    }
    syncZoomSelect();
    applyZoom();
    positionChordInput();
  }

  // Show the zoom in the select; a pinch/wheel zoom between presets gets a
  // "custom" entry showing its percentage.
  function syncZoomSelect() {
    const sel = els.zoomSelect;
    let custom = sel.querySelector('option[value="custom"]');
    if (zoomMode === 'fit') {
      sel.value = 'fit';
      if (custom) custom.remove();
      return;
    }
    const preset = [...sel.options].find((o) => o.value !== 'fit' && o.value !== 'custom' && Math.abs(parseFloat(o.value) - zoomMode) < 0.005);
    if (preset) {
      sel.value = preset.value;
      if (custom) custom.remove();
      return;
    }
    if (!custom) {
      custom = document.createElement('option');
      custom.value = 'custom';
      sel.appendChild(custom);
    }
    custom.textContent = Math.round(zoomMode * 100) + '%';
    sel.value = 'custom';
  }

  // Zoom to `scale` (CSS px per score unit) keeping the score point under
  // (clientX, clientY) fixed on screen — for pinch and Ctrl/⌘+wheel.
  function zoomAt(scale, clientX, clientY) {
    if (!layout) return;
    const r = stage.getBoundingClientRect();
    const px = (clientX - r.left) / zoomScale;
    const py = (clientY - r.top) / zoomScale;
    setZoomMode((scale * layout.pageWidth) / REAL_SIZE_PX);
    const r2 = stage.getBoundingClientRect();
    els.staffContainer.scrollLeft += r2.left + px * zoomScale - clientX;
    window.scrollBy(0, r2.top + py * zoomScale - clientY);
  }

  function applyZoom() {
    if (!layout) return;
    const fitWidth = Math.max(200, els.staffContainer.clientWidth - CONTAINER_PADDING);
    zoomScale = zoomMode === 'fit' ? fitWidth / layout.pageWidth : (zoomMode * REAL_SIZE_PX) / layout.pageWidth;
    const w = layout.pageWidth * zoomScale;
    pagesHost.style.gap = layout.pageGap * zoomScale + 'px';
    pagesHost.querySelectorAll('.score-page').forEach((pg) => {
      pg.style.width = w + 'px';
      pg.style.height = layout.pageHeight * zoomScale + 'px';
    });
    stage.style.width = w + 'px';
    overlay.resize(w, layout.totalHeight * zoomScale, layout.pageWidth, layout.totalHeight);
  }

  function rerender() {
    if (selectedMeasureIndex >= song.measures.length) selectedMeasureIndex = song.measures.length - 1;
    const note = selectedNote();
    if (!note) clearSelection();
    else if (typeof selected.keyIndex === 'number' && (note.type === 'rest' || selected.keyIndex >= note.keys.length)) selected.keyIndex = null;
    const result = E.render(song, pagesHost, { selectedMeasureIndex, selectedNote: selected });
    hitRegions = result.hitRegions;
    noteRegions = result.noteRegions;
    slots = result.slots;
    chordRegions = result.chordRegions;
    chordItems = result.chordItems;
    layout = result;
    pagesHost.querySelectorAll('.score-page svg').forEach((svg, i) => (svg.id = 'mw-page-' + i));
    applyZoom();
    positionChordInput();
    overlay.setSelection(selectionBox());
    els.deleteMeasureBtn.disabled = song.measures.length <= 1;
    syncPaletteUI();
    updateHint();
    refreshHover();
    scheduleSave();
  }

  // Outline around the selected note, or just its focused chord tone.
  function selectionBox() {
    if (!selected) return null;
    const r = regionFor(selected);
    if (!r) return null;
    if (typeof selected.keyIndex === 'number' && r.ys.length > 1) {
      const y = r.ys[selected.keyIndex];
      return { x: r.headX, y: y - 5, w: r.headEndX - r.headX, h: 10 };
    }
    return r;
  }

  // Make `s` the song being edited, resetting all per-song editor state.
  function loadSong(s) {
    flushSave(); // never lose the last edits of the song being left
    closeChordEditor(false);
    song = s;
    activeStaffId = song.staves[0].id;
    activeVoiceId = 'v1';
    selectedMeasureIndex = 0;
    clearSelection();
    pristineJson = JSON.stringify(song);
    lastSavedJson = SongStore.has(song.id) ? pristineJson : null;
    SongStore.setLast(song.id);
    syncMetadataUI();
    populateTargetSelect();
    rerender();
    setSaveStatus(lastSavedJson ? 'Saved' : '');
  }

  function resetSong(preset) {
    loadSong(E.createSong(preset));
  }

  // ---- selection ------------------------------------------------------------
  // While a note is selected the palette mirrors (and edits) that note. The
  // entry tool the user had set up is stashed here and restored on deselect,
  // so inspecting a note never silently changes what the next click places.
  let savedTool = null;
  function saveTool() {
    if (!savedTool) savedTool = { currentDuration, isDotted, isRest, currentAccidental };
  }
  function restoreTool() {
    if (!savedTool) return;
    ({ currentDuration, isDotted, isRest, currentAccidental } = savedTool);
    savedTool = null;
  }

  function clearSelection() {
    selected = null;
    restoreTool();
  }

  function select(ref, keyIndex) {
    if (ref) saveTool();
    else restoreTool();
    selected = ref
      ? { measureIndex: ref.measureIndex, staffId: ref.staffId, voiceId: ref.voiceId, noteIndex: ref.noteIndex, keyIndex: typeof keyIndex === 'number' ? keyIndex : null }
      : null;
    if (selected) {
      selectedMeasureIndex = selected.measureIndex;
      activeStaffId = selected.staffId;
      activeVoiceId = selected.voiceId;
      populateTargetSelect();
      // Palette mirrors the selected note, so its buttons edit it in place.
      const note = selectedNote();
      const { base, dotted } = splitDuration(note.duration);
      currentDuration = base;
      isDotted = dotted;
      isRest = note.type === 'rest';
      if (!isRest) {
        const modes = targetKeyIndices(note).map((i) => accidentalModeOf(note.keys[i]));
        currentAccidental = modes.every((m) => m === modes[0]) ? modes[0] : 'key';
      }
    }
    rerender();
  }

  // Step through notes of one staff+voice in time order, crossing barlines.
  function neighbor(ref, dir) {
    let m = ref.measureIndex;
    let i = ref.noteIndex + dir;
    while (m >= 0 && m < song.measures.length) {
      const notes = voiceData(m, ref.staffId, ref.voiceId).notes;
      if (i >= 0 && i < notes.length) return { measureIndex: m, staffId: ref.staffId, voiceId: ref.voiceId, noteIndex: i };
      m += dir;
      if (m < 0 || m >= song.measures.length) break;
      i = dir > 0 ? 0 : voiceData(m, ref.staffId, ref.voiceId).notes.length - 1;
    }
    return null;
  }

  // Move focus to the next chord tone above (dir 1) or below (dir -1).
  function cycleChordTone(dir) {
    const note = selectedNote();
    if (!note || note.type === 'rest' || note.keys.length < 2) return;
    const order = note.keys.map((k, i) => i).sort((a, b) => E.pitchStep(note.keys[a]) - E.pitchStep(note.keys[b]));
    let pos;
    if (typeof selected.keyIndex !== 'number') pos = dir > 0 ? order.length - 1 : 0;
    else pos = Math.max(0, Math.min(order.length - 1, order.indexOf(selected.keyIndex) + dir));
    selected.keyIndex = order[pos];
    select(selected, selected.keyIndex);
  }

  function deleteSelected() {
    const ref = selected;
    const note = selectedNote();
    if (note.type === 'note' && typeof ref.keyIndex === 'number' && note.keys.length > 1) {
      note.keys.splice(ref.keyIndex, 1);
      ref.keyIndex = null;
      rerender();
      return;
    }
    const notes = voiceData(ref.measureIndex, ref.staffId, ref.voiceId).notes;
    notes.splice(ref.noteIndex, 1);
    // Prefer the note that slid into this slot, else the one before.
    if (notes[ref.noteIndex]) select(ref);
    else if (ref.noteIndex > 0) select(Object.assign({}, ref, { noteIndex: ref.noteIndex - 1 }));
    else {
      clearSelection();
      rerender();
    }
  }

  // Re-pitch the target chord tone(s) from `fromKeys` by `steps`. A tone
  // that would land on a pitch another tone already has stays put.
  function shiftedKeys(fromKeys, steps) {
    const note = selectedNote();
    const idx = targetKeyIndices(note);
    const out = fromKeys.slice();
    idx.forEach((i) => {
      const moved = E.stepPitch(fromKeys[i], steps, song.key);
      if (idx.length === 1 && out.some((k, j) => j !== i && k === moved)) return;
      out[i] = moved;
    });
    return out;
  }

  function moveSelectedPitch(steps) {
    const note = selectedNote();
    if (!note || note.type === 'rest') return;
    note.keys = shiftedKeys(note.keys, steps);
    rerender();
  }

  // ---- new song panel ----------------------------------------------------
  els.newSongBtn.addEventListener('click', () => {
    els.newSongPanel.hidden = false;
  });
  els.cancelNewSong.addEventListener('click', () => {
    els.newSongPanel.hidden = true;
  });
  els.presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      resetSong(btn.dataset.preset);
      els.newSongPanel.hidden = true;
    });
  });

  // ---- metadata bar -------------------------------------------------------
  // Title/composer/tempo are drawn on page 1, so typing re-renders (debounced).
  let metaTimer = null;
  function rerenderSoon() {
    clearTimeout(metaTimer);
    metaTimer = setTimeout(rerender, 150);
  }
  els.titleInput.addEventListener('input', () => {
    song.title = els.titleInput.value;
    rerenderSoon();
  });
  els.composerInput.addEventListener('input', () => {
    song.composer = els.composerInput.value;
    rerenderSoon();
  });
  // Changing the key keeps every note's pitch; notes outside the new key
  // simply gain accidentals when re-rendered.
  els.keySelect.addEventListener('change', () => {
    song.key = els.keySelect.value;
    rerender();
  });
  els.beatsInput.addEventListener('change', () => {
    song.timeSignature.beats = Math.max(1, Math.min(32, parseInt(els.beatsInput.value, 10) || 4));
    els.beatsInput.value = song.timeSignature.beats;
    rerender();
  });
  els.beatUnitSelect.addEventListener('change', () => {
    song.timeSignature.beatUnit = parseInt(els.beatUnitSelect.value, 10);
    rerender();
  });
  els.tempoInput.addEventListener('change', () => {
    song.tempo.bpm = Math.max(1, parseInt(els.tempoInput.value, 10) || 120);
    rerender();
  });

  // ---- staff/voice target -------------------------------------------------
  els.targetSelect.addEventListener('change', () => {
    const [staffId, voiceId] = els.targetSelect.value.split('::');
    activeStaffId = staffId;
    activeVoiceId = voiceId;
    populateTargetSelect();
  });
  els.addVoiceBtn.addEventListener('click', () => {
    E.addVoiceToStaff(song, activeStaffId);
    populateTargetSelect();
    rerender();
  });

  // ---- palette: duration / dotted / rest / accidental / chord ----------------
  // With a note selected these edit that note; otherwise they set the tool
  // used for the next placed note.
  function setDuration(dur) {
    currentDuration = dur;
    const note = selectedNote();
    if (note) note.duration = dur + (isDotted ? 'd' : '');
    rerender();
  }
  function setDotted(on) {
    isDotted = on;
    const note = selectedNote();
    if (note) note.duration = splitDuration(note.duration).base + (on ? 'd' : '');
    rerender();
  }
  function setRest(on) {
    isRest = on;
    const note = selectedNote();
    if (note) {
      note.type = on ? 'rest' : 'note';
      if (on) note.keys = [E.defaultRestKey(staffDef(selected.staffId).clef)];
    }
    rerender();
  }
  function setAccidentalMode(mode) {
    currentAccidental = mode;
    const note = selectedNote();
    if (note && note.type === 'note') {
      targetKeyIndices(note).forEach((i) => {
        note.keys[i] = E.setAccidental(note.keys[i], mode, song.key);
      });
    }
    rerender();
  }

  els.durationBtns.forEach((btn) => btn.addEventListener('click', () => setDuration(btn.dataset.dur)));
  els.dottedToggle.addEventListener('change', () => setDotted(els.dottedToggle.checked));
  els.restToggle.addEventListener('change', () => setRest(els.restToggle.checked));
  els.accidentalBtns.forEach((btn) => btn.addEventListener('click', () => setAccidentalMode(btn.dataset.acc)));

  // ---- measure controls -----------------------------------------------------
  els.addMeasureBtn.addEventListener('click', () => {
    E.addMeasure(song);
    selectedMeasureIndex = song.measures.length - 1;
    clearSelection();
    rerender();
  });
  els.deleteMeasureBtn.addEventListener('click', () => {
    if (E.deleteMeasure(song, selectedMeasureIndex)) {
      selectedMeasureIndex = Math.max(0, selectedMeasureIndex - 1);
      clearSelection();
      rerender();
    }
  });
  els.deleteLastNoteBtn.addEventListener('click', () => {
    voiceData(selectedMeasureIndex, activeStaffId, activeVoiceId).notes.pop();
    clearSelection();
    rerender();
  });

  // ---- pointer: hover ghost, select, drag, place -----------------------------
  // Coordinates are taken relative to the stage (whose origin is the score
  // SVG's origin), so container padding and scrolling don't skew the pitch.
  function stagePoint(e) {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoomScale, y: (e.clientY - r.top) / zoomScale, shiftKey: e.shiftKey };
  }

  function noteAt(pt) {
    const pad = 3;
    // Reverse so later-drawn (top-most) notes win where boxes overlap.
    for (let i = noteRegions.length - 1; i >= 0; i--) {
      const r = noteRegions[i];
      if (pt.x >= r.x - pad && pt.x <= r.x + r.w + pad && pt.y >= r.y - pad && pt.y <= r.y + r.h + pad) return r;
    }
    return null;
  }

  // The chord tone under the pointer (index into keys[]), or null when the
  // pointer is on the stem/elsewhere — which selects the whole chord.
  function keyIndexAt(region, pt) {
    if (region.isRest || region.ys.length < 2) return null;
    let best = null;
    let bestDist = 6;
    region.ys.forEach((y, i) => {
      const d = Math.abs(y - pt.y);
      if (d < bestDist && pt.x >= region.headX - 3 && pt.x <= region.headEndX + 3) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  // ---- chord symbols -----------------------------------------------------
  function chordItemAt(pt) {
    // If symbols overlap, prefer the one starting nearest to the left of the pointer.
    const hits = chordItems.filter((c) => pt.x >= c.x - 4 && pt.x <= c.x + c.w + 4 && pt.y >= c.y - 4 && pt.y <= c.y + c.h + 4);
    hits.sort((a, b) => (pt.x >= b.x ? b.x : -Infinity) - (pt.x >= a.x ? a.x : -Infinity));
    return hits[0] || null;
  }

  // The chord-entry band above a measure's top staff, snapped to the
  // nearest whole beat.
  function chordZoneAt(pt) {
    const region = chordRegions.find((r) => pt.x >= r.xStart && pt.x <= r.xEnd && pt.y >= r.yTop && pt.y <= r.yBottom);
    if (!region) return null;
    let beat = 0;
    region.beatXs.forEach((x, i) => {
      if (Math.abs(x - pt.x) < Math.abs(region.beatXs[beat] - pt.x)) beat = i;
    });
    return { region, beat };
  }

  const chordInput = document.createElement('input');
  chordInput.className = 'chord-input';
  chordInput.type = 'text';
  chordInput.spellcheck = false;
  chordInput.autocomplete = 'off';
  chordInput.setAttribute('aria-label', 'Chord symbol');
  chordInput.hidden = true;
  stage.appendChild(chordInput);

  function positionChordInput() {
    if (!chordEdit) return;
    const r = chordRegions.find((c) => c.measureIndex === chordEdit.measureIndex);
    if (!r) return closeChordEditor(false);
    const fontPx = 24 * zoomScale;
    chordInput.style.fontSize = fontPx + 'px';
    chordInput.style.left = (r.beatXs[chordEdit.beat] - 6) * zoomScale + 'px';
    chordInput.style.top = r.baseline * zoomScale - fontPx * 1.25 + 'px';
  }

  function openChordEditor(measureIndex, beat) {
    chordEdit = { measureIndex, beat };
    const existing = E.chordAt(song, measureIndex, beat);
    chordInput.value = existing ? existing.text : '';
    chordInput.hidden = false;
    positionChordInput();
    overlay.drawGhost(null);
    chordInput.focus();
    chordInput.select();
  }

  // Save (or discard) the input; an emptied chord is removed.
  function closeChordEditor(save) {
    if (!chordEdit) return;
    const edit = chordEdit;
    chordEdit = null;
    chordInput.hidden = true;
    if (save) E.setChord(song, edit.measureIndex, edit.beat, chordInput.value);
    rerender();
  }

  // Tab / Shift+Tab: save, then edit the next / previous beat, crossing
  // barlines (adding a measure past the end).
  function moveChordEditor(dir) {
    const { measureIndex, beat } = chordEdit;
    closeChordEditor(true);
    let m = measureIndex;
    let b = beat + dir;
    const beats = song.timeSignature.beats;
    if (b >= beats) {
      m += 1;
      b = 0;
    } else if (b < 0) {
      m -= 1;
      b = beats - 1;
    }
    if (m < 0) return;
    if (m >= song.measures.length) {
      E.addMeasure(song);
      rerender();
    }
    openChordEditor(m, b);
  }

  chordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') closeChordEditor(true);
    else if (e.key === 'Escape') closeChordEditor(false);
    else if (e.key === 'Tab') moveChordEditor(e.shiftKey ? -1 : 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  chordInput.addEventListener('blur', () => closeChordEditor(true));
  chordInput.addEventListener('pointerdown', (e) => e.stopPropagation());

  function regionAt(pt) {
    return hitRegions.find((r) => pt.x >= r.xStart && pt.x <= r.xEnd && pt.y >= r.yTop && pt.y <= r.yBottom) || null;
  }

  // The note a Shift+click in `region` adds a pitch to: the selected note if
  // it's in that measure+staff, else the last note of the target voice there.
  function chordTarget(region, shiftKey) {
    if (!shiftKey) return null;
    const sel = selectedNote();
    if (sel && sel.type === 'note' && selected.measureIndex === region.measureIndex && selected.staffId === region.staffId) return selected;
    const voiceId = targetVoiceId(region.staffId);
    const notes = voiceData(region.measureIndex, region.staffId, voiceId).notes;
    const last = notes[notes.length - 1];
    if (!last || last.type !== 'note') return null;
    return { measureIndex: region.measureIndex, staffId: region.staffId, voiceId, noteIndex: notes.length - 1 };
  }

  // Everything about what a click at `pt` in `region` would do, shared by the
  // hover ghost and the actual placement so they can never disagree.
  function plan(pt, region) {
    // Staves answer in their own page's coordinates (snap.y is page-local).
    const snap = E.snapToStaff(region.stave, region.clef, pt.y - region.offsetY);
    const pitch = E.applyAccidental(snap.pitch, currentAccidental, song.key);
    const chord = chordTarget(region, pt.shiftKey);
    if (chord) return { kind: 'chord', ref: chord, pitch, snap };

    const voiceId = targetVoiceId(region.staffId);
    const target = E.findTargetMeasure(song, region.measureIndex, region.staffId, voiceId);
    const capacity = E.measureCapacity(song);
    const remaining = target < song.measures.length ? E.remainingTicks(song, target, region.staffId, voiceId) : capacity;
    const ticks = E.durationTicks(currentDurationToken());
    return { kind: 'note', voiceId, target, pitch, snap, fits: ticks <= remaining, remaining };
  }

  function refreshHover() {
    const pt = lastPointer;
    if (!pt || drag) {
      overlay.drawGhost(null);
      overlay.setHover(null);
      return;
    }
    if (chordEdit) {
      overlay.drawGhost(null);
      overlay.setHover(null);
      return;
    }
    const chordItem = touchPlacing ? null : chordItemAt(pt);
    if (chordItem) {
      overlay.drawGhost(null);
      overlay.setHover(chordItem);
      stage.style.cursor = 'text';
      return;
    }
    ghostLabel = '';
    const hitNote = pt.shiftKey || touchPlacing ? null : noteAt(pt);
    if (!hitNote && !touchPlacing) {
      const cz = chordZoneAt(pt);
      if (cz) {
        overlay.setHover(null);
        overlay.drawChordGhost({ x: cz.region.beatXs[cz.beat], baseline: cz.region.baseline });
        stage.style.cursor = 'text';
        return;
      }
    }
    if (hitNote) {
      overlay.drawGhost(null);
      overlay.setHover(sameNote(hitNote, selected) ? null : hitNote);
      stage.style.cursor = 'pointer';
      return;
    }
    overlay.setHover(null);
    const region = regionAt(pt);
    // With a note selected, a plain click on empty staff only deselects, so
    // there's no placement to preview (Shift still previews a chord tone).
    if (!region || (selected && !pt.shiftKey)) {
      overlay.drawGhost(null);
      stage.style.cursor = '';
      return;
    }
    stage.style.cursor = 'crosshair';
    const p = plan(pt, region);
    const durName = (isDotted ? 'dotted ' : '') + DURATION_NAMES[currentDuration];

    if (p.kind === 'chord') {
      const r = regionFor(p.ref);
      overlay.drawGhost({
        x: r.headX, y: p.snap.y, line: p.snap.line, stave: region.stave, offsetY: region.offsetY,
        duration: noteAtRef(p.ref).duration.replace(/d$/, ''), chord: true,
        accidental: displayAccidental(p.pitch),
        label: touchPlacing ? '' : E.formatPitch(p.pitch) + ' (add to chord)',
      });
      ghostLabel = E.formatPitch(p.pitch) + ' (add to chord)';
      return;
    }

    // The note may land in a later measure (this one is full), possibly on
    // another line or page: draw the ghost on that measure's stave, same staff line.
    const targetRegion = hitRegionFor(p.target, region.staffId) || region;
    const stave = targetRegion.stave;
    const slot = slots.find((s) => s.measureIndex === p.target && s.staffId === region.staffId && s.voiceId === p.voiceId);
    const x = slot ? (slot.nextX !== null ? slot.nextX : slot.startX) : region.xEnd - 22;
    let label = isRest ? durName + ' rest' : E.formatPitch(p.pitch) + ' · ' + durName;
    if (p.target !== region.measureIndex) label += p.target < song.measures.length ? ' → m.' + (p.target + 1) : ' → new measure';
    if (!p.fits) label += ' — only ' + E.formatBeats(p.remaining, song) + ' left';
    overlay.drawGhost({
      x, y: stave.getYForLine(p.snap.line), line: p.snap.line, stave, offsetY: targetRegion.offsetY,
      duration: currentDuration, dotted: isDotted, isRest, warn: !p.fits,
      accidental: isRest ? '' : displayAccidental(p.pitch),
      label: touchPlacing ? '' : label, // on touch the label floats above the finger instead
    });
    ghostLabel = label;
  }

  function placeAt(pt, region) {
    const p = plan(pt, region);
    if (p.kind === 'chord') {
      const note = noteAtRef(p.ref);
      if (!note.keys.includes(p.pitch)) note.keys.push(p.pitch);
      // If the chord was the selection, focus the tone just added.
      if (sameNote(p.ref, selected)) selected.keyIndex = note.keys.indexOf(p.pitch);
      rerender();
      return;
    }
    activeStaffId = region.staffId;
    activeVoiceId = p.voiceId;
    populateTargetSelect();
    const event = isRest
      ? { type: 'rest', duration: currentDurationToken(), keys: [E.defaultRestKey(region.clef)] }
      : { type: 'note', duration: currentDurationToken(), keys: [p.pitch] };
    const placed = E.insertNote(song, region.measureIndex, region.staffId, p.voiceId, event);
    selectedMeasureIndex = placed.measureIndex;
    clearSelection();
    rerender();
  }

  // Space: a rest of the current duration at the end of the active voice.
  function insertRest() {
    const m = selected ? selected.measureIndex : selectedMeasureIndex;
    clearSelection(); // back to the entry tool's duration before inserting
    const clef = staffDef(activeStaffId).clef;
    const placed = E.insertNote(song, m, activeStaffId, activeVoiceId, { type: 'rest', duration: currentDurationToken(), keys: [E.defaultRestKey(clef)] });
    selectedMeasureIndex = placed.measureIndex;
    clearSelection();
    rerender();
  }

  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    lastPointer = stagePoint(e);
    if (drag) {
      const steps = Math.round((drag.startY - lastPointer.y) / PX_PER_STEP);
      if (steps !== drag.steps) {
        drag.steps = steps;
        selectedNote().keys = shiftedKeys(drag.origKeys, steps);
        rerender();
      }
      return;
    }
    refreshHover();
  });

  stage.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    lastPointer = null;
    refreshHover();
  });

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const pt = stagePoint(e);
    lastPointer = pt;
    const chordItem = chordItemAt(pt);
    const cz = chordItem ? null : !noteAt(pt) && chordZoneAt(pt);
    if (chordItem || cz) {
      e.preventDefault(); // keep focus for the chord input we're about to open
      if (selected) select(null);
      closeChordEditor(true); // save any chord already being edited
      openChordEditor(chordItem ? chordItem.measureIndex : cz.region.measureIndex, chordItem ? chordItem.beat : cz.beat);
      return;
    }
    if (chordEdit) closeChordEditor(true);
    // Shift+click always means "add a pitch", even on top of a note.
    const hitNote = pt.shiftKey ? null : noteAt(pt);
    if (hitNote) {
      select(hitNote, keyIndexAt(hitNote, pt));
      const note = selectedNote();
      if (note.type === 'note') {
        drag = { startY: pt.y, origKeys: note.keys.slice(), steps: 0 };
        stage.setPointerCapture(e.pointerId);
        refreshHover();
      }
      e.preventDefault();
      return;
    }
    const region = regionAt(pt);
    if (selected && !pt.shiftKey) select(null);
    else if (region) placeAt(pt, region);
  });

  function endDrag() {
    if (!drag) return;
    drag = null;
    refreshHover();
  }
  stage.addEventListener('pointerup', (e) => e.pointerType !== 'touch' && endDrag());
  stage.addEventListener('pointercancel', (e) => e.pointerType !== 'touch' && endDrag());

  // ---- touch: press-and-hold to place, swipe to scroll, pinch to zoom -------
  // One finger that moves before HOLD_MS is a scroll (left to the browser).
  // One that stays put for HOLD_MS starts a gesture we own: on empty staff,
  // a placement preview that follows the finger and places on lift; on a
  // note, a pitch drag. A short touch that doesn't move is a tap (select /
  // deselect / chord symbol). Two fingers pinch-zoom the score.
  const HOLD_MS = 250;
  const MOVE_SLOP = 8; // px a finger may wander before it counts as a scroll
  const LOUPE_RADIUS = 56; // CSS px
  const LOUPE_LIFT = 48; // CSS px between the finger and the loupe's edge
  const LOUPE_MAG = 2;
  let touch = null; // { mode: 'pending'|'scroll'|'place'|'move'|'pinch', ... }
  let touchPlacing = false;
  let ghostLabel = '';

  function touchPoint(t) {
    const r = stage.getBoundingClientRect();
    return { x: (t.clientX - r.left) / zoomScale, y: (t.clientY - r.top) / zoomScale, shiftKey: chordMode };
  }

  function buzz() {
    if (navigator.vibrate) navigator.vibrate(12);
  }

  // Preview at the finger, plus a magnifier and pitch label above it (the
  // finger itself hides the ghost note).
  function showTouchPreview(pt) {
    lastPointer = pt;
    refreshHover();
    const onStaff = !!regionAt(pt);
    const r = LOUPE_RADIUS / zoomScale;
    overlay.drawLoupe({
      fx: pt.x,
      fy: pt.y,
      cx: pt.x,
      cy: pt.y - (LOUPE_LIFT + LOUPE_RADIUS) / zoomScale,
      r,
      mag: LOUPE_MAG,
      pages: [...pagesHost.querySelectorAll('.score-page svg')].map((svg, i) => ({
        id: svg.id,
        offsetY: i * (layout.pageHeight + layout.pageGap),
        width: layout.pageWidth,
        height: layout.pageHeight,
      })),
      label: onStaff ? ghostLabel : 'Lift here to cancel',
      fontSize: 15 / zoomScale,
    });
  }

  function endTouchPreview() {
    touchPlacing = false;
    lastPointer = null;
    overlay.drawLoupe(null);
    refreshHover();
  }

  function beginHold() {
    if (!touch || touch.mode !== 'pending') return;
    const pt = touch.pt;
    const hitNote = chordMode ? null : noteAt(pt);
    if (hitNote) {
      touch.mode = 'move';
      select(hitNote, keyIndexAt(hitNote, pt));
      const note = selectedNote();
      if (note && note.type === 'note') drag = { startY: pt.y, origKeys: note.keys.slice(), steps: 0 };
      buzz();
      return;
    }
    if (!regionAt(pt)) {
      touch.mode = 'none'; // held somewhere that isn't staff: just let go
      return;
    }
    if (chordEdit) closeChordEditor(true);
    if (selected && !chordMode) select(null);
    touch.mode = 'place';
    touchPlacing = true;
    buzz();
    showTouchPreview(pt);
  }

  function handleTap(pt) {
    const chordItem = chordItemAt(pt);
    const hitNote = noteAt(pt);
    const cz = chordItem || hitNote ? null : chordZoneAt(pt);
    if (chordItem || cz) {
      if (selected) select(null);
      closeChordEditor(true);
      openChordEditor(chordItem ? chordItem.measureIndex : cz.region.measureIndex, chordItem ? chordItem.beat : cz.beat);
      return;
    }
    if (chordEdit) closeChordEditor(true);
    if (hitNote) select(hitNote, keyIndexAt(hitNote, pt));
    else if (selected) select(null);
  }

  function pinchInfo(e) {
    const [a, b] = [e.touches[0], e.touches[1]];
    return { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  }

  function cancelTouch() {
    if (!touch) return;
    clearTimeout(touch.timer);
    if (touch.mode === 'place') endTouchPreview();
    if (touch.mode === 'move') {
      drag = null;
      refreshHover();
    }
    touch = null;
  }

  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length >= 2) {
        cancelTouch();
        const info = pinchInfo(e);
        touch = { mode: 'pinch', dist0: info.dist, scale0: zoomScale };
        e.preventDefault();
        return;
      }
      cancelTouch();
      const t = e.touches[0];
      touch = { mode: 'pending', sx: t.clientX, sy: t.clientY, pt: touchPoint(t) };
      touch.timer = setTimeout(beginHold, HOLD_MS);
    },
    { passive: false }
  );

  stage.addEventListener(
    'touchmove',
    (e) => {
      if (!touch) return;
      if (touch.mode === 'pinch') {
        if (e.touches.length < 2) return;
        e.preventDefault();
        const info = pinchInfo(e);
        zoomAt((touch.scale0 * info.dist) / touch.dist0, info.x, info.y);
        return;
      }
      const t = e.touches[0];
      if (touch.mode === 'pending') {
        if (Math.hypot(t.clientX - touch.sx, t.clientY - touch.sy) > MOVE_SLOP) {
          clearTimeout(touch.timer);
          touch.mode = 'scroll'; // the browser scrolls; we stay out of it
        }
        return;
      }
      if (touch.mode === 'place') {
        e.preventDefault(); // we own this gesture: no scrolling
        touch.pt = touchPoint(t);
        showTouchPreview(touch.pt);
      } else if (touch.mode === 'move') {
        e.preventDefault();
        const pt = touchPoint(t);
        if (drag) {
          const steps = Math.round((drag.startY - pt.y) / PX_PER_STEP);
          if (steps !== drag.steps) {
            drag.steps = steps;
            selectedNote().keys = shiftedKeys(drag.origKeys, steps);
            rerender();
          }
        }
      }
    },
    { passive: false }
  );

  stage.addEventListener(
    'touchend',
    (e) => {
      if (!touch) return;
      if (touch.mode === 'pinch') {
        if (e.touches.length === 0) touch = null;
        return;
      }
      clearTimeout(touch.timer);
      const t = touch;
      touch = null;
      if (t.mode === 'pending') {
        e.preventDefault(); // no synthesized mouse click
        handleTap(t.pt);
      } else if (t.mode === 'place') {
        e.preventDefault();
        const region = regionAt(t.pt);
        endTouchPreview();
        if (region) placeAt(t.pt, region);
      } else if (t.mode === 'move') {
        e.preventDefault();
        drag = null;
        refreshHover();
      }
    },
    { passive: false }
  );
  stage.addEventListener('touchcancel', cancelTouch);

  // Touch-only toolbar: Chord stands in for Shift; Delete for the Delete key.
  let chordMode = false;
  els.chordModeBtn.addEventListener('click', () => {
    chordMode = !chordMode;
    els.chordModeBtn.classList.toggle('active', chordMode);
    els.chordModeBtn.setAttribute('aria-pressed', String(chordMode));
  });
  els.deleteNoteBtn.addEventListener('click', () => {
    if (selected) deleteSelected();
  });

  // ---- keyboard -------------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (!els.songsPanel.hidden) {
      if (e.key === 'Escape') closeSongsPanel();
      return; // the score's shortcuts are off while the song list is open
    }

    if (e.key === 'Shift') {
      if (lastPointer) {
        lastPointer.shiftKey = true;
        refreshHover();
      }
      return;
    }
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
      insertRest();
      e.preventDefault();
      return;
    }
    if (!selected) return;

    let handled = true;
    switch (e.key) {
      case 'Escape':
        if (typeof selected.keyIndex === 'number') select(selected, null);
        else select(null);
        break;
      case 'ArrowUp':
        if (e.altKey) cycleChordTone(1);
        else moveSelectedPitch(e.ctrlKey || e.metaKey ? 7 : 1);
        break;
      case 'ArrowDown':
        if (e.altKey) cycleChordTone(-1);
        else moveSelectedPitch(e.ctrlKey || e.metaKey ? -7 : -1);
        break;
      case 'ArrowLeft': { const n = neighbor(selected, -1); if (n) select(n); break; }
      case 'ArrowRight': { const n = neighbor(selected, 1); if (n) select(n); break; }
      case 'Delete':
      case 'Backspace': deleteSelected(); break;
      case '.': setDotted(!isDotted); break;
      case '#': setAccidentalMode('#'); break;
      case 'b': setAccidentalMode('b'); break;
      case 'n': setAccidentalMode('n'); break;
      case 'r':
      case 'R': setRest(!isRest); break;
      default:
        if (DURATION_KEYS[e.key] && !e.altKey && !e.ctrlKey && !e.metaKey) setDuration(DURATION_KEYS[e.key]);
        else handled = false;
    }
    if (handled) e.preventDefault();
  });

  document.addEventListener('keyup', (e) => {
    if (e.key === 'Shift' && lastPointer) {
      lastPointer.shiftKey = false;
      refreshHover();
    }
  });

  // Mouse clicks on toolbar buttons shouldn't leave them focused — otherwise
  // the next Space "presses" the button instead of adding a rest. Keyboard
  // (Tab) focus still works for accessibility.
  document.querySelectorAll('.toolbar button').forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));

  // The page layout is fixed; a window resize only changes "Fit width" zoom.
  window.addEventListener('resize', applyZoom);
  els.zoomSelect.addEventListener('change', () => {
    if (els.zoomSelect.value === 'custom') return;
    setZoomMode(els.zoomSelect.value === 'fit' ? 'fit' : parseFloat(els.zoomSelect.value));
    refreshHover();
  });

  // Ctrl/⌘ + wheel (and trackpad pinch, which browsers report the same way)
  // zooms around the cursor; the plain wheel keeps scrolling.
  els.staffContainer.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomAt(zoomScale * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
    },
    { passive: false }
  );

  // Print / PDF: the browser prints the .score-page sheets one per page
  // (see @media print). Re-render without selection highlights for it.
  els.printBtn.addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', () => {
    E.render(song, pagesHost, {});
    applyZoom();
  });
  window.addEventListener('afterprint', rerender);

  // ---- saving: autosave, song list, import/export ---------------------------
  // Every edit ends in rerender(), which schedules a debounced save. A song
  // that's never been edited isn't saved, so opening the app or creating a
  // song doesn't clutter the list with empty songs.
  const SAVE_DELAY = 500;
  let saveTimer = null;
  let pristineJson = null; // the song as created/loaded
  let lastSavedJson = null; // what's in storage now (null = not saved yet)

  function setSaveStatus(text, isError) {
    els.saveStatus.textContent = text;
    els.saveStatus.classList.toggle('error', !!isError);
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_DELAY);
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!song || pristineJson === null) return; // nothing loaded yet (boot)
    const json = JSON.stringify(song);
    if (json === lastSavedJson) return;
    if (lastSavedJson === null && json === pristineJson) return; // untouched new song
    try {
      SongStore.save(song);
      lastSavedJson = json;
      setSaveStatus('Saved');
      if (!els.songsPanel.hidden) renderSongList();
    } catch (e) {
      setSaveStatus('Not saved', true);
      showToast("Couldn't save to this browser (storage is full or blocked). Use Export JSON to keep a copy.", true);
    }
  }

  // Flush pending edits when the page is hidden or closed.
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });

  let toastTimer = null;
  function showToast(text, isError) {
    els.toast.textContent = text;
    els.toast.classList.toggle('error', !!isError);
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (els.toast.hidden = true), isError ? 7000 : 4000);
  }

  function timeAgo(ts) {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return new Date(ts).toLocaleDateString();
  }

  function renderSongList() {
    const songs = SongStore.list();
    els.songList.innerHTML = '';
    if (!songs.length) {
      const li = document.createElement('li');
      li.className = 'song-empty';
      li.textContent = 'No saved songs yet — they appear here as soon as you start writing.';
      els.songList.appendChild(li);
      return;
    }
    songs.forEach((entry) => {
      const li = document.createElement('li');
      li.className = 'song-item' + (entry.id === song.id ? ' current' : '');
      const open = document.createElement('button');
      open.className = 'song-open';
      const title = document.createElement('strong');
      title.textContent = entry.title || 'Untitled';
      const meta = document.createElement('span');
      meta.textContent = (entry.kind || '') + ' · ' + timeAgo(entry.updatedAt);
      open.append(title, meta);
      open.addEventListener('click', () => {
        if (entry.id !== song.id) {
          const loaded = SongStore.load(entry.id);
          if (!loaded) return showToast('That song could not be read.', true);
          loadSong(loaded);
        }
        closeSongsPanel();
      });
      const dup = document.createElement('button');
      dup.className = 'ghost-btn';
      dup.textContent = 'Duplicate';
      dup.addEventListener('click', () => duplicateSong(entry.id));
      const del = document.createElement('button');
      del.className = 'ghost-btn danger-btn';
      del.textContent = 'Delete';
      del.addEventListener('click', () => deleteSong(entry));
      li.append(open, dup, del);
      els.songList.appendChild(li);
    });
  }

  function duplicateSong(id) {
    flushSave();
    const source = id === song.id ? song : SongStore.load(id);
    if (!source) return;
    const copy = JSON.parse(JSON.stringify(source));
    copy.id = E.genId('song');
    copy.title = (source.title || 'Untitled') + ' (copy)';
    try {
      SongStore.save(copy);
    } catch (e) {
      return showToast("Couldn't save the copy — browser storage is full or blocked.", true);
    }
    loadSong(copy);
    renderSongList();
  }

  function deleteSong(entry) {
    if (!window.confirm('Delete "' + (entry.title || 'Untitled') + '"? This can\'t be undone (export it first to keep a copy).')) return;
    SongStore.remove(entry.id);
    if (entry.id === song.id) {
      // Open the next most recent song, or start fresh.
      lastSavedJson = JSON.stringify(song); // don't re-save the deleted song on the way out
      const next = SongStore.list()[0];
      const loaded = next && SongStore.load(next.id);
      loadSong(loaded || E.createSong('piano'));
    }
    renderSongList();
  }

  function openSongsPanel() {
    flushSave();
    renderSongList();
    els.songsPanel.hidden = false;
  }
  function closeSongsPanel() {
    els.songsPanel.hidden = true;
  }
  els.songsBtn.addEventListener('click', () => (els.songsPanel.hidden ? openSongsPanel() : closeSongsPanel()));
  els.closeSongsBtn.addEventListener('click', closeSongsPanel);

  els.exportBtn.addEventListener('click', () => {
    flushSave();
    SongStore.exportFile(song);
  });

  els.importBtn.addEventListener('click', () => els.importFile.click());
  els.importFile.addEventListener('change', () => {
    const file = els.importFile.files[0];
    els.importFile.value = ''; // allow importing the same file again
    if (!file) return;
    SongStore.readFile(file)
      .then(({ song: imported, warnings }) => {
        // Never overwrite a saved song: an import whose id already exists
        // becomes a separate copy.
        if (SongStore.has(imported.id)) {
          imported.id = E.genId('song');
          imported.title = (imported.title || 'Untitled') + ' (imported)';
        }
        SongStore.save(imported);
        loadSong(imported);
        showToast('Imported "' + (imported.title || 'Untitled') + '".' + (warnings.length ? ' ' + warnings.join(' ') : ''));
      })
      .catch((err) => showToast(err.message || 'Could not import that file.', true));
  });

  // ---- boot -----------------------------------------------------------------
  populateKeySelect();
  syncZoomSelect();
  const lastId = SongStore.getLast();
  const recent = SongStore.list()[0];
  const startSong = (lastId && SongStore.load(lastId)) || (recent && SongStore.load(recent.id));
  loadSong(startSong || E.createSong('piano'));
})();
