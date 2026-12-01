# Music Learning Engine — Design

Design doc for the theory-teaching half of `music-writing/`. This reuses an architecture that already exists and works elsewhere in this repo — `math/`'s Learn/Practice studio (see `math/ROADMAP.md`, `math/app.js`, `math/core.js`) — rather than inventing a new pattern: subjects → topics → a Learn tab and a Practice tab per topic, generated practice problems with automatic grading.

## Built: Unit 1 (2026-12-01)

`learn.html` contains all of Unit 1 from `curriculum.md`: 9 lessons, 56 steps, in `theory/unit1.json`. The page has a staff linked both ways to a piano keyboard, a built-in synth, and MIDI keyboard input.
- **Files:**
  - `learn-app.js`: the lesson player and Practice mode.
  - `keyboard.js`: the SVG piano.
  - `audio.js`: the Web Audio synth, with no samples.
  - `midi.js`: the Web MIDI API. It works in Chrome and Edge only, and needs an https or localhost page.
  - `learn.css`: the page styles.
  - `notation-engine.js`: gained a **strip mode** (`render(..., { strip: { width, hideTimeSignature } })`, a borderless staff that grows to fit), `noteColors`, an invisible `type: "space"` note event, and `keyToMidi` / `midiToKey` / `keyToStaffLine`.
- **Step types** (documented at the top of `theory/unit1.json`):
  - `explain`: text, a staff and lit keys, with optional playback.
  - `press`: press keys in order. Variants show the note by name, or light the next key as a guide.
  - `name`: multiple choice with letters, octaves or accidentals.
  - `place`: tap the staff where a note belongs.
  - `explore`: free play mirrored on the staff, with an optional goal.
  - `stepSize`: half step or whole step?
- **Practice mode:**
  - Random, mostly stepwise melodies in treble, bass, or alternating clefs, with optional ledger lines and sharps/flats.
  - Notes are checked as you play.
  - Wrong notes appear as a red ghost ("You played E4").
  - Scoring shows first-try accuracy, streak and notes per minute.
  - Notes you miss are tracked in `mw:learn:stats` and come up more often.
  - Defaults follow the furthest lesson reached.
- **Saved data:** progress in `mw:learn:progress`; settings in `mw:learn:practice` and `mw:learn:prefs`.
- **Input:** every input source (on-screen keys, computer keys A–;, MIDI) goes through the same `noteOn` path.

## Mapping the math/ pattern onto music theory

| math/ concept | music-writing equivalent |
|---|---|
| Subject (Algebra, Arithmetic) | Just one subject: Music Theory (topics below are its "subjects" conceptually, since the whole engine is one domain) |
| Topic (e.g. "Triangles") | Topic (e.g. "Key Signatures") |
| `<subject>.json` (Learn content) | `theory.json` — topic list, per-topic explanation text + worked examples |
| `<subject>_generators.js` (Practice) | `theory_generators.js` — 2-4 hand-written generator/checker pairs per topic |
| `SUBJECTS` registry in `app.js` | `TOPICS` registry in the learning app's `app.js` |
| Highcharts helpers in `core.js` (`sampleFn`, `circlePoints`, ...) | The Writer Engine's `notation-engine.js`, reused read-only to draw staff notation for quiz questions |

The key reuse point: **the Learning Engine doesn't need its own staff-rendering code.** `notation-engine.js` from the Writer Engine (see `writer_design.md`) already turns a JSON note/measure structure into rendered VexFlow notation; the Learning Engine's generators just need to produce that same small JSON shape for a question ("here's a measure, name the third note") and render it read-only, no editing UI attached.

## Topics (initial set)

> **Superseded by [`curriculum.md`](curriculum.md)** (2026-12-01): the full ordered curriculum, 9 units plus an ear-training track and ~80 lessons from reading the staff to jazz harmony. The six topics below are its Units 1–5 and part of 7, kept here as the original starter set.

Following the README's ask for "topics, and sub topics," structured the same granularity as `math/ROADMAP.md`'s topic list:

1. **Staff & Clef Basics** — lines/spaces, treble/bass clef, ledger lines, note names on the staff
   - Practice: name the note at a given staff position; place a note for a given name
2. **Rhythm & Meter** — note/rest duration values, time signatures, counting beats, ties and dots
   - Practice: identify a note/rest's duration; compute how many beats a measure's notes add up to; does this measure match its time signature (over/under-filled)?
3. **Key Signatures & Scales** — sharps/flats in order, major scale pattern (W-W-H-W-W-W-H), circle of fifths, relative minor
   - Practice: name the key from a signature; build a major scale from a given tonic; find the relative minor/major
4. **Intervals** — interval names and quality (major/minor/perfect), counting interval distance
   - Practice: identify the interval between two given notes; build a note a given interval above/below a starting note
5. **Chords & Harmony** — triad construction (major/minor/diminished/augmented), inversions, roman numeral analysis in a key
   - Practice: identify a triad's quality from its notes; spell a triad given a root and quality; identify the roman numeral of a chord in a given key
6. **Song Form & Structure** — verse/chorus/bridge terminology, phrase structure, repeat signs/endings
   - Practice: label the form of a given section sequence (e.g. AABA); identify what a 1st/2nd ending means

Later/stretch topics once the core is proven out: **Ear Training** (interval/chord-quality-by-ear, needs audio playback — Tone.js is the natural CDN pick, same pattern as pulling VexFlow) and **Transposition**.

## `theory.json` shape (Learn content)

```json
{
  "topics": [
    {
      "id": "key-signatures",
      "title": "Key Signatures & Scales",
      "concepts": [
        {
          "heading": "Order of sharps",
          "body": "Sharps are added in a fixed order: F C G D A E B ...",
          "example": { "clef": "treble", "keySignature": "D", "notes": [] }
        }
      ]
    }
  ]
}
```

`example` fields reuse the Writer Engine's note/measure JSON shape wherever a worked example needs staff notation, exactly like `math/`'s Learn tab embeds a Highcharts config inline for a worked example graph.

## `theory_generators.js` shape (Practice)

Same pattern as `math/generators.js`: each topic exports 2-4 `{ generate, check }` pairs.

```js
// example: name-the-note generator for "Staff & Clef Basics"
// `render` is a minimal single-staff, single-voice song fragment in the Writer
// Engine's v2 schema (see writer_design.md) — notation-engine.js renders any
// valid staves/measures shape, quiz questions just never need more than one.
function genNameTheNote() {
  const note = randomStaffNote("treble"); // e.g. { keys: ["g/4"], duration: "q" }
  return {
    prompt: "Name this note.",
    render: {
      staves: [{ id: "q", clef: "treble", voiceCount: 1 }],
      staveGroups: [{ id: "q", staves: ["q"] }],
      measures: [{ staves: { q: { voices: [{ id: "v1", notes: [{ type: "note", ...note }] }] } } }]
    }, // fed to notation-engine.js
    answer: note.keys[0].split("/")[0].toUpperCase(),
    check: (userAnswer) => userAnswer.trim().toUpperCase() === note.keys[0].split("/")[0].toUpperCase()
  };
}
```

Most Learning Engine questions only ever need this single-staff, single-voice fragment — the multi-staff/chord machinery exists for the Writer Engine's piano use case, and the renderer doesn't care which shape it's given. The one place the Learning Engine would reach for more than one staff is a **Grand Staff & Piano Notation** topic (reading treble/bass together, middle C placement across the break) — a natural addition to the topic list once the Writer Engine's Phase 2 (multi-staff rendering) lands, since it'd reuse that rendering path directly.

Grading is mostly exact-match or small-set comparison (note names, interval names, roman numerals) — much simpler than `math/`'s numeric-expression-equivalence grading (`checkExpressionEquiv` in `core.js`), since there's no algebraic equivalence to worry about. The one exception is anything with enharmonic spelling (F# vs Gb): the checker should accept either spelling unless the question is specifically testing key-signature-correct spelling.

## Interaction modes for practice questions

Two question shapes cover nearly everything above:
- **Identify**: render notation, ask a text/multiple-choice question about it (name the note, name the interval, name the key). Simplest to build, covers most topics.
- **Construct**: give a starting point (a root note, a key), ask the user to build something (spell a scale, spell a triad) via a simple input — a set of note-name dropdowns/text inputs rather than a click-on-staff interface, to avoid needing write-mode staff interaction in v1. Click-to-place-on-staff (reusing the Writer Engine's note-entry interaction) is a reasonable v2 upgrade once the read-only rendering path is solid.

## File layout

```
music-writing/
  learn.html            # shell: topic list, Learn/Practice tab toggle
  theory.json           # Learn content (concepts + worked examples per topic)
  theory_generators.js  # Practice generator/checker pairs per topic
  learn-app.js          # topic navigation, tab state, score/progress tracking
  (reuses) notation-engine.js, styles.css   # shared with the Writer Engine
```

Whether `learn.html` is a separate page or a second tab inside the Writer Engine's `index.html` is a product decision, not an architectural one — either way the two apps share `notation-engine.js` and `styles.css`; splitting into two HTML entry points mirrors how `math/` and `cell.html` are already separate top-level pages in this site rather than one mega-app.

## Progress tracking

`localStorage`, same mechanism as song storage: a per-topic tally (`attempted`, `correct`) keyed by topic id, read back to show a simple progress indicator per topic in the topic list (matches the spirit of `math/`'s per-topic practice without introducing a new storage mechanism).

## Build phases

1. **Learn tab only**: `theory.json` with 1-2 topics, static content + rendered worked examples via `notation-engine.js` (read-only mode — this is the first real consumer of that read-only path, so it should land right after the Writer Engine's Phase 1).
2. **Practice — Identify questions**: generator/checker pairs for the "identify" topics (Staff & Clef, Rhythm, Intervals), text-input or multiple-choice answers.
3. **Practice — Construct questions**: dropdown/text-based construction questions (scales, triads).
4. **Progress tracking** in localStorage.
5. **Remaining topics** (Chords & Harmony, Song Form) layered on once the pattern is proven, same incremental approach `math/ROADMAP.md` uses for its own subject rollout.

## Dependency on the Writer Engine

This design assumes `notation-engine.js` exists and exposes a render function that's agnostic to editing state (i.e., it can render a note/measure JSON blob into a `<div>` without also wiring up click-to-edit handlers). That's worth calling out explicitly as a shared-module contract when building the Writer Engine, so the Learning Engine isn't blocked waiting for a refactor later.
