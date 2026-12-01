# Web Music Writer Engine — Design

Design doc for the notation half of `music-writing/`. Client-only, static-hosted (same model as the rest of the site — `server.js` just serves files, no backend), so persistence means `localStorage`/`IndexedDB` and file downloads, not a database.

## Goals (from README, plus piano requirement)

- Write notes/rests onto a staff, set key/time signature/tempo, name the song
- **Multi-staff (grand staff) and multi-voice notation, with chords** — piano players are a primary user, so a song needs two staves (treble + bass) joined by a brace, and each staff needs to support more than one simultaneous voice (a right hand playing melody over accompaniment, both notated at once)
- Add lyrics above measures, add/remove measures
- Autosave to browser storage; export/import the song as JSON
- Export to PDF / print

## Core idea: JSON is the source of truth

The engine is a **renderer + editor over a JSON document**. Nothing about a song lives only in the DOM — every edit mutates the JSON model, then a render pass redraws the staff(s) from that model. This makes "export as JSON to feed back into the engine" free: import is just `render(loadedJson)`, and the same renderer that powers the editor can run in a read-only "player/viewer" mode (useful later for sharing a song without the editing UI, and for the Learning Engine's quiz staffs — see `learning_design.md`).

## Song JSON schema (v2 — multi-staff / multi-voice)

The v1 draft of this doc had a single implicit staff and a single voice per measure. That doesn't cover piano writing, so the schema is restructured around **named staves**, each of which can carry **multiple voices**, with staves optionally grouped into a **brace-connected system** (a grand staff is a 2-staff group). A plain melody lead sheet is just the one-staff, one-voice case of the same shape — no separate "simple mode" schema needed.

```json
{
  "version": 2,
  "id": "song_1a2b3c",
  "title": "Msichana's Dance with the Gods",
  "composer": "Raj Maitra",
  "key": "C",
  "timeSignature": { "beats": 4, "beatUnit": 4 },
  "tempo": { "bpm": 120, "label": "Moderato" },

  "staves": [
    { "id": "rh", "clef": "treble", "voiceCount": 2 },
    { "id": "lh", "clef": "bass",   "voiceCount": 1 }
  ],
  "staveGroups": [
    { "id": "piano", "staves": ["rh", "lh"], "connector": "brace" }
  ],

  "sections": [
    { "id": "sec_1", "label": "Verse 1", "startMeasure": 0 }
  ],

  "measures": [
    {
      "id": "m_0",
      "lyrics": "Earth bub-bles and",
      "lyricsStaff": "rh",
      "staves": {
        "rh": {
          "voices": [
            {
              "id": "v1",
              "notes": [
                { "type": "note", "keys": ["c/5"], "duration": "q" },
                { "type": "note", "keys": ["e/5"], "duration": "q" },
                { "type": "rest", "duration": "q" },
                { "type": "note", "keys": ["g/5"], "duration": "q" }
              ]
            },
            {
              "id": "v2",
              "notes": [
                { "type": "note", "keys": ["c/4", "e/4", "g/4"], "duration": "h" },
                { "type": "note", "keys": ["c/4", "e/4", "g/4"], "duration": "h" }
              ]
            }
          ]
        },
        "lh": {
          "voices": [
            {
              "id": "v1",
              "notes": [
                { "type": "note", "keys": ["c/3", "g/3"], "duration": "w" }
              ]
            }
          ]
        }
      }
    }
  ]
}
```

Notes on the schema:
- **`staves`** is the instrument/part definition: one entry per staff with its clef and how many simultaneous voices it supports. A single-staff melody song is `staves: [{ id: "melody", clef: "treble", voiceCount: 1 }]`; piano is the two-staff example above. Nothing else in the schema needs to know "this is a piano" — it just follows however many staves/voices are declared.
- **`staveGroups`** says which staves are visually joined (shared system, connected by a `brace` for piano/keyboard parts or a `bracket` for orchestral groupings) and are laid out together measure-by-measure. A one-staff song has one trivial group with no visible connector.
- **`measures[].staves`** replaces the old flat `notes` array: each measure has one entry per staff id, and each staff entry has a `voices` array. A measure is the unit that stays aligned across every staff in a group — add/remove measure operates on the whole `measures[]` entry (all staves at once), never on one staff alone, so barlines never drift out of sync between the hands.
- **`keys`** (unchanged from v1) is an array so a note event can be a chord — `["c/4", "e/4", "g/4"]` is a C major triad struck together. A single-note event is just a one-element array. This already covers "chords" as a first-class case, not an add-on.
- **Pitches are stored as they sound, spelled explicitly.** In G major an F-sharp is `"f#/5"` even though the key signature means no sharp is printed, and `"f/5"` is an F-natural (printed with a ♮). Which accidentals get drawn is computed at render time per measure (VexFlow's `Accidental.applyAccidentals` against `key`), never stored. So changing `key` never changes how a song sounds; notes outside the new key just gain accidentals. `key` accepts major (`"G"`, `"Bb"`) and minor (`"Em"`, `"F#m"`) names.
- **`duration`** stays VexFlow-token-shaped (`w`, `h`, `q`, `8`, `16`, dotted via trailing `d`), unchanged from v1.
- **`chords`** (added 2026-12-01): chord symbols for lead sheets, as `measures[].chords: [{ "beat": 0, "text": "Dm7" }, { "beat": 2, "text": "G7b9" }]`. `beat` is a 0-based whole beat of the time signature. Chords belong to the measure, not to a staff or note, so a change can fall in the middle of a held note and survives edits to the melody underneath. `text` is stored exactly as typed (`C-7` and `CΔ7` are both valid). The renderer only formats it: superscript extensions, music-font ♭/♯, slash bass. Chords on beats beyond the current time signature are kept but not drawn. Measures widen so their chord symbols don't collide.
- **`lyrics`/`lyricsStaff`**: lyrics are still one string per measure (v1's simplification, see Open Questions), now pinned to a specific staff id since a multi-staff song needs to say which staff the lyric line sits under (almost always the top/right-hand staff, but not assumed).
- Bumping `version` to `2`: a v1 (`clef`/flat `notes`) song is migrated on load by wrapping it into the new shape — one staff (`id: "melody"`, the old `clef`), one stave group with no connector, and each measure's old `notes` array becomes that staff's single voice. This keeps existing exported JSON files loadable without a "your file is too old" dead end.

## Rendering: VexFlow via CDN

Hand-rolling staff/beam/accidental/multi-voice layout is a multi-month project on its own; the rest of this site already pulls specialized rendering libraries from `cdnjs`/`jsdelivr` (KaTeX and Highcharts in `math/`, Three.js in `cell.html`), so the same pattern applies here: pull **VexFlow** (`cdnjs.cloudflare.com/ajax/libs/vexflow/*`).

VexFlow already has the exact building blocks this schema needs, which is why the schema is shaped the way it is:
- **`Voice`** — one per `measures[].staves[<id>].voices[<i>]` entry; VexFlow enforces that a voice's note durations sum to the measure's time signature, which doubles as free validation of the JSON (a voice that under/overfills its measure is a data error the editor should surface, not silently render).
- **Multiple voices per stave**: rendered via `Formatter.joinVoices` / shared `Formatter.format` across a stave's voices so they align in time and get correct stem directions (convention: voice index 0 stems up, voice index 1+ stems down — matches standard two-voice piano notation and needs no per-note configuration from the JSON).
- **`StaveConnector`** (brace/bracket) — one per `staveGroups[]` entry, drawn once per system.
- **Cross-staff formatting**: for a group, each staff's voices for a given measure are formatted against a shared `Formatter` instance so barlines land at the same x-coordinate across the treble and bass staff — this is what keeps a grand staff's two hands visually locked to the same beat.

## File layout

Following the `math/` split (content data / generator logic / app shell), not a single monolithic HTML file like `cell.html` — this app has enough moving parts (editor state, multi-staff/voice rendering, storage, export) to warrant separation:

```
music-writing/
  index.html          # shell: toolbar, staff canvas, song list panel, loads the scripts below
  notation-engine.js  # JSON song model <-> VexFlow render calls; staff/voice/group-aware, read-only-capable
  editor.js           # UI state machine: current tool, active staff+voice target, click handlers
  storage.js          # localStorage autosave, song list (id -> title/updatedAt), load/save/delete, v1->v2 migration
  export.js           # JSON file download, PDF export
  styles.css          # dark theme, consistent with sequencer.html's CSS custom-property palette
```

## Editor UX

**New song setup**: before the first note is entered, the user picks a staff configuration — a small set of presets covers nearly everyone: **Single Staff** (melody/lead sheet, treble or bass), **Grand Staff / Piano** (treble + bass, braced), and **Custom** (add staves one at a time, pick each one's clef and voice count) for anything unusual later. This decision maps directly to the `staves`/`staveGroups` block and is normally fixed for the life of the song, so asking once up front is simpler than exposing "add a staff" as a mid-editing toolbar action for the common cases.

**Toolbar** (persistent, top of page):
- **Staff/voice target selector**: when a song has more than one staff and/or a staff has more than one voice, the toolbar shows which one is currently the insertion target (e.g. "Right Hand — Voice 1" / "Right Hand — Voice 2" / "Left Hand"), as tabs or a dropdown. All note/rest entry below applies to this target. For a single-staff, single-voice song this control is simply hidden — no added complexity for the common melody-only case.
- Note-entry palette: duration buttons (whole/half/quarter/8th/16th, dotted toggle), rest toggle
- Chord entry: clicking additional staff positions while holding a modifier (or a toggled "chord mode") adds pitches to the current note's `keys` array instead of starting a new note event
- Pitch entry: click a position on the staff to place the currently-selected duration at that pitch, on the active staff/voice (standard notation-editor pattern — avoids needing a piano-keyboard input widget for v1, though a virtual keyboard for pitch entry is a natural v2 alternative input mode given the piano-player audience)
- Song metadata: title field, key selector, time signature (beats/beat-unit dropdowns), tempo (BPM number input)
- Measure controls: "+ measure" appends a measure across every staff in the song at once; a per-measure "×" (on hover) removes it from every staff at once — measures are never added/removed on just one staff, to keep barlines aligned
- Voice controls: "+ voice" on a staff (up to its declared `voiceCount`, capped at 4 to match practical two-hand piano writing and VexFlow's own stem-direction convention beyond which per-voice styling would need explicit control)
- Lyrics: a text row rendered under the designated `lyricsStaff`, click-to-edit inline

**Staff canvas**: each stave group renders as one system (staves stacked, brace/bracket drawn once); systems flow top-to-bottom, measures within a system flow left-to-right and wrap at a fixed width, with all staves in a group wrapping together so a line break never separates a piano's two hands. Clicking a measure on a given staff selects both that measure and that staff as context, and (if the staff has multiple voices) leaves the currently active voice tab as-is rather than guessing which voice was clicked — voice selection stays an explicit toolbar action.

**Song list panel**: collapsible sidebar listing songs found in `localStorage`, click to load, with New/Duplicate/Delete actions.

## Storage

`localStorage` under a single namespaced key holding an index (`song_index: [{id, title, updatedAt}]`) plus one key per song (`song:<id>` → the JSON blob from the schema above). Autosave on every mutating edit, debounced (~500ms) so rapid note entry doesn't thrash storage. Multi-staff/multi-voice songs are still just note data (no audio/binary), so `localStorage`'s ~5-10MB ceiling stays generous even for a full piano piece — `IndexedDB` isn't needed for v1, worth revisiting only if the song list grows very large. `storage.js` is also the place the v1→v2 migration (described in the schema section) runs, once, on load of an old song.

**Built (2026-12-01):** keys are `mw:index` (the song list: `{id, title, kind, updatedAt}`), `mw:song:<id>`, and `mw:last` (the song reopened on next visit). Autosave runs 500ms after any edit and again on `pagehide`/tab hide. A new song isn't saved until it's actually edited, so opening the app doesn't create empty entries. A **Songs** panel lists saved songs with Duplicate/Delete. **Export JSON** downloads the song exactly as stored. **Import JSON** runs every file through `SongStore.normalizeSong()`, which validates and repairs incoming JSON: v1→v2 migration, unknown keys fall back to C, malformed notes are dropped and reported, missing voices and chords are filled in. An import whose `id` already exists becomes a copy titled "(imported)", so an import never overwrites a saved song.

## Export

- **JSON**: serialize the current song object, trigger a download via a Blob + `<a download>` — this is the "feed it back into the engine" format described in the README, and doubles as the interchange format for the Learning Engine's staff-rendering component. A multi-staff song exports/imports exactly the same way as a single-staff one; nothing schema-specific about export.
- **PDF/print**: two viable routes —
  1. **Print stylesheet** (simplest): a `@media print` CSS block that hides the toolbar/sidebar and lets the browser's native "Print to PDF" handle the rest. Zero new dependencies, works immediately. For grand-staff output, the only extra care needed is making sure a system (all staves in a `staveGroups` entry) never splits across a page break — a `break-inside: avoid` on the system's container element handles this.
  2. **Programmatic PDF** (nicer output, more control over pagination across many measures/systems): render VexFlow to SVG, then convert via `jsPDF` + `svg2pdf.js` (both available on cdnjs), paginating whole systems onto pages so a piano part's two staves always stay together. Recommend starting with (1) and only building (2) if print-stylesheet output isn't good enough in practice.
  - **Built (2026-12-01): option (1) on top of a page view.** The editor lays the score out on fixed US Letter pages (`NotationEngine.PAGE`; staff size ~0.72× VexFlow default at real size), paginating whole systems, with a title block on page 1 and page numbers after. Each page is its own `.score-page` SVG, so the `@media print` rules in `styles.css` print one sheet per page and "Print → Save as PDF" matches the screen exactly. Option (2) is only needed if a downloadable PDF without the print dialog becomes a requirement.

## Build phases

1. **Read-only renderer, single staff**: JSON schema → VexFlow render, single hardcoded song, one staff, one voice, no editing. Proves the schema and the rendering mapping before adding multi-staff complexity.
2. **Multi-staff / multi-voice rendering**: extend the renderer to draw a `staveGroups` system (brace, aligned barlines across staves) and multiple voices per staff (correct stem directions, chords via `keys`). Still read-only — this phase is about proving the hard rendering case works before building editing UI on top of it.
3. **Editor core**: click-to-place notes/rests/chords on the active staff+voice target, duration palette, staff/voice target selector, measure add/remove (applied across all staves), metadata fields (title/key/time/tempo), new-song staff-configuration presets.
4. **Persistence**: localStorage autosave + song list panel, JSON export/import, v1→v2 migration for any pre-existing single-staff songs.
5. **Lyrics**: lyric line under the designated staff, inline editing.
6. **Print/PDF export**.

## Open questions worth resolving before/during build

- **Lyric-to-note alignment**: v1 treats lyrics as one string per measure (simple, fast to build) rather than binding syllables to individual notes (more "real" notation-editor behavior, e.g. syllable centered under its note, hyphens only between syllables of the same word). Confirm the simple version is acceptable before investing in per-note lyric binding.
- **Cross-staff notation**: real piano writing occasionally has a note voiced on one staff with a stem/beam crossing into the other (e.g. a low right-hand note tucked under the bass clef), or a single voice that migrates between staves mid-phrase. The schema above keeps each voice pinned to one staff, which covers the vast majority of piano writing; true cross-staff beaming is a meaningfully harder rendering problem and should stay an explicit stretch goal rather than something v1 silently gets wrong.
- **Pedaling and articulation marks**: sustain pedal marks, slurs, staccato/accent dots, and dynamics (`p`, `f`, crescendo hairpins) aren't in the README's requirements and aren't in the schema above, but they're standard expectations for piano notation specifically. Worth an explicit decision on whether these are in scope for this app or an intentional non-goal (VexFlow supports articulations/`StaveTie`/pedal markings, so it's additive to the schema — an `articulations` array on a note event, a `pedal` array at the measure level — not a redesign, if/when they're wanted).
- **Voice count cap and UI complexity**: capping at 4 voices per staff (~2 realistic for piano) keeps the toolbar's staff/voice selector simple; if some future use case needs more, that selector likely needs to become a proper mixer-style panel rather than a tab row.
- **Undo/redo**: not in the README's requirements list but a near-mandatory feature for a note editor in practice; cheapest implementation is snapshotting the JSON song object on each edit (it's small even for a multi-staff song) rather than an operation-based undo log.
