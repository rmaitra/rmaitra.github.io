# Music Theory Curriculum

The ordered lesson list for the **Music Learning Engine** in Loon Music Writing (see `learning_design.md`). It expands that doc's six starter topics into a full path, from reading the staff to jazz harmony.

Lessons are in teaching order. Each one assumes the lessons before it, unless it's marked as a side track. Each unit ends with a **project in the writer**: a small piece the learner writes in Loon Music Writing using what the unit taught, so theory and the editor reinforce each other.

**Practice types** (from `learning_design.md`):
- **Identify**: show notation (or a symbol), ask what it is. Multiple choice or short answer.
- **Construct**: give a starting point, the learner builds something (spell a scale, a chord, an interval).
- **Write**: an exercise done on a staff in the writer, checked against rules.
- **Ear 🎧**: needs audio playback, which isn't built yet. Planned with Tone.js, per `learning_design.md`.

Lesson numbers (e.g. `3.4`) are stable IDs, meant to become topic/lesson ids in `theory.json`.

---

## Unit 1: Pitch and the Staff

*Goal: read and name any note on the treble, bass and grand staff, and find it on a keyboard.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 1.1 | The musical alphabet | Pitch = how high or low a sound is; the seven letters A–G repeat; octaves | Identify: next/previous letter, a step up or down |
| 1.2 | The staff | Five lines, four spaces; counting from the bottom; notes move line → space → line | Identify: which line/space a note is on |
| 1.3 | Treble clef | The G clef wraps around G4; landmark notes (G4, C5, E4); line/space mnemonics as a starting aid | Identify: name the note · Construct: place a named note |
| 1.4 | Bass clef | The F clef marks F3 between its dots; landmarks (F3, C3, A3) | Identify / Construct, as above |
| 1.5 | The grand staff and middle C | Treble + bass joined by a brace; middle C (C4) sits on one ledger line between them; the same pitch can be written on either staff | Identify: which notes are the same pitch on both staves |
| 1.6 | Ledger lines | Extending the staff up and down; reading 1–3 ledger lines | Identify: ledger-line notes in both clefs |
| 1.7 | The keyboard and octave numbers | White and black keys; groups of 2 and 3 black keys; scientific pitch notation (C4, A4 = 440 Hz) | Identify: key ↔ note name ↔ staff note |
| 1.8 | Half steps and whole steps | Half step = next key, black or white (E–F and B–C have no black key between); whole step = two half steps | Identify: H or W between two notes |
| 1.9 | Accidentals | ♯ raises a half step, ♭ lowers, ♮ cancels; an accidental lasts until the barline; enharmonic spellings (F♯ = G♭); double sharps and flats (𝄪 𝄫) | Identify: name the altered note · Construct: spell an enharmonic equivalent |
| 1.10 | *Side track:* C clefs | Alto and tenor clef (viola, cello, trombone): the C clef marks middle C | Identify: name notes in alto/tenor clef |

**Project:** Write the notes of a familiar tune (pitches only, all quarter notes) on the treble staff, then copy it an octave lower onto the bass staff.

---

## Unit 2: Rhythm and Meter

*Goal: read, count and write rhythms in simple and compound meters.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 2.1 | Beat, pulse and tempo | Steady beat; tempo in BPM; common tempo terms (Largo, Andante, Moderato, Allegro, Presto) | Identify: faster/slower term · Ear 🎧: tap the beat |
| 2.2 | Note values | Whole, half, quarter, eighth, sixteenth; each is half of the one before; note anatomy (head, stem, flag, beam) | Identify: name the value · Construct: how many eighths in a half? |
| 2.3 | Rests | A rest for every note value; whole rest hangs from a line, half rest sits on one; whole rest = a full empty bar in any meter | Identify: rest values |
| 2.4 | Measures and time signatures | Barlines; top number = beats per bar, bottom = which note gets the beat; 2/4, 3/4, 4/4; common time (C) | Identify: does this bar match its time signature (under/over-filled)? |
| 2.5 | Counting rhythms | Counting systems ("1 & 2 &", "1 e & a"); writing counts under notes | Construct: write the counts · Ear 🎧: rhythm playback |
| 2.6 | Dots and ties | A dot adds half the note's value; ties join two notes across a beat or barline; tie vs. slur | Identify: the total beats of dotted/tied notes |
| 2.7 | Beaming | Beams group notes by beat (in 4/4, group by quarter-note beats and show beat 3); flags vs. beams | Identify: correct vs. incorrect beaming · Write: rebeam a bar |
| 2.8 | Compound meter | 6/8, 9/8, 12/8: the beat is a dotted quarter, divided in three; simple vs. compound (3/4 vs. 6/8) | Identify: simple or compound, beats per bar |
| 2.9 | Pickups and syncopation | Anacrusis (pickup bar) and the incomplete final bar; accents off the beat; syncopation with ties and rests | Identify: find the syncopation |
| 2.10 | Triplets and tuplets | Three in the time of two; duplets in compound meter | Identify / Construct: fill a beat with a triplet |
| 2.11 | *Side track:* Odd meters | 5/4, 7/8 as groups of 2s and 3s (3+2, 2+2+3) | Identify: the grouping |
| 2.12 | Swing feel | Written straight eighths played long-short; "swing" markings; essential before Unit 8 | Ear 🎧: straight vs. swung |

**Project:** Write a 4-bar rhythm in 4/4, then rewrite the same idea in 6/8. Use the over-full warning in the writer to check every bar.

---

## Unit 3: Scales and Keys

*Goal: build any major or minor scale, and read any key signature.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 3.1 | The major scale | Pattern W–W–H–W–W–W–H; C major as the all-white-key model; each letter used once | Construct: spell a major scale from any tonic |
| 3.2 | Scale degrees | Numbers 1–7 (with carets); names: tonic, supertonic, mediant, subdominant, dominant, submediant, leading tone | Identify: degree of a note in a key |
| 3.3 | Sharp key signatures | Order of sharps F C G D A E B; the key is a half step above the last sharp | Identify: name the key · Construct: write the signature |
| 3.4 | Flat key signatures | Order of flats B E A D G C F (the sharps backwards); the key is the second-to-last flat (F has one flat) | Identify / Construct, as above |
| 3.5 | The circle of fifths | Keys a fifth apart differ by one accidental; enharmonic keys (F♯/G♭, C♯/D♭, B/C♭) | Identify: neighbours on the circle; how many sharps/flats |
| 3.6 | Natural minor and relative keys | Natural minor = major from degree 6; relative minor is 3 half steps below and shares the signature (C major / A minor) | Construct: relative minor/major of a key |
| 3.7 | Harmonic and melodic minor | Harmonic: raised 7th (the leading tone); melodic: raised 6th and 7th going up (classically natural going down) | Construct: spell each form |
| 3.8 | Parallel keys | Same tonic, different mode (C major / C minor); comparing which degrees change | Identify: parallel vs. relative |
| 3.9 | Minor key signatures | Finding a minor key from its signature; using the final note and raised 7ths to tell major from minor | Identify: major or relative minor? |
| 3.10 | The chromatic scale | All 12 notes; spelling convention (sharps going up, flats going down) | Construct: chromatic scale between two notes |
| 3.11 | Pentatonic and blues scales | Major pentatonic (1 2 3 5 6), minor pentatonic (1 ♭3 4 5 ♭7), blues scale (adds ♭5) | Construct: spell from any root |

**Project:** Write the same 8-bar melody in a major key and then in its parallel minor. Change the key in the writer and fix the 3rd, 6th and 7th degrees.

---

## Unit 4: Intervals

*Goal: name and build any interval; transpose.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 4.1 | Interval size | Count letter names, including both ends (C up to E = a 3rd); unison through octave | Identify: number only |
| 4.2 | Major, minor and perfect | Unisons, 4ths, 5ths and octaves are perfect; 2nds, 3rds, 6ths and 7ths are major or minor; the major-scale method (the top note is in the bottom note's major scale) | Identify: full name (M3, P5…) · Construct: build above a note |
| 4.3 | Augmented and diminished | One half step beyond perfect/major or below perfect/minor; the tritone (A4 = d5) | Identify / Construct, including tricky spellings (e.g. E♯, C♭) |
| 4.4 | Half-step counts and enharmonic intervals | Each interval's size in half steps; A2 vs. m3 (same sound, different spelling and function) | Identify: two spellings of the same sound |
| 4.5 | Inverting intervals | Numbers add to 9; M↔m, A↔d, P stays P | Construct: give the inversion |
| 4.6 | Compound intervals | 9th = octave + 2nd, 11th = + 4th, 13th = + 6th; reduces to a simple interval; sets up chord extensions (Unit 8) | Identify: compound → simple |
| 4.7 | Consonance and dissonance | Perfect consonances, imperfect consonances (3rds, 6ths), dissonances (2nds, 7ths, tritone) | Identify: classify · Ear 🎧: stable or tense? |
| 4.8 | Transposition | Moving music by an interval; new key signature; transposing instruments (B♭ trumpet/clarinet/tenor sax, E♭ alto sax, F horn) | Construct: transpose a short melody · Write: transpose a part in the writer |

**Project:** Write a melody, then add a second voice a 3rd or 6th below. Check that every vertical pair is consonant on the strong beats.

---

## Unit 5: Chords

*Goal: spell, identify and label triads and seventh chords, including in chord-symbol notation.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 5.1 | Major and minor triads | Root, 3rd, 5th stacked in 3rds; major = M3 + m3, minor = m3 + M3 | Identify: quality · Construct: spell from a root |
| 5.2 | Diminished and augmented triads | dim = m3 + m3; aug = M3 + M3; symbols (°, +) | Identify / Construct, all four qualities |
| 5.3 | Triad inversions | Root position, 1st inversion, 2nd inversion; figured bass (5/3, 6, 6/4); the bass note vs. the root | Identify: which inversion · Construct: given root, quality and inversion |
| 5.4 | Diatonic triads in major | I ii iii IV V vi vii°; roman numerals (uppercase = major, lowercase = minor) | Identify: roman numeral of a chord in a key |
| 5.5 | Diatonic triads in minor | i ii° III iv V VI vii° (using harmonic minor's raised 7th for V and vii°) | Identify / Construct, as above |
| 5.6 | Seventh chords | Major 7, dominant 7, minor 7, half-diminished (ø7), fully diminished (°7) | Identify: quality · Construct: spell from a root |
| 5.7 | Seventh-chord inversions | Figures 7, 6/5, 4/3, 4/2 | Identify: which inversion |
| 5.8 | Diatonic seventh chords | In major: Imaj7 ii7 iii7 IVmaj7 V7 vi7 viiø7; in minor: i7 iiø7 IIImaj7 iv7 V7 VImaj7 vii°7 | Identify: roman numeral with quality |
| 5.9 | Chord symbols | Lead-sheet spelling: C, Cm/C-, C7, Cmaj7/CΔ7, Cm7, Cm7♭5/Cø7, C°7, Csus4, Cadd9; slash chords (C/E = 1st inversion; F/G = a chord over a different bass) | Identify: symbol ↔ notes · Write: add symbols over a melody using the writer's chord tool |

**Project:** Write a 4-bar melody on a grand staff with a block triad in the left hand on every beat 1. Label each chord with a roman numeral and a chord symbol.

---

## Unit 6: Harmony and Progressions

*Goal: understand why chords move where they do, and analyze and write common progressions.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 6.1 | Harmonic function | Tonic (I, vi), predominant (ii, IV), dominant (V, vii°); the T → PD → D → T cycle | Identify: function of a chord |
| 6.2 | Common progressions | I–IV–V–I, I–vi–IV–V, vi–IV–I–V, ii–V–I, circle-of-fifths sequences | Identify: name the progression · Construct: realize it in a key |
| 6.3 | Cadences | Authentic (perfect vs. imperfect), half, plagal, deceptive | Identify: cadence type · Ear 🎧 |
| 6.4 | Roman numeral analysis | Analyzing a short passage; bass note + figures; chord tones in the melody | Identify: label each chord |
| 6.5 | Harmonic rhythm | How often chords change; faster changes at cadences | Identify: rate of change |
| 6.6 | Non-chord tones | Passing, neighbor, suspension (4–3, 7–6, 9–8), appoggiatura, anticipation, escape tone, pedal | Identify: label the non-chord tones |
| 6.7 | Voice leading | Four-part (SATB) writing: ranges and spacing; doubling; contrary motion; avoid parallel 5ths/octaves; resolving the leading tone and the 7th | Write: four-part realization, checked against the rules |
| 6.8 | Secondary dominants | V/V, V/ii, V/vi, V7/IV; tonicization | Identify: secondary dominant · Construct: spell V/x |
| 6.9 | Modulation | Closely related keys; pivot-chord modulation | Identify: where the key changes, and the pivot chord |
| 6.10 | Modal mixture | Borrowed chords from the parallel minor (iv, ♭VI, ♭VII, ♭III) | Identify: borrowed chord |
| 6.11 | *Advanced:* Chromatic predominants | Neapolitan (♭II6); augmented sixth chords (Italian, French, German) | Identify / Construct |

**Project:** Write a 16-bar piano piece: melody in the right hand, chords in the left. Use a I–vi–ii–V progression with a secondary dominant, and end with an authentic cadence.

---

## Unit 7: Melody, Form and Notation

*Goal: shape melodies, recognize forms, and use the notation conventions of real scores.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 7.1 | Motif and phrase | Motif → phrase → period; antecedent/consequent (question/answer); repetition and sequence | Identify: phrase boundaries |
| 7.2 | Melodic shape | Contour, range, steps vs. leaps (a leap usually recovers by step), the climax note | Write: improve a melody |
| 7.3 | Melody over chords | Chord tones on strong beats, non-chord tones on weak beats; outlining the harmony | Write: compose over a given progression |
| 7.4 | Song forms | Verse/chorus/bridge, AABA (32-bar song form), 12-bar blues, strophic; classical binary, ternary, rondo | Identify: label a section sequence (e.g. AABA) |
| 7.5 | Navigation markings | Repeat signs, 1st/2nd endings, D.C., D.S., Coda, Fine | Identify: the order sections are played in |
| 7.6 | Dynamics and articulation | pp → ff, crescendo/diminuendo, accents, staccato, tenuto, slurs, fermata; piano pedal marks | Identify: meaning of each marking |
| 7.7 | Setting lyrics | Syllables to notes, stressed syllables on strong beats, melismas, hyphens and extenders | Write: set a lyric line (once lyrics are in the writer) |

**Project:** Write a complete song in AABA form with a lead-sheet melody, chord symbols, repeats and a 1st/2nd ending.

---

## Unit 8: Jazz and Lead-Sheet Harmony

*Goal: read and write jazz lead sheets, and understand the harmony behind them.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 8.1 | Reading a lead sheet | Melody + chord symbols + form; what a pianist plays from it; swing (from 2.12) | Identify: interpret symbols and form |
| 8.2 | Extensions and alterations | 9, 11, 13 (from 4.6); alterations ♭9, ♯9, ♯11, ♭13; "alt"; which extensions suit which chord quality (avoid notes) | Identify: notes of C7(♭9), Fmaj7(♯11)… · Construct: spell from a symbol |
| 8.3 | The ii–V–I | Major (Dm7–G7–Cmaj7) and minor (Dø7–G7♭9–Cm6/Cm(maj7)); spotting ii–Vs in any key | Identify: find ii–V–Is in a tune |
| 8.4 | Guide tones | The 3rd and 7th of each chord; smooth guide-tone lines through changes (the 7th falls to the next 3rd) | Write: a guide-tone line over a ii–V–I |
| 8.5 | Piano voicings | Shell voicings (root–3–7), rootless A/B voicings, drop-2 | Write: voice a progression on the grand staff |
| 8.6 | Jazz blues | 12-bar blues with I7–IV7, the ii–V into IV, the turnaround | Write: a blues head with changes |
| 8.7 | Turnarounds and rhythm changes | I–vi–ii–V and its substitutes; the "rhythm changes" form | Identify: turnaround variants |
| 8.8 | Tritone substitution | Replacing V7 with the dominant a tritone away (D♭7 for G7); shared guide tones; chromatic bass | Construct: give the tritone sub |
| 8.9 | Chord–scale relationships | Which scale fits each chord: Dorian over m7, Mixolydian over 7, Lydian over maj7♯11, altered over 7alt (preview of Unit 9) | Identify: scale for a chord |

**Project:** Write a 32-bar AABA lead sheet with ii–V–Is, one tritone sub and a turnaround, then a piano voicing of its A section.

---

## Unit 9: Modes and Other Scales

*Goal: use the modes and symmetric scales that modern and jazz music draws on.*

| # | Lesson | Key ideas | Practice |
|---|---|---|---|
| 9.1 | Modes of the major scale | Ionian, Dorian, Phrygian, Lydian, Mixolydian, Aeolian, Locrian; each as a major/minor scale with one or two degrees changed; from brightest (Lydian) to darkest (Locrian) | Identify: name the mode · Construct: spell any mode from any root |
| 9.2 | Modal harmony | Modal melodies and progressions (Dorian vamps, Mixolydian ♭VII); modal interchange (extends 6.10) | Identify: the mode of a passage |
| 9.3 | Modes of melodic minor | Lydian dominant (4th mode, over 7♯11) and the altered scale (7th mode, over 7alt) | Construct: spell from a chord symbol |
| 9.4 | Symmetric scales | Whole-tone (over 7♯5); diminished: half-whole (over 7♭9), whole-half (over °7) | Construct / Identify |

**Project:** Write a modal tune (e.g. D Dorian) over a two-chord vamp, with chord symbols, avoiding the cadences of major/minor keys.

---

## Ear Training Track 🎧 (alongside Units 1–8, after audio exists)

Ear training works best spread out alongside the written units, not as a separate unit at the end. Each step can start once the unit in brackets is done.

1. **Higher or lower, step or leap** [Unit 1]
2. **Beat and meter**: tap along; duple vs. triple; simple vs. compound [Unit 2]
3. **Rhythmic dictation**: hear a bar, write it in the writer [Unit 2]
4. **Scale degrees**: hear a note in a key and name its degree [Unit 3]
5. **Intervals**: melodic, then harmonic [Unit 4]
6. **Chord qualities**: triads, then seventh chords [Unit 5]
7. **Melodic dictation**: short diatonic melodies [Units 3–4]
8. **Cadences and progressions**: authentic/half/plagal/deceptive; I–IV–V vs. ii–V–I [Unit 6]
9. **Jazz qualities**: maj7 vs. 7 vs. m7 vs. ø7; hearing alterations [Unit 8]

---

## How this maps to the Learning Engine

- **`theory.json`**: one topic per unit, with lessons as its sub-topics (lesson numbers as ids). Worked examples are snippets in the writer's song format, displayed by `notation-engine.js` (see `learning_design.md`).
- **`theory_generators.js`**: Identify and Construct questions in Units 1–5 and 9 can be generated and graded automatically with exact-match answers (accepting enharmonic spellings unless the question is about spelling). These are the best first targets.
- **Write exercises** (Units 6–8) need rule checking, e.g. parallel 5ths or the leading tone not resolving. That's a later phase; until then they can be self-checked against a model answer.
- **Ear 🎧** exercises wait for audio playback.
- **Suggested build order**, following `learning_design.md`'s phases: Units 1–2 (needs only single-staff display) → Units 3–4 → Unit 5 → Units 6–9.
