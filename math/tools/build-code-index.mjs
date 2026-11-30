// Writes math/code/files.json, the list of files the Code tab can show. Run from the
// repo root after adding, moving or deleting a file:
//
//   node math/tools/build-code-index.mjs           (write the list)
//   node math/tools/build-code-index.mjs --check   (exit 1 if the list is out of date;
//                                                    check-stories.mjs runs this check too)
//
// A static site can't list its own folders, so the Code tab needs this list. Only
// paths and descriptions are stored: the tab fetches each file itself, so what it
// shows (code, functions, what calls what) is always current.
//
// Files describe themselves with their opening comment. Folders, and files that
// can't hold a comment (JSON), get their description from NOTES below.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// math/, the folder whose files are listed
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Where the list is written
const OUT = join(ROOT, 'code', 'files.json');
// Files left out of the list (the list itself)
const SKIP = new Set(['code/files.json']);

// Descriptions for folders ('' is math/ itself) and for files without comments
const NOTES = {
  '': 'Kosmos: A Mathematical Voyage. A static site with no framework and no build step: plain HTML and CSS, and JavaScript as native ES modules, served by GitHub Pages. index.html loads app.js, which runs the tabs and imports everything else.',
  'practice/': 'The Algebra and Arithmetic tabs. Each subject has a JSON file of Learn content (concepts and worked examples) and a module of problem generators for Practice, registered in subjects.js.',
  'stories/': 'The Stories tab: the timeline home and the lesson player. A lesson is a list of steps; the player reveals them one beat per press of Next and waits while a problem, question or diagram is unfinished.',
  'stories/blocks/': 'One module per family of step types (scene, problem, dialogue, …). index.js lists them and documents the contract between a step type and the player.',
  'stories/widgets/': 'The interactive diagrams lessons embed, one file each, listed in index.js.',
  'lessons/': 'Lesson content as data: index.json is the 55-lesson timeline, and each built lesson has its own file with its steps, characters, pictures and sources.',
  'tools/': 'Node scripts run by hand from the repo root: the lesson validator, the browser walk-through, the map builder and this file list.',
  'code/': 'The Code tab you are reading: a file browser that colours the source, lists each file\'s functions with their comments, and works out what calls what.',
  'package.json': 'Marks every .js file in math/ as an ES module for Node, so the tools in tools/ can import the app\'s own code. Browsers ignore it.',
  'map-data.json': 'Coastlines, lakes and rivers for the pixel maps, built from Natural Earth by tools/build-map.mjs and compressed. Generated: don\'t edit by hand.',
  'practice/algebra.json': 'Learn content for the Algebra tab: for each topic, its concepts with explanations and worked examples (KaTeX math in \\( \\)).',
  'practice/arithmetic.json': 'Learn content for the Arithmetic tab: for each topic, its concepts with explanations and worked examples.',
  'lessons/index.json': 'The timeline: the six Acts, the strands (algebra, geometry, physics, …) and all 55 lessons with their year, place, people and order. "built": true marks a lesson that has its own file here.'
};

// Every file under a folder, as paths relative to math/, skipping dotfiles
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.') || name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(relative(ROOT, full).split('\\').join('/'));
  }
  return out;
}

// The list to write: { folders: notes, files: [{ path, note? }] }. Lesson files get
// a note made from their timeline entry.
export function buildList() {
  const lessons = JSON.parse(readFileSync(join(ROOT, 'lessons', 'index.json'), 'utf8')).lessons;
  const files = walk(ROOT).filter((p) => !SKIP.has(p)).map((path) => {
    let note = NOTES[path];
    const lesson = path.match(/^lessons\/(.+)\.json$/);
    if (!note && lesson) {
      const l = lessons.find((x) => x.id === lesson[1]);
      if (l) note = `Lesson ${l.order}, “${l.title}” (${l.place}, ${l.year}): its role, goals, characters, steps and sources.`;
    }
    return note ? { path, note } : { path };
  });
  const folders = Object.fromEntries(Object.entries(NOTES).filter(([k]) => k === '' || k.endsWith('/')));
  return { folders, files };
}

// The list as it's written to disk (also what --check compares against)
const text = (list) => JSON.stringify(list, null, 2) + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = text(buildList());
  if (process.argv.includes('--check')) {
    let have = '';
    try { have = readFileSync(OUT, 'utf8'); } catch (e) { /* missing */ }
    if (have !== want) { console.error('✗ code/files.json is out of date: run node math/tools/build-code-index.mjs'); process.exit(1); }
    console.log('✓ code/files.json is up to date');
  } else {
    writeFileSync(OUT, want);
    console.log(`✓ wrote code/files.json: ${buildList().files.length} files`);
  }
}

export { OUT, text };
