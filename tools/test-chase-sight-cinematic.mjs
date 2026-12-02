// No retail files: the direct-control sight is appended to body, so the #hud rule
// that hides the rest of the HUD during a shot cannot reach it. Direct control and
// the sight stay available while a cinematic runs, so the stylesheet must hide them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const sight = readFileSync(new URL('../public/js/game/chasesight.js', import.meta.url), 'utf8'),
  view = readFileSync(new URL('../public/js/game/chaseview.js', import.meta.url), 'utf8');

// The sight must stay body-level for the cinematic rule below to be the only guard.
assert.match(sight, /reticle\.className = 'chase-reticle'/, 'the sight keeps its chase-reticle class');
assert.match(sight, /note\.className = 'chase-note'/, 'the note keeps its chase-note class');

const rule = /\.cinematic \.chase-reticle,\s*\.cinematic \.chase-note \{\s*display: none !important;/.exec(css);
assert.ok(rule, 'a cinematic hides the direct-control sight and its reminder');
assert.ok(
  css.indexOf('.cinematic #hud > *') < css.indexOf('.cinematic .chase-reticle'),
  'the sight rule sits with the other cinematic HUD rules'
);
// The inline display the sight sets when it opens must lose to the cinematic rule.
assert.match(view, /reticle\.style\.display = this\.note\.style\.display = on \? 'block' : 'none'/, 'the sight sets display inline');
console.log('PASS: a cinematic hides the body-level direct-control sight and reminder over the shot');
