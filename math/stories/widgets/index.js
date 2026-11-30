// ============ Diagram registry ============
// Interactive figures used inside lessons, one file each. A lesson names one in a
// `widget` step ({ "type": "widget", "name": "sieve", "params": {...} }) or in an
// application card.
//
// Each diagram is a function (el, params, api) where api = { live, done(), math(el) },
// plus record(row) when it is the apparatus of an experiment step.
// A live diagram calls api.done() when the learner has finished with it, which
// releases the lesson's Next button. A non-live diagram (a lesson being resumed)
// draws its final state straight away.
//
// To add one: write widgets/<name>.js with a default export and list it below.
import completeSquare from './completeSquare.js';
import balance from './balance.js';
import sunRays from './sunRays.js';
import sieve from './sieve.js';
import noonSun from './noonSun.js';
import ramp from './ramp.js';
import tableEdge from './tableEdge.js';

// Diagram name (as written in a lesson's widget step) → its function
export const WIDGETS = { completeSquare, balance, sunRays, sieve, noonSun, ramp, tableEdge };
