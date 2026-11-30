// ============ Stories: answer checking and the calculator ============
// Pure functions with no DOM access: the lesson player uses them in the browser and
// tools/check-stories.mjs imports them in Node to test every problem's answers.

// A typed number → a Number, or NaN. Accepts 3, -2, 1.5, 7/2 and 1,200, and the
// minus signs − and –.
export function parseNum(raw) {
  if (raw == null) return NaN;
  const s = String(raw).trim().replace(/[−–]/g, '-').replace(/,/g, '').replace(/\s+/g, '');
  if (s === '') return NaN;
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (frac) return parseFloat(frac[1]) / parseFloat(frac[2]);
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
}
// "2, 5" or "2 and 5" or "2; 5" → [2, 5] (for `set` problems)
export function parseList(raw) {
  return String(raw || '').split(/\s*(?:[,;]|\band\b|\bor\b)\s*/i).filter((s) => s.trim() !== '').map((s) => parseNum(s));
}
// Relative tolerance: within tol of b, scaled by |b| when |b| > 1
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
// Same numbers in any order, each within tol
function sameSet(got, want, tol) {
  if (got.length !== want.length) return false;
  const a = got.slice().sort((p, q) => p - q), b = want.slice().sort((p, q) => p - q);
  return a.every((v, i) => near(v, b[i], tol));
}
// Returns { ok, message } for a problem step and the raw field values
// `quantity` is a measured physical value: checked like `number`, but with a default
// tolerance of 1% (relative), since real data is never exact. Its unit is shown
// beside the field and not typed.
export function checkAnswer(problem, values) {
  const tol = problem.tol != null ? problem.tol : problem.check === 'quantity' ? 0.01 : 1e-6;
  const field = problem.fields[0].id;
  if (problem.check === 'set') {
    const got = parseList(values[field]);
    if (!got.length || got.some(isNaN)) return { ok: false, message: 'Enter numbers separated by commas, like 2, 5.' };
    if (sameSet(got, problem.answer[field], tol)) return { ok: true };
    const m = (problem.mistakes || []).find((mk) => sameSet(got, mk.value, tol));
    return { ok: false, message: m ? m.say : 'Not quite. Check each answer in the equation, or take a hint.' };
  }
  // 'number' and 'quantity': every field must match
  for (const f of problem.fields) {
    const v = parseNum(values[f.id]);
    if (isNaN(v)) return { ok: false, message: 'Enter a number (like 3, -2, 1.5 or 7/2).' };
  }
  const allRight = problem.fields.every((f) => near(parseNum(values[f.id]), problem.answer[f.id], tol));
  if (allRight) return { ok: true };
  const first = parseNum(values[field]);
  const m = (problem.mistakes || []).find((mk) => near(first, mk.value, tol));
  return { ok: false, message: m ? m.say : 'Not quite. Try again, or take a hint.' };
}
// ---------- calculator ----------
// A small recursive-descent evaluator for the in-problem calculator. It understands
// numbers (commas allowed as thousands separators), + − × ÷ (or * /), brackets,
// ^ and ² for powers, √ (or sqrt) and Ans. Nothing typed is ever run as code.
// Returns a finite number, or throws an Error with a short reason.
export function calcEval(src, ans) {
  const s = String(src || '')
    .replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/')
    .replace(/sqrt/gi, '√').replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const fail = (msg) => { throw new Error(msg); };
  function number() {
    const m = s.slice(i).match(/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?|^\.\d+/);
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0].replace(/,/g, ''));
  }
  // primary: number | Ans | ( expr ) | √ primary
  function primary() {
    const c = peek();
    if (c === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') fail('missing )');
      i++;
      return v;
    }
    if (c === '√') { i++; const v = postfix(); if (v < 0) fail('√ of a negative'); return Math.sqrt(v); }
    if (/^ans/i.test(s.slice(i, i + 3))) {
      i += 3;
      if (ans == null) fail('no answer yet');
      return ans;
    }
    const n = number();
    if (n == null) fail(c ? `unexpected “${c}”` : 'incomplete');
    return n;
  }
  function postfix() {
    let v = primary();
    while (peek() === '²') { i++; v = v * v; }
    return v;
  }
  // power is right-associative and binds tighter than a leading minus: -2^2 = -4
  function power() {
    const base = postfix();
    if (peek() === '^') { i++; return Math.pow(base, unary()); }
    return base;
  }
  function unary() {
    if (peek() === '-') { i++; return -unary(); }
    if (peek() === '+') { i++; return unary(); }
    return power();
  }
  // term: products and quotients, with implicit multiplication like 2(3) or 2√9
  function term() {
    let v = unary();
    for (;;) {
      const c = peek();
      if (c === '*') { i++; v *= unary(); }
      else if (c === '/') { i++; const d = unary(); if (d === 0) fail('division by zero'); v /= d; }
      else if (c === '(' || c === '√' || (c && /^ans/i.test(s.slice(i, i + 3)))) v *= unary();
      else return v;
    }
  }
  function expr() {
    let v = term();
    for (;;) {
      const c = peek();
      if (c === '+') { i++; v += term(); }
      else if (c === '-') { i++; v -= term(); }
      else return v;
    }
  }
  if (!s) fail('empty');
  const v = expr();
  if (i < s.length) fail(`unexpected “${s[i]}”`);
  if (!isFinite(v)) fail('too big');
  return v;
}
// Drop floating-point noise (0.1 + 0.2) and show thousands separators
export const calcClean = (v) => parseFloat(v.toPrecision(12));
// A calculator result for display, with thousands separators
export const calcShow = (v) => calcClean(v).toLocaleString('en-US', { maximumFractionDigits: 10 });
// Show an expression the way it's typed on the keys: × ÷ − with spaces
export const prettyCalc = (s) => String(s).replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/([\d)²])\s*-/g, '$1 − ').replace(/\+/g, ' + ').replace(/\s+/g, ' ').trim();

// A problem's answers as text, one per field (filled in by "Show me" and on resume)
export function answerText(problem) {
  return problem.fields.map((f) => {
    const a = problem.answer[f.id];
    return Array.isArray(a) ? a.join(', ') : String(a);
  });
}
