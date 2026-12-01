// notation-engine.js — JSON song model <-> VexFlow rendering.
// Pure model helpers + rendering/layout: knows nothing about editor UI state
// or event handling. render() returns geometry (hit regions, note boxes,
// insertion slots) the caller can use to map pointer positions to the model.
// See music-writing/writer_design.md for the JSON schema this operates on.
//
// Pitch convention: a note's `keys` store the pitch that SOUNDS, spelled
// explicitly — in G major an F-sharp is "f#/5" even though the key
// signature means no sharp is printed. Which accidentals are actually drawn
// is decided at render time by VexFlow's Accidental.applyAccidentals.

const NotationEngine = (() => {
  const { Renderer, Stave, StaveNote, GhostNote, Voice, Formatter, Beam, Accidental, Dot, StaveConnector, BarlineType, Glyph } = Vex;

  const STAVE_HEIGHT = 100; // vertical distance between staves in a system
  const SYSTEM_GAP = 50; // extra space between systems (lines of music)
  const PX_PER_QUARTER = 40; // baseline horizontal space per quarter-note of time
  const MIN_CONTENT_WIDTH = 70;
  const FORMAT_PADDING = 14; // breathing room inside a measure's note area
  const SELECTED_COLOR = '#1f6fd6';
  const CHORD_ROOM = 34; // extra space above a system that has chord symbols
  const CHORD_FONT = 'Georgia, "Times New Roman", serif';
  const CHORD_FONT_SIZE = 24;
  const CHORD_GAP = 14; // minimum space between consecutive chord symbols
  const OVERFULL_TINT = 'rgba(224, 85, 85, 0.16)';
  const OVERFULL_TEXT = '#c43c3c';

  // ---- id generation ----------------------------------------------------
  function genId(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 9);
  }

  // ---- keys & key signatures -------------------------------------------------
  const SHARP_ORDER = ['f', 'c', 'g', 'd', 'a', 'e', 'b'];
  const FLAT_ORDER = ['b', 'e', 'a', 'd', 'g', 'c', 'f'];
  // Positive = number of sharps, negative = number of flats. Names are the
  // spellings VexFlow's addKeySignature() accepts.
  const KEY_SIGNATURES = {
    C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
    F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
    Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
    Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
  };
  const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];
  const MINOR_KEYS = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm'];

  // The accidental the key signature gives a letter: '#', 'b' or ''.
  function keyAccidental(songKey, letter) {
    const n = KEY_SIGNATURES[songKey] || 0;
    if (n > 0 && SHARP_ORDER.slice(0, n).includes(letter)) return '#';
    if (n < 0 && FLAT_ORDER.slice(0, -n).includes(letter)) return 'b';
    return '';
  }

  const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
  function parseKey(key) {
    const m = key.match(/^([a-gA-G])([#b]{1,2}|n)?\/(-?\d+)$/);
    if (!m) return null;
    return { letter: m[1].toLowerCase(), accidental: m[2] === 'n' ? '' : m[2] || '', octave: parseInt(m[3], 10) };
  }

  // Resolve an accidental *mode* to a concrete spelling:
  //   'key' -> whatever the key signature gives that letter
  //   'n'   -> natural (no accidental in the stored pitch)
  //   '#','b' -> that accidental
  function spell(letter, octave, mode, songKey) {
    const acc = mode === 'key' ? keyAccidental(songKey, letter) : mode === 'n' ? '' : mode || '';
    return letter + acc + '/' + octave;
  }

  // Re-spell a stored pitch with a different accidental mode (same letter).
  function setAccidental(key, mode, songKey) {
    const p = parseKey(key);
    return p ? spell(p.letter, p.octave, mode, songKey) : key;
  }

  // Move a pitch by `steps` diatonic steps (staff positions). The new note
  // takes the key signature's accidental — stepping E up in G major gives F#.
  function stepPitch(key, steps, songKey) {
    if (!steps) return key;
    const p = parseKey(key);
    if (!p) return key;
    const idx = p.octave * 7 + LETTERS.indexOf(p.letter) + steps;
    const octave = Math.max(0, Math.min(8, Math.floor(idx / 7)));
    return spell(LETTERS[((idx % 7) + 7) % 7], octave, 'key', songKey);
  }

  // Comparable height of a pitch in diatonic steps (ignores accidentals).
  function pitchStep(key) {
    const p = parseKey(key);
    return p ? p.octave * 7 + LETTERS.indexOf(p.letter) : 0;
  }

  // "f#/5" -> "F♯5"
  function formatPitch(key) {
    const p = parseKey(key);
    if (!p) return key;
    const acc = p.accidental.replace(/#/g, '♯').replace(/b/g, '♭');
    return p.letter.toUpperCase() + acc + p.octave;
  }

  // ---- durations & measure capacity -----------------------------------------
  // Ticks: 64 per whole note, so every supported value (down to a dotted
  // 16th = 6) is an integer.
  const BASE_TICKS = { w: 64, h: 32, q: 16, 8: 8, 16: 4, 32: 2, 64: 1 };
  const FILL_ORDER = ['w', 'h', 'q', '8', '16', '32', '64'];

  function durationTicks(token) {
    const dotted = /d$/.test(token);
    const base = BASE_TICKS[token.replace(/d$/, '')] || 16;
    return dotted ? base * 1.5 : base;
  }

  function measureCapacity(song) {
    return (song.timeSignature.beats * 64) / song.timeSignature.beatUnit;
  }

  function voiceTicks(voiceData) {
    return voiceData.notes.reduce((sum, n) => sum + durationTicks(n.duration), 0);
  }

  // "3 beats", "1½ beats" in the song's beat unit.
  function formatBeats(ticks, song) {
    const perBeat = 64 / song.timeSignature.beatUnit;
    const beats = ticks / perBeat;
    const whole = Math.floor(beats);
    const frac = beats - whole;
    const fracStr = frac === 0.5 ? '½' : frac === 0.25 ? '¼' : frac === 0.75 ? '¾' : frac ? '+' : '';
    const num = (whole || !fracStr ? whole : '') + fracStr;
    return num + (beats <= 1 ? ' beat' : ' beats');
  }

  // ---- song construction --------------------------------------------------
  function emptyVoiceSet(voiceCount) {
    const voices = [];
    for (let i = 0; i < voiceCount; i++) voices.push({ id: 'v' + (i + 1), notes: [] });
    return voices;
  }

  function emptyMeasure(staffDefs) {
    const staves = {};
    staffDefs.forEach((s) => {
      staves[s.id] = { voices: emptyVoiceSet(s.voiceCount) };
    });
    // chords: [{ beat, text }] — chord symbols by beat (0-based, whole beats),
    // kept on the measure rather than a note so a change can fall mid-note.
    return { id: genId('m'), lyrics: '', lyricsStaff: staffDefs[0].id, staves, chords: [] };
  }

  function baseSong(staffDefs, groupConnector, measureCount) {
    const staveGroups = [{ id: genId('grp'), staves: staffDefs.map((s) => s.id), connector: groupConnector }];
    return {
      version: 2,
      id: genId('song'),
      title: 'Untitled Song',
      composer: '',
      key: 'C',
      timeSignature: { beats: 4, beatUnit: 4 },
      tempo: { bpm: 120, label: '' },
      staves: staffDefs,
      staveGroups,
      sections: [],
      measures: Array.from({ length: measureCount || 2 }, () => emptyMeasure(staffDefs)),
    };
  }

  function createSong(preset) {
    if (preset === 'piano') {
      return baseSong(
        [
          { id: 'rh', clef: 'treble', voiceCount: 1, label: 'Right Hand' },
          { id: 'lh', clef: 'bass', voiceCount: 1, label: 'Left Hand' },
        ],
        'brace'
      );
    }
    if (preset === 'leadsheet') {
      const song = baseSong([{ id: 'melody', clef: 'treble', voiceCount: 1, label: 'Melody' }], 'none', 8);
      song.title = 'Untitled Lead Sheet';
      return song;
    }
    return baseSong([{ id: 'melody', clef: 'treble', voiceCount: 1, label: 'Melody' }], 'none');
  }

  // ---- chord symbols ------------------------------------------------------
  function chordAt(song, measureIndex, beat) {
    const m = song.measures[measureIndex];
    return (m && m.chords && m.chords.find((c) => c.beat === beat)) || null;
  }

  // Set (or, with empty text, remove) the chord symbol on a beat.
  function setChord(song, measureIndex, beat, text) {
    const m = song.measures[measureIndex];
    if (!m.chords) m.chords = [];
    m.chords = m.chords.filter((c) => c.beat !== beat);
    const t = (text || '').trim();
    if (t) m.chords.push({ beat, text: t });
    m.chords.sort((a, b) => a.beat - b.beat);
  }

  // Chords that fall inside the current time signature (a chord on beat 4
  // survives a switch to 3/4 in the data but isn't drawn).
  function visibleChords(song, measure) {
    return (measure.chords || []).filter((c) => c.beat < song.timeSignature.beats);
  }

  // Split a chord symbol into display parts. Text is kept as the user wrote
  // it (C-7 stays C-7, CΔ7 stays CΔ7); only layout is changed:
  //   "Bb7#11" -> root B, ♭, quality "", superscript "7(♯11)"
  //   "F/A"    -> root F, bass A
  // Returns null for anything that doesn't start with a note letter.
  function parseChordSymbol(text) {
    const m = text.match(/^([A-Ga-g])([b#♭♯]?)(.*?)(?:\/([A-Ga-g])([b#♭♯]?))?$/);
    if (!m) return null;
    const body = m[3] || '';
    const q = body.match(/^(maj|Maj|MA|ma|min|mi|m|M|-|dim|°|o|ø|aug|\+|Δ|sus)?(.*)$/);
    let ext = q[2].replace(/([b#])(?=\d)/g, (a) => (a === 'b' ? '♭' : '♯'));
    // "7♭9♯11" -> "7(♭9♯11)": alterations after the main number get parens.
    const num = ext.match(/^(\d+)(.*[♭♯].*)$/);
    if (num && !num[2].startsWith('(')) ext = num[1] + '(' + num[2] + ')';
    const accOf = (a) => (a === 'b' || a === '♭' ? 'b' : a === '#' || a === '♯' ? '#' : '');
    return {
      root: m[1].toUpperCase(),
      rootAcc: accOf(m[2]),
      quality: q[1] || '',
      ext,
      bass: m[4] ? m[4].toUpperCase() : '',
      bassAcc: accOf(m[5]),
    };
  }

  // ---- model edits used by the editor -------------------------------------
  function addVoiceToStaff(song, staffId) {
    const staffDef = song.staves.find((s) => s.id === staffId);
    if (!staffDef || staffDef.voiceCount >= 4) return;
    staffDef.voiceCount += 1;
    const newVoiceId = 'v' + staffDef.voiceCount;
    song.measures.forEach((m) => m.staves[staffId].voices.push({ id: newVoiceId, notes: [] }));
  }

  function addMeasure(song) {
    song.measures.push(emptyMeasure(song.staves));
  }

  function deleteMeasure(song, index) {
    if (song.measures.length <= 1) return false;
    song.measures.splice(index, 1);
    return true;
  }

  function getVoice(song, measureIndex, staffId, voiceId) {
    const staffData = song.measures[measureIndex].staves[staffId];
    return staffData.voices.find((v) => v.id === voiceId) || staffData.voices[0];
  }

  function remainingTicks(song, measureIndex, staffId, voiceId) {
    return measureCapacity(song) - voiceTicks(getVoice(song, measureIndex, staffId, voiceId));
  }

  // Where a new note aimed at `measureIndex` actually goes: that measure if
  // its voice still has room, otherwise the next measure that does. Returns
  // song.measures.length when a new measure would have to be created.
  function findTargetMeasure(song, measureIndex, staffId, voiceId) {
    for (let m = measureIndex; m < song.measures.length; m++) {
      if (remainingTicks(song, m, staffId, voiceId) > 0) return m;
    }
    return song.measures.length;
  }

  // Append `noteEvent` to a voice, auto-advancing past full measures (adding
  // one if needed). If that fills the song's last measure, an empty measure
  // is appended so there's always somewhere for the next note to go.
  // Returns { measureIndex, noteIndex } of the inserted note.
  function insertNote(song, measureIndex, staffId, voiceId, noteEvent) {
    const target = findTargetMeasure(song, measureIndex, staffId, voiceId);
    if (target >= song.measures.length) addMeasure(song);
    const voice = getVoice(song, target, staffId, voiceId);
    voice.notes.push(noteEvent);
    if (target === song.measures.length - 1 && remainingTicks(song, target, staffId, voiceId) <= 0) addMeasure(song);
    return { measureIndex: target, noteIndex: voice.notes.length - 1 };
  }

  // ---- pitch <-> staff position -------------------------------------------
  // VexFlow's internal Tables.keyProperties() (which maps a note+octave to a
  // staff line) isn't part of this bundle's public global, so this
  // reimplements its line formula directly: line 0 = the BOTTOM line of the
  // staff, increasing upward by 0.5 per diatonic step, per clef.
  // Stave.getLineForY() uses the opposite convention (0 = TOP line,
  // increasing downward in pixel-y) — flipped in yToPitch() below.
  const LETTER_INDEX = { c: -2, d: -1, e: 0, f: 1, g: 2, a: 3, b: 4 };
  const CLEF_LINE_SHIFT = { treble: 0, bass: 6, alto: 3, tenor: 4 };

  // ---- pitch <-> MIDI ------------------------------------------------------
  const SEMITONE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const SHARP_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const FLAT_NAMES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

  // "f#/4" -> 66 (middle C = C4 = 60)
  function keyToMidi(key) {
    const p = parseKey(key);
    if (!p) return null;
    const acc = (p.accidental.match(/#/g) || []).length - (p.accidental.match(/b/g) || []).length;
    return (p.octave + 1) * 12 + SEMITONE[p.letter] + acc;
  }

  // 66 -> "f#/4" (or "gb/4" with preferFlats)
  function midiToKey(midi, preferFlats) {
    const name = (preferFlats ? FLAT_NAMES : SHARP_NAMES)[((midi % 12) + 12) % 12];
    return name + '/' + (Math.floor(midi / 12) - 1);
  }

  // Top-down staff line of a pitch (0 = top line, 4 = bottom, .5 = spaces;
  // negative / above 4 = ledger positions) — the convention Stave.getYForLine uses.
  function keyToStaffLine(key, clef) {
    const p = parseKey(key);
    return p ? 4 - lineForPitch(p.letter, p.octave, clef) : null;
  }

  function lineForPitch(letter, octave, clef) {
    const shift = CLEF_LINE_SHIFT[clef] !== undefined ? CLEF_LINE_SHIFT[clef] : 0;
    return ((octave - 4) * 7) / 2 + LETTER_INDEX[letter] / 2 + shift;
  }

  const lineToPitchCache = {};
  function getLineToPitchMap(clef) {
    if (lineToPitchCache[clef]) return lineToPitchCache[clef];
    const map = {};
    for (let octave = 1; octave <= 7; octave++) {
      Object.keys(LETTER_INDEX).forEach((letter) => {
        map[lineForPitch(letter, octave, clef)] = letter + '/' + octave;
      });
    }
    lineToPitchCache[clef] = map;
    return map;
  }

  // Natural (letter-only) pitch at pixel y on `stave`.
  function yToPitch(y, stave, clef) {
    const numLines = stave.getNumLines();
    const topDownLine = stave.getLineForY(y);
    const keyPropsLine = Math.round((numLines - 1 - topDownLine) * 2) / 2;
    const map = getLineToPitchMap(clef);
    if (map[keyPropsLine]) return map[keyPropsLine];
    let best = null;
    let bestDist = Infinity;
    Object.keys(map).forEach((lineStr) => {
      const dist = Math.abs(parseFloat(lineStr) - keyPropsLine);
      if (dist < bestDist) {
        bestDist = dist;
        best = map[lineStr];
      }
    });
    return best;
  }

  // Snap a pixel y to the nearest line/space of `stave`. Returns the snapped
  // pixel y, the top-down line number (0 = top line, 4 = bottom line, half
  // steps are spaces, negative/over-4 are ledger positions) and the
  // natural pitch there.
  function snapToStaff(stave, clef, y) {
    const line = Math.round(stave.getLineForY(y) * 2) / 2;
    return { line, y: stave.getYForLine(line), pitch: yToPitch(stave.getYForLine(line), stave, clef) };
  }

  // Natural pitch -> stored pitch under an accidental mode (see spell()).
  function applyAccidental(naturalPitch, mode, songKey) {
    const p = parseKey(naturalPitch);
    return p ? spell(p.letter, p.octave, mode, songKey) : naturalPitch;
  }

  function defaultRestKey(clef) {
    return clef === 'bass' ? 'd/3' : 'b/4';
  }

  // ---- building VexFlow objects ----------------------------------------------
  // With a single voice on a staff, pitch-based auto-stemming looks normal.
  // With multiple simultaneous voices (e.g. a pianist's right-hand melody +
  // accompaniment), stems must instead be fixed by voice — voice 1 up, voice 2
  // down (Stem.UP/DOWN = 1/-1) — or VexFlow can't tell the voices apart
  // visually and their noteheads collide instead of being offset.
  function buildStaveNote(noteEvent, clef, voiceIndex, multiVoice) {
    // type "space": takes up time but draws nothing (e.g. the idle staff of
    // a grand-staff melody that moves between the hands).
    if (noteEvent.type === 'space') {
      const g = new GhostNote({ duration: noteEvent.duration.replace(/d$/, '') });
      g.mwDuration = noteEvent.duration;
      return g;
    }
    const durationToken = noteEvent.duration + (noteEvent.type === 'rest' ? 'r' : '');
    const keys = noteEvent.keys && noteEvent.keys.length ? noteEvent.keys : [defaultRestKey(clef)];
    const noteOpts = { clef, keys, duration: durationToken };
    if (multiVoice) {
      noteOpts.stem_direction = voiceIndex === 0 ? 1 : -1;
    } else {
      noteOpts.auto_stem = true;
    }
    const note = new StaveNote(noteOpts);
    note.mwDuration = noteEvent.duration; // our token, for beat-position lookups
    if (/d/.test(noteEvent.duration)) {
      Dot.buildAndAttach([note], { all: true });
    }
    return note;
  }

  // Invisible notes covering `ticks` of time, largest values first.
  function spacerNotes(ticks) {
    const out = [];
    let left = ticks;
    FILL_ORDER.forEach((d) => {
      while (left >= BASE_TICKS[d]) {
        const g = new GhostNote({ duration: d });
        g.mwTicks = BASE_TICKS[d];
        out.push(g);
        left -= BASE_TICKS[d];
      }
    });
    return out;
  }

  // Build every voice of one measure, for all staves. Under-filled voices are
  // padded with invisible spacer notes up to the time signature, so notes
  // occupy their real share of the bar (two quarters in 4/4 fill the first
  // half, not the whole width) and beats line up across staves. Accidentals
  // are decided per staff against the key signature. `sel` (the selected
  // note, only passed for the measure that contains it) is drawn highlighted.
  function buildMeasure(song, measure, staffIds, staffDefs, sel, colorFor) {
    const capacity = measureCapacity(song);
    const perStaff = {};
    staffIds.forEach((staffId, staffIndex) => {
      const clef = staffDefs[staffIndex].clef;
      const staffData = measure.staves[staffId];
      const multiVoice = staffData.voices.length > 1;
      const voices = staffData.voices.map((voiceData, vi) => {
        const notes = voiceData.notes.map((n, ni) => {
          const sn = buildStaveNote(n, clef, vi, multiVoice);
          const color = colorFor && colorFor(staffId, voiceData.id, ni);
          if (color) sn.setStyle({ fillStyle: color, strokeStyle: color });
          if (sel && sel.staffId === staffId && sel.voiceId === voiceData.id && sel.noteIndex === ni) {
            const style = { fillStyle: SELECTED_COLOR, strokeStyle: SELECTED_COLOR };
            if (typeof sel.keyIndex === 'number' && n.keys.length > 1) sn.setKeyStyle(sel.keyIndex, style);
            else sn.setStyle(style);
          }
          return sn;
        });
        const used = voiceTicks(voiceData);
        const spacers = used < capacity ? spacerNotes(capacity - used) : [];
        const voice = new Voice({ num_beats: song.timeSignature.beats, beat_value: song.timeSignature.beatUnit });
        voice.setStrict(false); // mid-edit voices are routinely over-filled; never let that throw
        voice.addTickables(notes.concat(spacers));
        return { voice, notes, spacers, voiceId: voiceData.id, used, overBy: Math.max(0, used - capacity) };
      });
      Accidental.applyAccidentals(voices.map((v) => v.voice), song.key);
      perStaff[staffId] = voices;
    });
    return perStaff;
  }

  // Voices are joined per staff (so each staff's voices share modifier
  // layout) and formatted together across staves (so beats align vertically).
  function newFormatter(perStaff) {
    const formatter = new Formatter();
    const all = [];
    Object.values(perStaff).forEach((voices) => {
      const vs = voices.map((v) => v.voice);
      formatter.joinVoices(vs);
      all.push(...vs);
    });
    return { formatter, all };
  }

  // Width a stave spends before its first note (clef/key/time + padding),
  // measured from a throwaway Stave since key signatures vary in width.
  function staveOverhead(clefs, songKey, timeSig, withClefKey, withTime) {
    let max = 0;
    clefs.forEach((clef) => {
      const st = new Stave(0, 0, 500);
      if (withClefKey) {
        st.addClef(clef);
        st.addKeySignature(songKey);
      }
      if (withTime) st.addTimeSignature(timeSig);
      max = Math.max(max, st.getNoteStartX() + (500 - st.getNoteEndX()));
    });
    return max;
  }

  // ---- page geometry -----------------------------------------------------
  // The score is laid out on US Letter pages (8.5 x 11 in). Pages are drawn
  // in a "logical" unit space wider than the page's 816 CSS-px real size, so
  // that VexFlow's fixed 10-unit staff spacing comes out at a typical
  // engraved staff size (~0.72x) when a page is shown or printed at 100%.
  // On screen the page SVGs are scaled to the chosen zoom via their viewBox.
  const PAGE = {
    width: 1130,
    height: 1462, // 1130 * 11 / 8.5
    margin: { top: 80, right: 80, bottom: 90, left: 80 },
    gap: 40, // space between pages on screen (logical units)
  };
  const TITLE_BLOCK_HEIGHT = 120; // page 1: title, composer, tempo
  const BRACE_ROOM = 30; // a brace glyph extends left of the system
  const SYSTEM_TOP_PAD = 30; // VexFlow draws a stave's top line 40 below its y

  // ---- rendering ------------------------------------------------------------
  // Renders `song` into `container` (a <div>) as one .score-page <div> (with
  // its own <svg>) per page. Measures wrap into systems (lines) that fit the
  // page width; systems fill pages top to bottom and never split across a
  // page break.
  //
  // Returned geometry uses one "score space" covering all pages: logical
  // page units, with page i offset down by i * (pageHeight + pageGap). A
  // caller that stacks the page <div>s with that gap at a uniform scale can
  // map a pointer into score space by dividing by the scale.
  //  - hitRegions: one per {staff, measure} — maps a pointer to a pitch.
  //    `stave` is the VexFlow Stave in its page's own coordinates; subtract
  //    `offsetY` from a score-space y before asking it anything.
  //  - noteRegions: one per drawn note/rest — position in the song JSON, its
  //    bounding box, and the y of each chord tone (same order as keys[]).
  //  - slots: one per {measure, staff, voice} — where the next note in that
  //    voice would be drawn (nextX null if the voice is full) and how full it is.
  // opts.selectedNote = { measureIndex, staffId, voiceId, noteIndex, keyIndex? }
  // draws that note (or just that chord tone) in the highlight color;
  // opts.selectedMeasureIndex tints that measure. Omit both for clean output
  // (printing).
  function render(song, container, opts) {
    opts = opts || {};
    container.innerHTML = '';
    // Strip mode (opts.strip = { width, hideTimeSignature }): one borderless
    // area of the given width that grows to fit, with no title, page
    // numbers or tempo. Used by the Learning Engine's staff.
    const strip = opts.strip || null;
    const P = strip ? { width: strip.width, height: 0, margin: { top: 14, right: 12, bottom: 6, left: 12 }, gap: 0 } : PAGE;
    const showTime = !(strip && strip.hideTimeSignature);

    const group = song.staveGroups[0];
    const staffIds = group.staves;
    const staffDefs = staffIds.map((id) => song.staves.find((s) => s.id === id));
    const clefs = staffDefs.map((s) => s.clef);
    const isMulti = staffIds.length > 1;
    const leftX = P.margin.left + (isMulti ? BRACE_ROOM : 0);
    const lineWidth = P.width - P.margin.right - leftX;
    const timeSigStr = song.timeSignature.beats + '/' + song.timeSignature.beatUnit;
    const capacity = measureCapacity(song);
    const sel = opts.selectedNote || null;

    // Pass 1: each measure's natural content width — the larger of a
    // time-proportional baseline and what VexFlow needs to avoid collisions.
    const contentWidths = song.measures.map((measure) => {
      const perStaff = buildMeasure(song, measure, staffIds, staffDefs, null);
      const { formatter, all } = newFormatter(perStaff);
      let minW = 0;
      try {
        minW = formatter.preCalculateMinTotalWidth(all);
      } catch (e) {
        minW = 0;
      }
      const timeBased = (capacity / 16) * PX_PER_QUARTER;
      return Math.max(MIN_CONTENT_WIDTH, timeBased, minW * 1.3 + FORMAT_PADDING, chordContentWidth(song, measure) + FORMAT_PADDING);
    });

    const ohFirst = staveOverhead(clefs, song.key, timeSigStr, true, showTime);
    const ohLine = staveOverhead(clefs, song.key, timeSigStr, true, false);
    const ohPlain = staveOverhead(clefs, song.key, timeSigStr, false, false);

    // Pass 2: greedily pack measures into systems, then stretch every system
    // but the last to the full line width.
    const systems = [];
    let current = null;
    song.measures.forEach((_, i) => {
      if (current) {
        const w = ohPlain + contentWidths[i];
        if (current.used + w <= lineWidth) {
          current.measures.push({ index: i, oh: ohPlain });
          current.used += w;
          return;
        }
        systems.push(current);
      }
      // A system always takes at least one measure, even if it's too wide.
      const oh = i === 0 ? ohFirst : ohLine;
      current = { measures: [{ index: i, oh }], used: oh + contentWidths[i] };
    });
    if (current) systems.push(current);

    const measureBoxes = []; // index -> { x, width, system, lineStart }
    systems.forEach((sys, si) => {
      const isLast = si === systems.length - 1 && !strip; // a strip always spans its full width
      const contentSum = sys.measures.reduce((s, m) => s + contentWidths[m.index], 0);
      const extra = isLast ? 0 : Math.max(0, lineWidth - sys.used);
      let x = leftX;
      sys.measures.forEach((m) => {
        const w = m.oh + contentWidths[m.index] + (contentSum ? (extra * contentWidths[m.index]) / contentSum : 0);
        measureBoxes[m.index] = { x, width: w, system: si, lineStart: m === sys.measures[0] };
        x += w;
      });
    });

    // Systems that carry chord symbols get extra room above for the chord row.
    systems.forEach((sys) => {
      sys.chordRoom = sys.measures.some((m) => visibleChords(song, song.measures[m.index]).length) ? CHORD_ROOM : 0;
    });

    // Pass 3: paginate. Systems stack down each page; one that doesn't fit
    // starts the next page (a page always takes at least one system).
    const systemHeight = staffIds.length * STAVE_HEIGHT;
    const pageBottom = strip ? Infinity : P.height - P.margin.bottom;
    const pageStartY = (i) => P.margin.top + (i === 0 && !strip ? TITLE_BLOCK_HEIGHT : 0) - SYSTEM_TOP_PAD;
    let pageCount = 1;
    let y = pageStartY(0);
    let onPage = 0;
    systems.forEach((sys) => {
      if (onPage > 0 && y + sys.chordRoom + systemHeight > pageBottom) {
        y = pageStartY(pageCount);
        pageCount += 1;
        onPage = 0;
      }
      sys.page = pageCount - 1;
      sys.y = y + sys.chordRoom; // y of the top stave
      y += sys.chordRoom + systemHeight + SYSTEM_GAP;
      onPage += 1;
    });
    if (strip) P.height = Math.ceil(y - SYSTEM_GAP + P.margin.bottom);

    const pages = [];
    for (let i = 0; i < pageCount; i++) {
      const el = document.createElement('div');
      el.className = strip ? 'score-strip' : 'score-page';
      container.appendChild(el);
      const renderer = new Renderer(el, Renderer.Backends.SVG);
      renderer.resize(P.width, P.height);
      const svg = el.querySelector('svg');
      // Scale with the page <div>: the viewBox keeps drawing in page units.
      svg.setAttribute('viewBox', '0 0 ' + P.width + ' ' + P.height);
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', '100%');
      svg.style.width = '100%';
      svg.style.height = '100%';
      const ctx = renderer.getContext();
      pages.push({ el, ctx, offsetY: i * (P.height + P.gap) });
      if (i > 0 && !strip) drawPageNumber(ctx, i + 1);
    }
    if (!strip) drawTitleBlock(pages[0].ctx, song);

    const hitRegions = [];
    const noteRegions = [];
    const slots = [];
    const lastIndex = song.measures.length - 1;
    const chordJobs = []; // per measure: where its beats fall, drawn after all notes

    song.measures.forEach((measure, measureIndex) => {
      const box = measureBoxes[measureIndex];
      const sys = systems[box.system];
      const { ctx, offsetY } = pages[sys.page];
      const sysY = sys.y;
      const colorFor = opts.noteColors ? (sid, vid, ni) => opts.noteColors[measureIndex + ':' + sid + ':' + vid + ':' + ni] : null;
      const perStaff = buildMeasure(song, measure, staffIds, staffDefs, sel && sel.measureIndex === measureIndex ? sel : null, colorFor);

      // Background: selected-measure highlight.
      if (opts.selectedMeasureIndex === measureIndex) {
        ctx.save();
        ctx.setFillStyle('rgba(74, 158, 255, 0.13)');
        ctx.fillRect(box.x, sysY + 10, box.width, staffIds.length * STAVE_HEIGHT - 10);
        ctx.restore();
      }

      const staves = {};
      staffIds.forEach((staffId, staffIndex) => {
        const stave = new Stave(box.x, sysY + staffIndex * STAVE_HEIGHT, box.width);
        if (box.lineStart) {
          stave.addClef(staffDefs[staffIndex].clef);
          stave.addKeySignature(song.key);
        }
        if (measureIndex === 0 && showTime) {
          stave.addTimeSignature(timeSigStr);
          // Tempo mark (drawn with the music font) above the first system.
          if (staffIndex === 0 && !strip && song.tempo && song.tempo.bpm) {
            // Lifted above the chord row when there is one.
            stave.setTempo({ name: song.tempo.label || undefined, duration: 'q', bpm: song.tempo.bpm }, sys.chordRoom ? -(sys.chordRoom + 30) : 0);
          }
        }
        if (measureIndex === lastIndex) stave.setEndBarType(BarlineType.END);

        // Over-full tint + label, behind the stave.
        const overBy = Math.max(...perStaff[staffId].map((v) => v.overBy));
        if (overBy > 0) {
          ctx.save();
          ctx.setFillStyle(OVERFULL_TINT);
          ctx.fillRect(box.x, stave.getYForLine(-1), box.width, stave.getYForLine(5) - stave.getYForLine(-1));
          ctx.setFillStyle(OVERFULL_TEXT);
          ctx.setFont('Helvetica, Arial, sans-serif', 10, 'bold');
          ctx.fillText('over by ' + formatBeats(overBy, song), box.x + 6, stave.getYForLine(-1.6));
          ctx.restore();
        }

        stave.setContext(ctx).draw();
        staves[staffId] = stave;
        hitRegions.push({
          staffId,
          measureIndex,
          clef: staffDefs[staffIndex].clef,
          stave,
          offsetY,
          xStart: box.x,
          xEnd: box.x + box.width,
          // Three ledger positions above/below; for a grand staff this stops
          // exactly where the next staff's region begins, so they never overlap.
          yTop: offsetY + stave.getYForLine(-3),
          yBottom: offsetY + stave.getYForLine(7),
        });
      });

      if (isMulti) {
        const top = staves[staffIds[0]];
        const bottom = staves[staffIds[staffIds.length - 1]];
        if (box.lineStart) {
          new StaveConnector(top, bottom).setType(group.connector || 'brace').setContext(ctx).draw();
          new StaveConnector(top, bottom).setType('singleLeft').setContext(ctx).draw();
        }
        // Piano barlines run through the gap between the hands.
        new StaveConnector(top, bottom).setType(measureIndex === lastIndex ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
      }

      const { formatter, all } = newFormatter(perStaff);
      const anyStave = staves[staffIds[0]];
      const noteArea = anyStave.getNoteEndX() - anyStave.getNoteStartX() - FORMAT_PADDING;
      formatter.format(all, Math.max(noteArea, 30));

      staffIds.forEach((staffId) => {
        const stave = staves[staffId];
        perStaff[staffId].forEach(({ voice, notes, spacers, voiceId, used }) => {
          voice.draw(ctx, stave);
          slots.push({
            measureIndex,
            staffId,
            voiceId,
            used,
            capacity,
            nextX: spacers.length ? spacers[0].getAbsoluteX() : null,
            startX: stave.getNoteStartX() + 4,
          });
          if (!notes.length) return;
          try {
            const real = notes.filter((n) => !(n instanceof GhostNote));
            if (real.filter((n) => !n.isRest()).length > 1) {
              const beams = Beam.generateBeams(real, { groups: Beam.getDefaultBeamGroups(timeSigStr) });
              beams.forEach((b) => b.setContext(ctx).draw());
            }
          } catch (e) {
            // beaming is a visual nicety; never let it break rendering
          }
          notes.forEach((sn, noteIndex) => {
            if (sn instanceof GhostNote) return; // "space" events draw nothing
            const bb = sn.getBoundingBox();
            const el = sn.getSVGElement();
            if (el) {
              el.setAttribute('data-measure', measureIndex);
              el.setAttribute('data-staff', staffId);
              el.setAttribute('data-voice', voiceId);
              el.setAttribute('data-note', noteIndex);
            }
            noteRegions.push({
              measureIndex,
              staffId,
              voiceId,
              noteIndex,
              isRest: sn.isRest(),
              headX: sn.getNoteHeadBeginX(),
              headEndX: sn.getNoteHeadEndX(),
              ys: sn.getYs().map((v) => v + offsetY),
              x: bb.getX(),
              y: bb.getY() + offsetY,
              w: bb.getW(),
              h: bb.getH(),
            });
          });
        });
      });

      // Beat positions are only valid once notes are drawn (VexFlow assigns
      // a note its stave, and so its absolute x, in Voice.draw).
      chordJobs.push({
        measureIndex,
        system: box.system,
        ctx,
        offsetY,
        topStave: anyStave,
        xStart: box.x,
        xEnd: box.x + box.width,
        beatXs: beatPositions(song, perStaff, anyStave),
      });
    });

    const { chordRegions, chordItems } = drawChords(song, chordJobs, noteRegions, staffIds[0]);

    return {
      hitRegions,
      noteRegions,
      slots,
      chordRegions,
      chordItems,
      pageWidth: P.width,
      pageHeight: P.height,
      pageGap: P.gap,
      pageCount,
      totalHeight: pageCount * P.height + (pageCount - 1) * P.gap,
    };
  }

  // x of each whole beat in a formatted measure. Every voice is padded to a
  // full bar, so each beat either starts a tickable (exact x) or falls inside
  // a longer one (interpolated between its start and the next tickable).
  function beatPositions(song, perStaff, stave) {
    const capacity = measureCapacity(song);
    const perBeat = 64 / song.timeSignature.beatUnit;
    const pts = [];
    Object.values(perStaff).forEach((voices) => {
      voices.forEach(({ voice, notes }) => {
        let t = 0;
        voice.getTickables().forEach((tk, i) => {
          if (t < capacity) pts.push([t, tk.getAbsoluteX()]);
          t += i < notes.length ? durationTicks(notes[i].mwDuration) : tk.mwTicks || 0;
        });
      });
    });
    pts.push([capacity, stave.getNoteEndX() - FORMAT_PADDING]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const xs = [];
    for (let b = 0; b < song.timeSignature.beats; b++) {
      const t = b * perBeat;
      const exact = pts.find((p) => p[0] === t);
      if (exact) {
        xs.push(exact[1]);
        continue;
      }
      let prev = pts[0];
      let next = pts[pts.length - 1];
      pts.forEach((p) => {
        if (p[0] < t && p[0] >= prev[0]) prev = p;
        if (p[0] > t && p[0] < next[0]) next = p;
      });
      xs.push(prev[1] + ((t - prev[0]) / (next[0] - prev[0] || 1)) * (next[1] - prev[1]));
    }
    return xs;
  }

  // Draw every chord symbol, one baseline per system: just above the top
  // staff, raised if that line has notes reaching higher. Returns the chord
  // entry regions (one per measure, the band above its top staff) and the
  // drawn symbols' boxes, both in score space.
  function drawChords(song, jobs, noteRegions, topStaffId) {
    const chordRegions = [];
    const chordItems = [];
    const bySystem = {};
    jobs.forEach((j) => (bySystem[j.system] = bySystem[j.system] || []).push(j));
    Object.values(bySystem).forEach((sysJobs) => {
      const { topStave, offsetY } = sysJobs[0];
      const inSystem = new Set(sysJobs.map((j) => j.measureIndex));
      let baseline = topStave.getYForLine(-3.5);
      noteRegions.forEach((r) => {
        if (r.staffId === topStaffId && inSystem.has(r.measureIndex)) baseline = Math.min(baseline, r.y - offsetY - 8);
      });
      sysJobs.forEach((j) => {
        chordRegions.push({
          measureIndex: j.measureIndex,
          xStart: j.xStart,
          xEnd: j.xEnd,
          beatXs: j.beatXs,
          offsetY,
          baseline: offsetY + baseline,
          yTop: offsetY + baseline - CHORD_FONT_SIZE - 10,
          // Stops where the top staff's note-entry zone begins.
          yBottom: offsetY + topStave.getYForLine(-3),
        });
        visibleChords(song, song.measures[j.measureIndex]).forEach((c) => {
          const x = j.beatXs[c.beat];
          const w = drawChordSymbol(j.ctx, x, baseline, c.text);
          chordItems.push({ measureIndex: j.measureIndex, beat: c.beat, x, y: offsetY + baseline - CHORD_FONT_SIZE, w, h: CHORD_FONT_SIZE + 6 });
        });
      });
    });
    return { chordRegions, chordItems };
  }

  // Root and bass at full size, quality slightly smaller, extensions as a
  // raised superscript; sharps/flats use the music font (the text font's
  // ♭/♯ fall back to tiny glyphs). One piece list drives both measuring
  // (for layout) and drawing, so they always agree.
  function chordPieces(text) {
    const fs = CHORD_FONT_SIZE;
    const sup = Math.round(fs * 0.62);
    const raise = -fs * 0.45;
    const parts = parseChordSymbol(text);
    if (!parts) return [{ t: text, size: fs, dy: 0 }];
    const out = [{ t: parts.root, size: fs, dy: 0 }];
    if (parts.rootAcc) out.push({ acc: parts.rootAcc, size: fs, dy: 0 });
    if (parts.quality) out.push({ t: parts.quality, size: Math.round(fs * 0.85), dy: 0 });
    parts.ext.split(/([♭♯])/).forEach((seg) => {
      if (seg === '♭') out.push({ acc: 'b', size: sup, dy: raise });
      else if (seg === '♯') out.push({ acc: '#', size: sup, dy: raise });
      else if (seg) out.push({ t: seg, size: sup, dy: raise });
    });
    if (parts.bass) {
      out.push({ t: '/' + parts.bass, size: fs, dy: 0 });
      if (parts.bassAcc) out.push({ acc: parts.bassAcc, size: fs, dy: 0 });
    }
    return out;
  }

  const accCode = (a) => (a === 'b' ? 'accidentalFlat' : 'accidentalSharp');
  let measureCtx = null;
  function pieceWidth(piece) {
    if (piece.acc) return Glyph.getWidth(accCode(piece.acc), piece.size * 2) + 3;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    // VexFlow's setFont() treats a numeric size as points, so measure in pt too.
    measureCtx.font = piece.size + 'pt ' + CHORD_FONT;
    return measureCtx.measureText(piece.t).width;
  }

  function chordSymbolWidth(text) {
    return chordPieces(text).reduce((w, p) => w + pieceWidth(p), 0);
  }

  // Draws at (x, baseline); returns the drawn width.
  function drawChordSymbol(ctx, x, baseline, text) {
    ctx.save();
    ctx.setFillStyle('#111');
    let cx = x;
    chordPieces(text).forEach((p) => {
      if (p.acc) {
        const gy = baseline + p.dy - p.size * (p.acc === 'b' ? 0.3 : 0.42);
        Glyph.renderGlyph(ctx, cx + 1, gy, p.size * 2, accCode(p.acc));
      } else {
        ctx.setFont(CHORD_FONT, p.size, 'normal');
        ctx.fillText(p.t, cx, baseline + p.dy);
      }
      cx += pieceWidth(p);
    });
    ctx.restore();
    return cx - x;
  }

  // Content width a measure needs so each chord symbol fits before the next
  // one (or the barline), assuming beats spread roughly evenly — which the
  // time-proportional spacing makes approximately true.
  function chordContentWidth(song, measure) {
    const beats = song.timeSignature.beats;
    const chords = visibleChords(song, measure);
    let need = 0;
    chords.forEach((c, i) => {
      const nextBeat = i + 1 < chords.length ? chords[i + 1].beat : beats;
      const span = (nextBeat - c.beat) / beats; // fraction of the bar this chord owns
      need = Math.max(need, (chordSymbolWidth(c.text) + CHORD_GAP) / span);
    });
    return need;
  }

  function drawCentered(ctx, text, y) {
    const w = ctx.measureText(text).width;
    ctx.fillText(text, (PAGE.width - w) / 2, y);
  }

  // Page 1 header: centred title, composer flush right. (The tempo mark is a
  // VexFlow StaveTempo on the first stave.)
  function drawTitleBlock(ctx, song) {
    const top = PAGE.margin.top;
    ctx.save();
    ctx.setFillStyle('#111');
    ctx.setFont('Georgia, "Times New Roman", serif', 34, 'normal');
    drawCentered(ctx, song.title || 'Untitled', top + 34);
    if (song.composer) {
      ctx.setFont('Georgia, "Times New Roman", serif', 16, 'normal');
      const w = ctx.measureText(song.composer).width;
      ctx.fillText(song.composer, PAGE.width - PAGE.margin.right - w, top + 76);
    }
    ctx.restore();
  }

  function drawPageNumber(ctx, n) {
    ctx.save();
    ctx.setFillStyle('#444');
    ctx.setFont('Georgia, "Times New Roman", serif', 15, 'normal');
    drawCentered(ctx, String(n), PAGE.height - PAGE.margin.bottom / 2);
    ctx.restore();
  }

  return {
    MAJOR_KEYS,
    MINOR_KEYS,
    PAGE,
    createSong,
    addVoiceToStaff,
    addMeasure,
    deleteMeasure,
    getVoice,
    insertNote,
    findTargetMeasure,
    remainingTicks,
    durationTicks,
    measureCapacity,
    formatBeats,
    render,
    yToPitch,
    snapToStaff,
    applyAccidental,
    keyToMidi,
    midiToKey,
    keyToStaffLine,
    setAccidental,
    chordAt,
    setChord,
    parseChordSymbol,
    stepPitch,
    pitchStep,
    formatPitch,
    keyAccidental,
    defaultRestKey,
    genId,
  };
})();
