// storage.js — song persistence: browser storage (localStorage), JSON file
// export/import, and validation/migration of song JSON coming from outside.
//
// localStorage layout (all keys namespaced "mw:"):
//   mw:index       -> [{ id, title, kind, updatedAt }]   the song list
//   mw:song:<id>   -> the song JSON (schema v2, see writer_design.md)
//   mw:last        -> id of the song open most recently
// Storage can be unavailable (private windows, blocked site data) or full;
// reads degrade to "nothing saved" and writes throw for the caller to report.

const SongStore = (() => {
  const E = NotationEngine;
  const PREFIX = 'mw:';
  const INDEX_KEY = PREFIX + 'index';
  const LAST_KEY = PREFIX + 'last';
  const songKey = (id) => PREFIX + 'song:' + id;

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function readIndex() {
    try {
      const list = JSON.parse(read(INDEX_KEY) || '[]');
      return Array.isArray(list) ? list.filter((s) => s && typeof s.id === 'string') : [];
    } catch (e) {
      return [];
    }
  }

  // Newest first.
  function list() {
    return readIndex().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function has(id) {
    return readIndex().some((s) => s.id === id);
  }

  // A short description for the song list.
  function describe(song) {
    if (song.staves.length > 1) return 'Piano';
    return song.measures.some((m) => m.chords && m.chords.length) ? 'Lead sheet' : 'Single staff';
  }

  // Throws if storage is unavailable or full.
  function save(song) {
    localStorage.setItem(songKey(song.id), JSON.stringify(song));
    const index = readIndex().filter((s) => s.id !== song.id);
    index.push({ id: song.id, title: song.title || 'Untitled', kind: describe(song), updatedAt: Date.now() });
    localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    setLast(song.id);
  }

  // Returns a normalized song, or null if missing/unreadable.
  function load(id) {
    const raw = read(songKey(id));
    if (!raw) return null;
    try {
      return normalizeSong(JSON.parse(raw)).song;
    } catch (e) {
      return null;
    }
  }

  function remove(id) {
    try {
      localStorage.removeItem(songKey(id));
      localStorage.setItem(INDEX_KEY, JSON.stringify(readIndex().filter((s) => s.id !== id)));
      if (read(LAST_KEY) === id) localStorage.removeItem(LAST_KEY);
    } catch (e) {
      // nothing else to do — storage is unavailable
    }
  }

  function setLast(id) {
    try {
      localStorage.setItem(LAST_KEY, id);
    } catch (e) {
      // non-essential
    }
  }

  function getLast() {
    return read(LAST_KEY);
  }

  // ---- validation / migration -------------------------------------------------
  const CLEFS = ['treble', 'bass', 'alto', 'tenor'];
  const DURATION_RE = /^(w|h|q|8|16|32|64)d?$/;
  const KEY_RE = /^[a-g](#{1,2}|b{1,2}|n)?\/[0-8]$/;

  // Turn any parsed JSON into a valid v2 song, or throw an Error whose
  // message is fit to show the user. Recoverable problems (an unknown key, a
  // malformed note) are fixed or dropped and listed in `warnings`.
  function normalizeSong(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error("This file isn't a song: expected a JSON object.");
    if (!Array.isArray(raw.measures)) throw new Error("This file isn't a song: it has no \"measures\" list.");
    const warnings = [];
    let src = raw;

    // v1 (single implicit staff, flat notes per measure) -> v2.
    if (!Array.isArray(src.staves)) {
      const clef = CLEFS.includes(src.clef) ? src.clef : 'treble';
      src = Object.assign({}, src, {
        staves: [{ id: 'melody', clef, voiceCount: 1, label: 'Melody' }],
        staveGroups: [{ id: E.genId('grp'), staves: ['melody'], connector: 'none' }],
        measures: src.measures.map((m) => ({
          id: m && m.id,
          lyrics: m && m.lyrics,
          lyricsStaff: 'melody',
          chords: m && m.chords,
          staves: { melody: { voices: [{ id: 'v1', notes: (m && m.notes) || [] }] } },
        })),
      });
      warnings.push('Converted from an older (version 1) song file.');
    }

    // Staves
    const seen = new Set();
    const staves = src.staves
      .filter((s) => s && typeof s.id === 'string' && s.id && !seen.has(s.id) && seen.add(s.id))
      .map((s) => ({
        id: s.id,
        clef: CLEFS.includes(s.clef) ? s.clef : 'treble',
        voiceCount: Math.max(1, Math.min(4, parseInt(s.voiceCount, 10) || 1)),
        label: typeof s.label === 'string' ? s.label : s.id,
      }));
    if (!staves.length) throw new Error('This song has no staves.');
    const staffIds = staves.map((s) => s.id);

    // Stave groups: the renderer draws the first group, which must cover every staff.
    let staveGroups = Array.isArray(src.staveGroups) ? src.staveGroups.filter((g) => g && Array.isArray(g.staves)) : [];
    if (!staveGroups.length || staffIds.some((id) => !staveGroups[0].staves.includes(id))) {
      staveGroups = [{ id: E.genId('grp'), staves: staffIds, connector: staves.length > 1 ? 'brace' : 'none' }];
    } else {
      staveGroups = staveGroups.map((g) => ({
        id: typeof g.id === 'string' ? g.id : E.genId('grp'),
        staves: g.staves.filter((id) => staffIds.includes(id)),
        connector: ['brace', 'bracket', 'none'].includes(g.connector) ? g.connector : 'brace',
      }));
    }

    // Header fields
    const allKeys = E.MAJOR_KEYS.concat(E.MINOR_KEYS);
    let key = src.key;
    if (!allKeys.includes(key)) {
      if (key !== undefined) warnings.push('Unknown key "' + key + '"; using C major.');
      key = 'C';
    }
    const ts = src.timeSignature || {};
    const beats = Math.max(1, Math.min(32, parseInt(ts.beats, 10) || 4));
    let beatUnit = parseInt(ts.beatUnit, 10);
    if (![2, 4, 8, 16].includes(beatUnit)) beatUnit = 4;
    const tempo = src.tempo || {};

    // Measures
    let droppedNotes = 0;
    const measures = src.measures.map((m) => {
      m = m && typeof m === 'object' ? m : {};
      const mStaves = {};
      staves.forEach((sd) => {
        const voicesIn = (m.staves && m.staves[sd.id] && Array.isArray(m.staves[sd.id].voices) && m.staves[sd.id].voices) || [];
        // A measure with more voices than declared raises the staff's count (max 4).
        if (voicesIn.length > sd.voiceCount) sd.voiceCount = Math.min(4, voicesIn.length);
        const voices = [];
        for (let i = 0; i < sd.voiceCount; i++) {
          const v = voicesIn[i] || {};
          const notes = (Array.isArray(v.notes) ? v.notes : []).map((n) => normalizeNote(n, sd.clef)).filter((n) => {
            if (!n) droppedNotes++;
            return !!n;
          });
          voices.push({ id: 'v' + (i + 1), notes });
        }
        mStaves[sd.id] = { voices };
      });
      const chordBeats = new Set();
      const chords = (Array.isArray(m.chords) ? m.chords : [])
        .filter((c) => c && Number.isInteger(c.beat) && c.beat >= 0 && typeof c.text === 'string' && c.text.trim())
        .filter((c) => !chordBeats.has(c.beat) && chordBeats.add(c.beat))
        .map((c) => ({ beat: c.beat, text: c.text.trim() }))
        .sort((a, b) => a.beat - b.beat);
      return {
        id: typeof m.id === 'string' && m.id ? m.id : E.genId('m'),
        lyrics: typeof m.lyrics === 'string' ? m.lyrics : '',
        lyricsStaff: staffIds.includes(m.lyricsStaff) ? m.lyricsStaff : staffIds[0],
        staves: mStaves,
        chords,
      };
    });
    // Voice counts may have been raised above: pad earlier measures to match.
    measures.forEach((m) => {
      staves.forEach((sd) => {
        const vs = m.staves[sd.id].voices;
        while (vs.length < sd.voiceCount) vs.push({ id: 'v' + (vs.length + 1), notes: [] });
      });
    });
    if (!measures.length) {
      const voicesFor = (sd) => Array.from({ length: sd.voiceCount }, (_, i) => ({ id: 'v' + (i + 1), notes: [] }));
      const mStaves = {};
      staves.forEach((sd) => (mStaves[sd.id] = { voices: voicesFor(sd) }));
      measures.push({ id: E.genId('m'), lyrics: '', lyricsStaff: staffIds[0], staves: mStaves, chords: [] });
    }
    if (droppedNotes) warnings.push(droppedNotes + (droppedNotes === 1 ? ' unreadable note was' : ' unreadable notes were') + ' skipped.');

    const song = {
      version: 2,
      id: typeof src.id === 'string' && src.id ? src.id : E.genId('song'),
      title: typeof src.title === 'string' ? src.title : 'Untitled Song',
      composer: typeof src.composer === 'string' ? src.composer : '',
      key,
      timeSignature: { beats, beatUnit },
      tempo: { bpm: Math.max(1, Math.min(400, parseInt(tempo.bpm, 10) || 120)), label: typeof tempo.label === 'string' ? tempo.label : '' },
      staves,
      staveGroups,
      sections: Array.isArray(src.sections) ? src.sections : [],
      measures,
    };
    return { song, warnings };
  }

  // A valid note/rest event, or null.
  function normalizeNote(n, clef) {
    if (!n || typeof n !== 'object') return null;
    const type = n.type === 'rest' ? 'rest' : n.type === 'note' ? 'note' : null;
    if (!type || typeof n.duration !== 'string' || !DURATION_RE.test(n.duration)) return null;
    if (type === 'rest') return { type, duration: n.duration, keys: [E.defaultRestKey(clef)] };
    const keys = (Array.isArray(n.keys) ? n.keys : [])
      .filter((k) => typeof k === 'string')
      .map((k) => k.toLowerCase().replace(/^([a-g])n\//, '$1/')) // explicit natural = plain letter
      .filter((k) => KEY_RE.test(k));
    if (!keys.length) return null;
    return { type, duration: n.duration, keys: Array.from(new Set(keys)) };
  }

  // ---- files --------------------------------------------------------------------
  function fileNameFor(song) {
    const slug = (song.title || 'song').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'song';
    return slug + '.json';
  }

  // Download the song as a .json file.
  function exportFile(song) {
    const blob = new Blob([JSON.stringify(song, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileNameFor(song);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Parse an uploaded File into { song, warnings } (rejects with a
  // user-facing Error).
  function readFile(file) {
    return file.text().then((text) => {
      let raw;
      try {
        raw = JSON.parse(text);
      } catch (e) {
        throw new Error('"' + file.name + '" isn\'t valid JSON.');
      }
      return normalizeSong(raw);
    });
  }

  return { list, has, save, load, remove, setLast, getLast, normalizeSong, exportFile, readFile, describe };
})();
