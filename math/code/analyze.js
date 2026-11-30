// ============ Code tab: source analysis ============
// Reads a source file's text and finds what the Code tab shows beside it: the file's
// summary, its top-level functions and constants (with the comment above each), its
// imports, and across all files, what each function calls and what calls it.
//
// It is a pattern-based reader written for this codebase's style, not a full
// JavaScript parser: declarations are found by their indentation (column 0, or 2
// inside a `(function () { … })()` wrapper), and references by name. Strings and
// comments are blanked out first so names inside them don't count.
//
// Pure functions, no DOM: code/viewer.js uses them in the browser, and they can be
// tried in Node.

// ---------- language and summary ----------

// The highlight.js language name for a path, or null for plain text
export function languageOf(path) {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return { js: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json', html: 'xml', css: 'css', md: 'markdown', sh: 'bash' }[ext] || null;
}

// JavaScript files (.js, .mjs, .cjs): the only ones with declarations to find
const isScript = (path) => /\.(m|c)?js$/.test(path);

// Comment lines → readable text: drops the // or /* markers and decorative rules
// like "// ============ Title ============", keeping the title
function cleanComment(lines) {
  return lines
    .map((l) => l.trim().replace(/^\/\*\*?|\*\/$/g, '').replace(/^\*\s?/, '').replace(/^\/\/\s?/, ''))
    .map((l) => l.replace(/^[=\-]{3,}\s*(.*?)\s*[=\-]{3,}$/, '$1\n').replace(/^[=\-]{3,}$/, ''))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The file's own description: its opening comment (scripts), its first <!-- --> or
// leading comment (HTML), or its first paragraph under the title (Markdown)
export function fileSummary(path, text) {
  if (isScript(path)) {
    const lines = text.split('\n');
    const out = [];
    for (const l of lines) {
      if (/^\s*(\/\/|\/\*|\*)/.test(l)) out.push(l);
      else if (l.trim() === '' && !out.length) continue;
      else break;
    }
    const own = cleanComment(out);
    if (own) return own;
    // A one-thing file (a diagram, say) can leave the description to that thing's comment
    const first = declarations(path, text).symbols.find((s) => s.exported && s.doc);
    return first ? first.doc : '';
  }
  if (path.endsWith('.html')) {
    const m = text.match(/<!--([\s\S]*?)-->/);
    return m ? m[1].trim().replace(/\n\s*/g, '\n') : '';
  }
  if (path.endsWith('.md')) {
    // the first paragraph of real text: not a heading, rule, list or one-line tagline
    const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^(#|---|\||- |\d+\. |```)/.test(p) && p.length > 60);
    return (paras[0] || '').replace(/\*\*?/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  }
  return '';
}

// ---------- blanking strings and comments ----------

// Returns the text with every comment and string/regex literal replaced by spaces
// (newlines kept), so line numbers still match and names inside them are ignored.
// Code inside template-literal ${ … } is kept, since it can call functions.
export function codeOnly(text) {
  const out = text.split('');
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0;
  const n = text.length;
  const stack = []; // open template literals: the brace depth at which each ${ … } closes
  let depth = 0;
  // A slash starts a regex (not a division) after these characters
  const regexAfter = /[(,=:[!&|?{};+\-*%<>~^]$/;
  let lastSig = '';
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') { const e = text.indexOf('\n', i); const end = e < 0 ? n : e; blank(i, end); i = end; continue; }
    if (c === '/' && d === '*') { const e = text.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; blank(i, end); i = end; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      blank(i, j + 1); i = j + 1; lastSig = 'x'; continue;
    }
    if (c === '`' || (c === '}' && stack.length && depth - 1 === stack[stack.length - 1])) {
      // scan template text up to the closing backtick or the next ${
      if (c === '}') { stack.pop(); depth--; }
      let j = i + 1;
      for (;;) {
        if (j >= n) break;
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '`') break;
        if (text[j] === '$' && text[j + 1] === '{') break;
        j++;
      }
      if (text[j] === '$') { blank(i, j + 2); stack.push(depth); depth++; i = j + 2; lastSig = '{'; continue; }
      blank(i, j + 1); i = j + 1; lastSig = 'x'; continue;
    }
    if (c === '/' && (lastSig === '' || regexAfter.test(lastSig) || /\breturn\s*$/.test(text.slice(Math.max(0, i - 8), i)))) {
      let j = i + 1, inClass = false;
      while (j < n && text[j] !== '\n') {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '[') inClass = true;
        else if (text[j] === ']') inClass = false;
        else if (text[j] === '/' && !inClass) break;
        j++;
      }
      blank(i, j + 1); i = j + 1; lastSig = 'x'; continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
  return out.join('');
}

// ---------- declarations ----------

// Finds top-level declarations. Returns { symbols, imports, wrapped }:
//   symbols: [{ name, kind, line, end, doc, exported, isDefault }] (lines are 1-based)
//   imports: [{ from, names: [{ imported, local }], namespace, def }]
//   wrapped: true when the file is a classic script wrapped in (function () { … })()
export function declarations(path, text) {
  if (!isScript(path)) return { symbols: [], imports: [], wrapped: false, sections: [] };
  const lines = text.split('\n');
  const code = codeOnly(text).split('\n');
  const wrapped = code.some((l) => /^(var \w+ = |const \w+ = )?\(function\s*\(\)\s*\{/.test(l));
  const pad = wrapped ? '  ' : '';
  const declRe = new RegExp(`^${pad}(export\\s+)?(default\\s+)?(?:async\\s+)?(function\\*?\\s+(\\w+)|(?:const|let|var)\\s+(\\w+)\\s*=\\s*(.*)|class\\s+(\\w+))`);
  const wrapperRe = /^(var|const) (\w+) = \(function/;
  const symbols = [];
  code.forEach((l, i) => {
    if (wrapperRe.test(l)) return;
    const m = l.match(declRe);
    if (!m) return;
    const name = m[4] || m[5] || m[7];
    const rhs = (m[6] || '').trim();
    let kind = m[4] ? 'function' : m[7] ? 'class' : 'value';
    if (kind === 'value') {
      if (/^(async\s+)?(function\b|\(?[\w\s,{}=[\]]*\)?\s*=>|\w+\s*=>)/.test(rhs)) kind = 'function';
      else if (/^\{/.test(rhs)) kind = 'object';
    }
    symbols.push({ name, kind, line: i + 1, exported: !!m[1], isDefault: !!m[2], doc: '' });
  });
  // Doc: the comment lines directly above (no blank line between), stopping at a
  // section rule like "// ---------- persistence ----------", which titles a group
  // of declarations rather than describing this one
  const ruleRe = /^\s*\/\/\s*[=\-]{3,}\s*(.*?)\s*[=\-]{3,}\s*$/;
  for (const s of symbols) {
    const docLines = [];
    let k = s.line - 2;
    for (; k >= 0 && /^\s*(\/\/|\/\*|\*)/.test(lines[k]) && !ruleRe.test(lines[k]); k--) docLines.unshift(lines[k]);
    if (k >= 0 && ruleRe.test(lines[k])) k--;
    s.docStart = k + 2;
    s.doc = cleanComment(docLines);
    // …or a comment at the end of the declaration's own line: `let texts = new Map(); // path → text`
    if (!s.doc) {
      const src = lines[s.line - 1], blanked = code[s.line - 1];
      const at = src.indexOf('//', blanked.trimEnd().length);
      if (at >= 0) s.doc = src.slice(at + 2).trim();
    }
  }
  // Sections: rule lines at the declarations' indentation, after the file's opening comment
  const sections = [];
  const firstCode = lines.findIndex((l) => l.trim() !== '' && !/^\s*(\/\/|\/\*|\*)/.test(l));
  lines.forEach((l, i) => {
    const m = l.match(ruleRe);
    if (m && i > firstCode && l.startsWith(pad) && !/^\s/.test(l.slice(pad.length)) && m[1]) sections.push({ title: m[1], line: i + 1 });
  });
  // End: the line before the next declaration's comment, minus trailing blank lines
  // A plain statement at the declarations' indentation (not a closing bracket), like
  // `return { … }` at the end of a wrapper or a final addEventListener, also ends one.
  const statementAt = (i) => {
    const l = code[i];
    if (!l.startsWith(pad) || /^\s/.test(l.slice(pad.length)) || l.trim() === '') return false;
    return !/^[\]})]/.test(l.slice(pad.length)) && !declRe.test(l);
  };
  symbols.forEach((s, k) => {
    let end = k + 1 < symbols.length ? symbols[k + 1].docStart - 1 : lines.length;
    for (let i = s.line; i < end; i++) if (statementAt(i)) { end = i; break; }
    while (end > s.line && (lines[end - 1].trim() === '' || /^\s*\/\//.test(lines[end - 1]))) end--;
    s.end = end;
  });
  // export { a, b } lists and `export default name`
  const exportList = text.match(/^export\s*\{([^}]*)\}/m);
  if (exportList) exportList[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).forEach((nm) => { const s = symbols.find((x) => x.name === nm); if (s) s.exported = true; });
  const exportDefault = text.match(/^export default (\w+);?\s*$/m);
  if (exportDefault) { const s = symbols.find((x) => x.name === exportDefault[1]); if (s) { s.exported = true; s.isDefault = true; } }

  // ES imports
  const imports = [];
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
  const importRe = /^import\s+(?:(\w+)\s*,?\s*)?(?:\*\s+as\s+(\w+)\s*)?(?:\{([^}]*)\}\s*)?from\s+['"]([^'"]+)['"]/gm;
  let m;
  while ((m = importRe.exec(text))) {
    if (!m[4].startsWith('.')) continue; // node: built-ins and packages
    imports.push({
      from: resolvePath(dir, m[4]),
      def: m[1] || null,
      namespace: m[2] || null,
      names: (m[3] || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
        const [imported, local] = x.split(/\s+as\s+/);
        return { imported, local: local || imported };
      })
    });
  }
  return { symbols, imports, wrapped, sections };
}

// './x.js' relative to 'stories/blocks/' → 'stories/blocks/x.js'; '../dom.js' → 'stories/dom.js'
export function resolvePath(dir, rel) {
  const parts = dir.split('/').filter(Boolean);
  for (const seg of rel.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

// The global a classic script defines (var PixelArt = (function…, or window.X = …)
function globalOf(text) {
  const m = text.match(/^var (\w+) = \(function/m) || text.match(/window\.(\w+)\s*=\s*\w+;?\s*$/m);
  return m ? m[1] : null;
}

// ---------- cross-references ----------

// files: [{ path, text }] → Map path → {
//   summary, symbols (each with calls: [{ path, name }] and calledBy: [{ path, name, line }]),
//   imports, importedBy: [path], global, globalUsers: [path] }
// A reference counts when a symbol's name appears (as a whole word, not after a dot)
// inside another symbol's lines, or NS.name for `import * as NS`.
export function crossReference(files) {
  const info = new Map();
  for (const f of files) {
    const d = declarations(f.path, f.text);
    info.set(f.path, {
      path: f.path, summary: fileSummary(f.path, f.text), ...d,
      code: isScript(f.path) ? codeOnly(f.text).split('\n') : [],
      importedBy: [], global: isScript(f.path) ? globalOf(f.text) : null, globalUsers: []
    });
    for (const s of d.symbols) { s.calls = []; s.calledBy = []; }
  }
  const owner = (fi, line) => fi.symbols.find((s) => line >= s.line && line <= s.end) || null;
  // Names a symbol declares for itself (parameters, local variables, inner functions):
  // inside that symbol, those names don't refer to the top-level ones
  const localNames = (fi, sym) => {
    const names = new Set();
    const body = fi.code.slice(sym.line - 1, sym.end).join('\n');
    const first = fi.code[sym.line - 1];
    const params = first.slice(first.indexOf(sym.name) + sym.name.length).match(/\(([^)]*)\)/);
    const idents = (src) => (src.match(/[A-Za-z_$][\w$]*/g) || []);
    const splitParams = (src) => src.split(',').map((p) => p.split('=')[0]).forEach((p) => idents(p).forEach((n) => names.add(n)));
    if (params) splitParams(params[1]);
    for (const m of body.matchAll(/\b(?:const|let|var)\s+([\w$]+|\{[^}]*\}|\[[^\]]*\])/g)) idents(m[1]).forEach((n) => names.add(n));
    for (const m of body.matchAll(/\bfunction\s*([\w$]*)\s*\(([^)]*)\)/g)) { if (m[1]) names.add(m[1]); splitParams(m[2]); }
    for (const m of body.matchAll(/\(([^()]*)\)\s*=>|([\w$]+)\s*=>/g)) splitParams(m[1] ?? m[2] ?? '');
    for (const m of body.matchAll(/\bcatch\s*\((\w+)\)/g)) names.add(m[1]);
    names.delete(sym.name);
    return names;
  };
  const escape = (s) => s.replace(/[$]/g, '\\$');
  for (const fi of info.values()) {
    if (!fi.code.length) continue;
    // name in this file → the symbol it refers to
    const targets = [];
    for (const s of fi.symbols) targets.push({ re: new RegExp(`(?<![\\w$.])${escape(s.name)}(?![\\w$])(?!\\s*:(?!:))`), local: s.name, path: fi.path, sym: s });
    for (const imp of fi.imports) {
      const src = info.get(imp.from);
      if (!src) continue;
      if (!src.importedBy.includes(fi.path)) src.importedBy.push(fi.path);
      for (const nm of imp.names) {
        const sym = src.symbols.find((s) => s.name === nm.imported && s.exported);
        if (sym) targets.push({ re: new RegExp(`(?<![\\w$.])${escape(nm.local)}(?![\\w$])(?!\\s*:(?!:))`), local: nm.local, path: src.path, sym });
      }
      if (imp.def) {
        const sym = src.symbols.find((s) => s.isDefault);
        if (sym) targets.push({ re: new RegExp(`(?<![\\w$.])${escape(imp.def)}(?![\\w$])(?!\\s*:(?!:))`), local: imp.def, path: src.path, sym });
      }
      if (imp.namespace) {
        for (const sym of src.symbols.filter((s) => s.exported)) targets.push({ re: new RegExp(`(?<![\\w$.])${escape(imp.namespace)}\\.${escape(sym.name)}(?![\\w$])`), local: imp.namespace, path: src.path, sym });
      }
    }
    const shadows = new Map(fi.symbols.map((s) => [s, localNames(fi, s)]));
    fi.code.forEach((l, i) => {
      const line = i + 1;
      if (/^\s*import\s/.test(l)) return;
      const from = owner(fi, line);
      const shadowed = from ? shadows.get(from) : null;
      for (const t of targets) {
        if (t.sym === from && t.path === fi.path) continue; // a symbol's own lines
        if (t.path === fi.path && t.sym.line === line) continue; // its declaration
        if (shadowed && shadowed.has(t.local)) continue; // a parameter or local of the same name
        if (!t.re.test(l)) continue;
        const caller = { path: fi.path, name: from ? from.name : null, line };
        if (!t.sym.calledBy.some((c) => c.path === caller.path && c.name === caller.name)) t.sym.calledBy.push(caller);
        if (from && !from.calls.some((c) => c.path === t.path && c.name === t.sym.name)) from.calls.push({ path: t.path, name: t.sym.name });
      }
    });
  }
  // Classic-script globals (PixelArt, PixelMap, Narration): which files use them
  for (const fi of info.values()) {
    if (!fi.global) continue;
    const re = new RegExp(`\\b${fi.global}\\b`);
    for (const other of info.values()) if (other !== fi && other.code.some((l) => re.test(l))) fi.globalUsers.push(other.path);
  }
  for (const fi of info.values()) delete fi.code;
  return info;
}
