// Private diagnostic receipt for an audition, never a first-battlefield or release receipt.
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');

function auditionLaunch(file, identity) {
  const start = performance.now(), elapsed = () => Math.round(performance.now() - start);
  const r = { kind: 'audition-launch', ...identity, state: 'running', steps: [] };
  const save = () => fs.writeFileSync(file, JSON.stringify(r, null, 2) + '\n');
  const end = () => { if (r.steps.length) r.steps.at(-1).endedMs = elapsed(); };
  return {
    begin(stage) {
      end();
      r.stage = stage;
      r.steps.push({ stage, startedMs: elapsed() });
      save();
    },
    finish() { end(); r.state = 'captured'; save(); },
    block(error, lastObserved) {
      end();
      r.state = 'blocked';
      r.error = String(error.message || error).slice(0, 480);
      r.lastObserved = lastObserved;
      save();
    }
  };
}

function checkPreviewRoute(actual, expected) {
  if (actual.presentation !== expected.presentation)
    throw Error('Universal did not forward the requested preview; use a checkout-backed Universal host');
  if (actual.activePreview !== expected.presentation)
    throw Error('The mounted client did not recognize the preview; use a checkout-backed Universal host');
  if (actual.job !== expected.job || actual.stamp !== expected.stamp)
    throw Error('The mounted binding differs from this checkout');
}

// The loader can be in the land constructor before `window.game` exposes the map.
// The specific progress label distinguishes this from the title or asset-loading stages.
function mountedObservation() {
  const g = window.game;
  return {
    loading: document.querySelector('#loadText')?.textContent?.trim().slice(0, 160) || '',
    map: g?.map?.file || null,
    binding: g?.ground?.userData.reviewedLandscape?.state || null,
    firstBattlefield: Boolean(window.firstBattlefield)
  };
}

module.exports = { auditionLaunch, checkPreviewRoute, mountedObservation };
