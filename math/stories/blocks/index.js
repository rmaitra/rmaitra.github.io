// ============ Step types ============
// Every step "type" a lesson file can use, one module per family. The lesson player
// (stories.js) looks each step up here.
//
// A step type is { render(beat, live, ctx), beats?(step) }:
// - beats(step) splits a step into beats, one per press of Next. Leave it out for
//   one beat of { kind: step.type, step }.
// - render(beat, live, ctx) draws one beat and returns the element to scroll to.
//   `live` is false when the beat is being restored on reopening a lesson: draw it
//   already finished, with nothing to answer.
// - ctx is the lesson player's side of the contract:
//     ctx.lesson          the full lesson (timeline entry + lesson file)
//     ctx.add(node)       append to the lesson and return the node
//     ctx.hold(reason)    keep Next disabled (showing `reason`) until…
//     ctx.release(token)  …the token that hold() returned is released
//     ctx.setChoose(fn)   number keys 1–9 call fn(index) for the open multiple choice
//     ctx.memo            a Map for steps that grow across beats (keyed by step)
//
// To add one: write its module (or add to one below) and list it here. The
// validator (tools/check-stories.mjs) rejects step types not listed here.
import { heading, text, quote, thenNow, note, meanwhile, list } from './text.js';
import { scene, picture, person } from './people.js';
import { derive } from './derive.js';
import { widget } from './widget.js';
import { problem, application } from './problem.js';
import { check, dialogue } from './choice.js';
import { experiment } from './experiment.js';

// Step type name (as written in a lesson's "type") → its module's definition
export const BLOCKS = {
  scene, picture, person,
  heading, text, quote, thenNow, note, meanwhile, list,
  derive, widget, problem, application, check, dialogue,
  experiment
};
