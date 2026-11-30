// ============ Code tab: the file browser ============
// Browse math/'s own source: a folder tree on the left; on the right the chosen
// file, coloured by highlight.js, with its description and, beside the code, an
// outline of its functions. Picking a function shows its comment, what it calls and
// what calls it (worked out by code/analyze.js from the files themselves).
//
// Addresses live in the URL hash, so the browser's Back button and shared links work:
//   #code                     the overview
//   #code/stories/            a folder
//   #code/stories/stories.js  a file
//   #code/app.js:120          a file, scrolled to line 120
//
// app.js calls init() once, then route(hash) whenever the hash changes while the
// Code tab is showing.
import { crossReference, declarations, fileSummary, languageOf } from './analyze.js';

// highlight.js (with its common languages) from the CDN, loaded the first time a
// file is opened
const HLJS = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js';
const BIG = 150 * 1024;     // larger files are shown as plain text (generated data)
const SHOW_MAX = 60 * 1024; // …and only their start

// The #codePane element everything is drawn into
let root = null;
let list = null;        // code/files.json: { folders, files: [{ path, note }] }
let texts = new Map();  // path → file text (fetched as needed)
let info = null;        // path → analysis with cross-references, once scripts are loaded
let infoReady = null;   // Promise for `info`
// What is showing: a file (path) or an overview (folder), the line from the hash,
// the outline entry that's open, and the file's declarations
let current = { path: null, line: null, symbol: null };
// Elements kept between renders: filter box, tree, side panel, main column, the
// code lines and the outline
let els = {};

// ---------- small helpers ----------
// Escape text for HTML
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JavaScript files, the ones analyze.js reads for functions
const isScript = (p) => /\.(m|c)?js$/.test(p);
// 'stories/blocks/text.js' → 'text.js'
const baseName = (p) => p.replace(/\/$/, '').split('/').pop();
// 'stories/blocks/text.js' → 'stories/blocks/'
const folderOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
// A byte count for people: 812 B, 4.2 KB, 62 KB
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);
// The first sentence of a description, for one-line previews
const firstSentence = (s) => { const m = String(s || '').replace(/\s+/g, ' ').match(/^.*?[.!?](\s|$)/); return (m ? m[0] : s || '').trim(); };
// The hash address of a file, and optionally a line in it
const href = (path, line) => '#code/' + path + (line ? ':' + line : '');

// Element builder, as in stories/dom.js, plus an `html` attribute for trusted
// markup (highlighted code and prose())
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// Comment text → HTML. Blank lines separate blocks. In a block, "- " lines (with
// indented continuation lines) make a list and other lines a paragraph; a block
// whose lines are indented without being a list (an aligned table) keeps its layout.
// `backticks` become code. A short first line with no full stop (a file's title,
// from its "// ==== Title ====" rule) is shown as a lead.
function prose(text) {
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  const blocks = String(text || '').split(/\n\s*\n/).filter((b) => b.trim());
  return blocks.map((block, bi) => {
    const lines = block.split('\n');
    const isItem = (l) => /^\s*[-•]\s/.test(l);
    if (lines.some((l) => /^\s{2,}\S/.test(l)) && !lines.some(isItem)) return `<pre class="cv-pre">${esc(block)}</pre>`;
    if (bi === 0 && lines.length === 1 && lines[0].length < 70 && !/[.:]$/.test(lines[0]) && blocks.length > 1) return `<p class="cv-lead">${inline(lines[0])}</p>`;
    const out = [];
    let para = [], items = null;
    const flush = () => {
      if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
      if (items) out.push(`<ul>${items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`);
      para = []; items = null;
    };
    for (const l of lines) {
      if (isItem(l)) {
        if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; }
        (items ||= []).push(l.replace(/^\s*[-•]\s/, ''));
      } else if (items && /^\s+\S/.test(l)) items[items.length - 1] += ' ' + l.trim();
      else { if (items) flush(); para.push(l.trim()); }
    }
    flush();
    return out.join('');
  }).join('');
}

// A description without its title line, for one-line previews
function bodyOf(text) {
  const blocks = String(text || '').split(/\n\s*\n/).filter((b) => b.trim());
  const titled = blocks.length > 1 && !blocks[0].includes('\n') && blocks[0].length < 70 && !/[.:]$/.test(blocks[0]);
  return titled ? blocks.slice(1).join('\n\n') : text;
}

// Replace an element's children, skipping the null/false left by optional parts
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));

// ---------- loading ----------
// Add a <script> to the page; resolves once it has loaded
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('could not load ' + src));
    document.head.append(s);
  });
}
// Promise of window.hljs, shared by every caller
let hljsReady = null;
// Load highlight.js once. Resolves to null if the CDN can't be reached, and files
// are then shown without colours.
const highlighter = () => (hljsReady ||= loadScript(HLJS).then(() => window.hljs).catch(() => null));

// A file's text, fetched once and kept in `texts`
async function fetchText(path) {
  if (!texts.has(path)) {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
    texts.set(path, await r.text());
  }
  return texts.get(path);
}

// Every script (and the Markdown notes) is fetched once, so the overview can show
// each file's summary and the outline can say what calls what across files
function analyseAll() {
  infoReady ||= Promise.all(list.files.filter((f) => isScript(f.path) || /\.(md|html)$/.test(f.path)).map((f) => fetchText(f.path).catch(() => '')))
    .then(() => {
      info = crossReference(list.files.filter((f) => isScript(f.path)).map((f) => ({ path: f.path, text: texts.get(f.path) || '' })));
      return info;
    });
  return infoReady;
}

// A file's description from files.json (for files that can't hold a comment)
const noteOf = (path) => (list.files.find((f) => f.path === path) || {}).note || '';
// What to say about a file: its files.json note, else its own opening comment
const summaryOf = (path) => noteOf(path) || (texts.has(path) ? fileSummary(path, texts.get(path)) : '');

// ---------- the tree ----------
// files.json's flat list of paths → nested { dirs: { name: node }, files: [path] }
function buildTree() {
  const tree = { dirs: {}, files: [] };
  for (const f of list.files) {
    const parts = f.path.split('/');
    let node = tree;
    for (const dir of parts.slice(0, -1)) node = node.dirs[dir] ||= { dirs: {}, files: [] };
    node.files.push(f.path);
  }
  return tree;
}

// The small badge before a file name: JS, {}, MD, <> or #
function fileIcon(path) {
  const ext = path.slice(path.lastIndexOf('.') + 1);
  return h('span', { class: 'cv-ext cv-ext-' + ext, 'aria-hidden': 'true' }, { js: 'JS', mjs: 'JS', cjs: 'JS', json: '{}', md: 'MD', html: '<>', css: '#' }[ext] || '·');
}

// Draw the tree. Folders on the way to the current file are open, and with filter
// text only matching paths (and the folders holding them) are listed.
function renderTree(filter) {
  const q = (filter || '').trim().toLowerCase();
  const match = (p) => !q || p.toLowerCase().includes(q);
  const tree = buildTree();
  const folderLink = (path, label) => h('a', { class: 'cv-folder-link', href: '#code/' + path, title: list.folders[path] ? firstSentence(list.folders[path]) : null }, label);
  const fileLink = (p) => h('a', { class: 'cv-file' + (p === current.path ? ' active' : ''), href: href(p), title: firstSentence(bodyOf(noteOf(p))) || null, 'data-path': p }, fileIcon(p), h('span', {}, baseName(p)));
  function dirNode(node, prefix) {
    const kids = [];
    for (const name of Object.keys(node.dirs).sort()) {
      const path = prefix + name + '/';
      const sub = dirNode(node.dirs[name], path);
      if (!sub.length && q) continue;
      const open = !!q || (current.path || '').startsWith(path) || current.folder === path || !current.path;
      kids.push(h('details', { class: 'cv-dir', open }, h('summary', {}, h('span', { class: 'cv-caret', 'aria-hidden': 'true' }), folderLink(path, name + '/')), h('div', { class: 'cv-dir-body' }, sub)));
    }
    for (const p of node.files.filter(match)) kids.push(fileLink(p));
    return kids;
  }
  fill(els.tree, h('a', { class: 'cv-folder-link cv-root' + (current.path == null && !current.folder ? ' active' : ''), href: '#code' }, 'math/'), ...dirNode(tree, ''));
}

// ---------- routing ----------
// Show whatever a #code… hash points to: the overview, a folder, a file, or a line
// in the file already showing (scrolled to without redrawing). app.js calls this on
// every hash change while the Code tab is open.
export async function route(hash) {
  if (!ready) return;
  await ready;
  if (!list) return;
  const m = String(hash || '').match(/^#code(?:\/(.*?))?(?::(\d+))?$/);
  const target = m && m[1] ? decodeURIComponent(m[1]) : '';
  const line = m && m[2] ? Number(m[2]) : null;
  if (!target || target.endsWith('/')) {
    current = { path: null, folder: target, line: null, symbol: null };
    renderTree(els.filter.value);
    await renderOverview(target);
  } else if (list.files.some((f) => f.path === target)) {
    const same = current.path === target;
    current = { path: target, folder: null, line, symbol: null };
    renderTree(els.filter.value);
    if (same && els.lines) { focusLine(line); return; }
    await renderFile(target, line);
  } else {
    current = { path: null, folder: null, line: null, symbol: null };
    renderTree(els.filter.value);
    fill(els.main, h('div', { class: 'cv-empty' }, `No file called ${target} here. `, h('a', { href: '#code' }, 'Back to the overview')));
  }
  if (els.side.open !== undefined && window.matchMedia('(max-width: 860px)').matches) els.side.open = false;
}

// ---------- overview pages (math/ and its folders) ----------
// An overview page for math/ or one of its folders: the folder's description, then
// a card for each subfolder and file with its first sentence.
async function renderOverview(folder) {
  fill(els.main, h('div', { class: 'cv-loading' }, 'Reading the files…'));
  await analyseAll();
  if (current.path != null || current.folder !== folder) return; // moved on meanwhile
  const inFolder = (p) => folderOf(p) === folder;
  const subfolders = [...new Set(list.files.map((f) => f.path).filter((p) => p.startsWith(folder) && p.slice(folder.length).includes('/')).map((p) => folder + p.slice(folder.length).split('/')[0] + '/'))].sort();
  const crumbs = breadcrumbs(folder);
  const card = (path, isDir) => {
    const text = isDir ? list.folders[path] : summaryOf(path);
    const sym = !isDir && info && info.get(path);
    const meta = isDir ? `${list.files.filter((f) => f.path.startsWith(path)).length} files`
      : [texts.has(path) ? `${texts.get(path).split('\n').length} lines` : null, sym && sym.symbols.some((s) => s.kind === 'function') ? ((n) => `${n} function${n === 1 ? '' : 's'}`)(sym.symbols.filter((s) => s.kind === 'function').length) : null].filter(Boolean).join(' · ');
    return h('a', { class: 'cv-card' + (isDir ? ' dir' : ''), href: '#code/' + path },
      h('div', { class: 'cv-card-head' }, isDir ? h('span', { class: 'cv-ext cv-ext-dir', 'aria-hidden': 'true' }, '▸') : fileIcon(path), h('span', { class: 'cv-card-name' }, isDir ? baseName(path) + '/' : baseName(path)), h('span', { class: 'cv-card-meta' }, meta)),
      h('div', { class: 'cv-card-text' }, firstSentence(bodyOf(text)) || ''));
  };
  fill(els.main,
    h('header', { class: 'cv-head' },
      crumbs,
      h('h2', { class: 'cv-title' }, folder ? folder : 'How Kosmos is built'),
      h('div', { class: 'cv-summary', html: prose(list.folders[folder] || '') }),
      !folder ? h('div', { class: 'cv-summary cv-howto', html: prose('Pick a folder or file on the left. Each file opens with its own description; beside the code, *In this file* lists its functions. Choose one to see its comment, what it calls and what calls it, and click any of those to jump there. Line numbers are links you can share.').replace(/\*(.*?)\*/g, '<em>$1</em>') }) : null),
    subfolders.length ? h('section', { class: 'cv-section' }, h('h3', {}, 'Folders'), h('div', { class: 'cv-cards' }, subfolders.map((p) => card(p, true)))) : null,
    h('section', { class: 'cv-section' }, h('h3', {}, 'Files'), h('div', { class: 'cv-cards' }, list.files.filter((f) => inFolder(f.path)).map((f) => card(f.path, false)))));
  window.scrollTo(0, 0);
}

// "math / stories / stories.js", with each folder a link
function breadcrumbs(path) {
  const parts = path.split('/').filter(Boolean);
  const out = [h('a', { href: '#code' }, 'math')];
  let acc = '';
  parts.forEach((p, i) => {
    const isFile = i === parts.length - 1 && !path.endsWith('/');
    acc += p + (isFile ? '' : '/');
    out.push(h('span', { class: 'cv-sep' }, '/'), isFile ? h('span', {}, p) : h('a', { href: '#code/' + acc }, p));
  });
  return h('nav', { class: 'cv-crumbs', 'aria-label': 'Path' }, out);
}

// ---------- a file ----------
// Highlighted HTML → one string per line, closing and reopening any <span> that
// crosses a line break (multi-line comments and strings)
function splitLines(html) {
  const out = [];
  const open = [];
  let cur = '';
  for (const m of html.matchAll(/(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+)/g)) {
    if (m[1]) { open.push(m[1]); cur += m[1]; }
    else if (m[2]) { open.pop(); cur += m[2]; }
    else if (m[3]) { out.push(cur + '</span>'.repeat(open.length)); cur = open.join(''); }
    else cur += m[4];
  }
  out.push(cur);
  return out;
}

// Open a file: fetch and colour it, then draw its header, the numbered lines and the
// outline. Declarations come from this file alone, straight away; "calls" and
// "called by" fill in once every script has been read (analyseAll).
async function renderFile(path, line) {
  fill(els.main, h('div', { class: 'cv-loading' }, `Opening ${path}…`));
  let text;
  try { text = await fetchText(path); } catch (e) { fill(els.main, h('div', { class: 'cv-empty' }, `Couldn't load ${path} (${e.message}).`)); return; }
  const hl = await highlighter();
  if (current.path !== path) return;
  const lang = languageOf(path);
  const big = text.length > BIG;
  const shown = big ? text.slice(0, SHOW_MAX) : text;
  let lines;
  if (hl && lang && !big) {
    try { lines = splitLines(hl.highlight(shown, { language: lang, ignoreIllegals: true }).value); } catch (e) { lines = null; }
  }
  if (!lines) lines = shown.split('\n').map(esc);
  if (lines.length && lines[lines.length - 1] === '' && shown.endsWith('\n')) lines.pop();

  // Declarations straight away (one file); cross-references once every script is read
  const decl = isScript(path) ? declarations(path, text) : { symbols: [], imports: [], sections: [] };
  current.decl = decl;
  const defLines = new Map(decl.symbols.map((s) => [s.line, s]));
  const rows = lines.map((l, i) => {
    const n = i + 1;
    const def = defLines.get(n);
    return `<div class="cl${def ? ' def' : ''}" id="L${n}" data-n="${n}"><a class="cn" href="${href(path, n)}" aria-label="Line ${n}">${n}</a><span class="cc">${l || ' '}</span></div>`;
  }).join('');

  const codeBox = h('div', { class: 'cv-code hljs', html: rows });
  els.lines = codeBox;
  const outline = h('aside', { class: 'cv-outline', 'aria-label': 'In this file' });
  els.outline = outline;
  const relations = h('div', { class: 'cv-relations' });
  fill(els.main,
    h('header', { class: 'cv-head' },
      breadcrumbs(path),
      h('h2', { class: 'cv-title' }, baseName(path)),
      h('div', { class: 'cv-meta' }, [lang ? { javascript: 'JavaScript', json: 'JSON', xml: 'HTML', markdown: 'Markdown', css: 'CSS' }[lang] || lang : 'Text', `${text.split('\n').length} lines`, kb(new Blob([text]).size)].join(' · '),
        h('a', { class: 'cv-raw', href: path, target: '_blank', rel: 'noopener' }, 'Open raw ↗')),
      h('div', { class: 'cv-summary', html: prose(summaryOf(path)) }),
      relations),
    big ? h('div', { class: 'cv-note' }, `This is generated data (${kb(text.length)}), so it's shown without colours, and only its first ${kb(SHOW_MAX)}.`) : null,
    h('div', { class: 'cv-body' + (decl.symbols.length ? '' : ' no-outline') }, decl.symbols.length ? outline : null, codeBox));

  renderOutline(path, decl.symbols, null);
  focusLine(line, true);
  if (isScript(path) || path.endsWith('.html')) {
    analyseAll().then((all) => {
      if (current.path !== path) return;
      const fi = all.get(path);
      if (fi) renderOutline(path, fi.symbols, fi);
      renderRelations(relations, path, fi);
      if (current.line) selectSymbolAt(current.line, false);
    });
  }
}

// Imports / imported by / the shared globals this file defines or uses
function renderRelations(box, path, fi) {
  const chips = (label, paths) => paths.length ? h('div', { class: 'cv-rel' }, h('span', { class: 'cv-rel-label' }, label), paths.map((p) => h('a', { class: 'cv-chip', href: href(p) }, p))) : null;
  const usesGlobals = [...info.values()].filter((o) => o.global && o.globalUsers.includes(path)).map((o) => o.path);
  fill(box, [
    fi ? chips('Imports', [...new Set(fi.imports.map((i) => i.from))]) : null,
    fi ? chips('Imported by', fi.importedBy) : null,
    fi && fi.global ? chips(`Defines the global ${fi.global}, used by`, fi.globalUsers) : null,
    chips('Uses the shared scripts', usesGlobals)
  ].filter(Boolean));
}

// The outline: every top-level declaration, with its comment and connections
function renderOutline(path, symbols, fi) {
  if (!els.outline) return;
  const sections = (fi || current.decl || {}).sections || [];
  const items = symbols.map((s) => {
    const kind = { function: 'fn', object: 'obj', class: 'class', value: 'const' }[s.kind];
    const detail = h('div', { class: 'cv-sym-detail' });
    const item = h('div', { class: 'cv-sym', 'data-line': s.line },
      h('a', { class: 'cv-sym-head', href: href(path, s.line) },
        h('span', { class: 'cv-kind cv-kind-' + kind }, kind),
        h('span', { class: 'cv-sym-name' }, s.name),
        s.exported ? h('span', { class: 'cv-exp', title: 'Exported: other files can import it' }, 'export') : null,
        h('span', { class: 'cv-sym-line' }, s.line)),
      s.doc ? h('div', { class: 'cv-sym-brief' }, firstSentence(bodyOf(s.doc))) : null,
      detail);
    item._sym = s;
    item._detail = () => {
      const link = (c) => {
        const target = info && info.get(c.path);
        const sym = target && target.symbols.find((x) => x.name === c.name);
        const where = c.path === path ? '' : c.path + ' · ';
        return h('a', { class: 'cv-chip', href: href(c.path, c.line || (sym && sym.line)) }, where + (c.name || 'top level') + (c.line ? ` :${c.line}` : ''));
      };
      fill(detail,
        s.doc ? h('div', { class: 'cv-doc', html: prose(s.doc) }) : h('div', { class: 'cv-doc muted' }, 'No comment.'),
        h('div', { class: 'cv-sym-range' }, `Lines ${s.line}–${s.end}`),
        fi ? h('div', { class: 'cv-rel' }, h('span', { class: 'cv-rel-label' }, 'Calls'), s.calls.length ? s.calls.map(link) : h('span', { class: 'muted' }, 'nothing defined in these files')) : null,
        fi ? h('div', { class: 'cv-rel' }, h('span', { class: 'cv-rel-label' }, 'Called by'), s.calledBy.length ? s.calledBy.map(link) : h('span', { class: 'muted' }, s.exported ? 'nothing in these files (exported for other uses)' : 'nothing found')) : h('div', { class: 'muted' }, 'Working out what calls what…'));
    };
    return item;
  });
  // Group headings from the file's section rules, placed before the first declaration under each
  const list = [];
  let si = 0;
  items.forEach((item) => {
    let title = null;
    while (si < sections.length && sections[si].line < item._sym.line) title = sections[si++].title;
    if (title) list.push(h('div', { class: 'cv-group' }, title));
    list.push(item);
  });
  fill(els.outline, h('div', { class: 'cv-outline-head' }, 'In this file', h('span', {}, `${symbols.length}`)), h('div', { class: 'cv-syms' }, list));
  if (current.symbol) {
    const again = items.find((i) => i._sym.name === current.symbol);
    if (again) openSymbol(again, false);
  }
}

// Open an outline entry: show its comment and connections, and shade its lines in
// the code
function openSymbol(item, scrollOutline) {
  els.outline.querySelectorAll('.cv-sym.open').forEach((x) => x.classList.remove('open'));
  item.classList.add('open');
  item._detail();
  current.symbol = item._sym.name;
  // Shade the symbol's lines in the code
  els.lines.querySelectorAll('.cl.in').forEach((x) => x.classList.remove('in'));
  for (let n = item._sym.line; n <= item._sym.end; n++) { const row = els.lines.querySelector('#L' + n); if (row) row.classList.add('in'); }
  if (scrollOutline) item.scrollIntoView({ block: 'nearest' });
}

// The declaration a line belongs to, opened in the outline
function selectSymbolAt(line, scrollOutline) {
  if (!els.outline) return;
  const items = [...els.outline.querySelectorAll('.cv-sym')];
  const item = items.find((i) => line >= i._sym.line && line <= i._sym.end);
  if (item) openSymbol(item, scrollOutline);
}

// Scroll to a line (a third of the way down the screen) and mark it
function focusLine(line, instant) {
  if (!els.lines) return;
  els.lines.querySelectorAll('.cl.hit').forEach((x) => x.classList.remove('hit'));
  current.line = line;
  if (!line) { window.scrollTo(0, 0); return; }
  const row = els.lines.querySelector('#L' + line);
  if (!row) return;
  row.classList.add('hit');
  selectSymbolAt(line, true);
  const top = window.scrollY + row.getBoundingClientRect().top - window.innerHeight * 0.3;
  window.scrollTo({ top: Math.max(0, top), behavior: instant ? 'auto' : 'smooth' });
}

// ---------- mounting ----------
// Promise for the file list; route() waits for it
let ready = null;
// Called by app.js when the Code tab first opens; later calls return the same promise
export function init(el) {
  ready ||= setup(el);
  return ready;
}

// Build the two columns (tree and page) and load code/files.json
async function setup(el) {
  root = el;
  els.filter = h('input', { class: 'cv-filter', type: 'search', placeholder: 'Filter files', 'aria-label': 'Filter files', oninput: () => renderTree(els.filter.value) });
  els.tree = h('nav', { class: 'cv-tree', 'aria-label': 'Files' });
  // On a phone the tree folds into a "Files" panel above the page
  els.side = h('details', { class: 'cv-side', open: true }, h('summary', { class: 'cv-side-toggle' }, 'Files'), els.filter, els.tree);
  els.main = h('section', { class: 'cv-main' });
  fill(root, h('div', { class: 'cv' }, els.side, els.main));
  try {
    const r = await fetch('code/files.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    list = await r.json();
  } catch (e) {
    fill(els.main, h('div', { class: 'cv-empty' }, `Couldn't load the file list (${e.message}).`));
    return;
  }
  if (window.matchMedia('(max-width: 860px)').matches) els.side.open = false;
  renderTree('');
}
