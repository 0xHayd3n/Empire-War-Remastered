// Cross-build companion to the mounted Tatooine Crowd Pinch preset.
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { launch, verifyReference, reference } = require('./check-tatooine-land-parity.cjs');
const pinch = require('./scenarios/tatooine-crowd-pinch.json');
const mixed = require('./scenarios/tatooine-mixed-choke.json');
const infantry = { ...pinch, gate: mixed.gate, squads: 4, ticks: 900 };

async function run(old, count, repeat, preset) {
  const { scoreCrowd } = require('./score-tatooine-crowd-parity.cjs');
  const side = old ? 'browser' : 'universal';
  console.log(`Running ${side}: ${count} ${count === 1 ? 'squad' : 'squads'}, repeat ${repeat}`);
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const frame = await launch(page, old);
    const receipt = await frame.evaluate(async ({ map, side, edition: expectedEdition }) => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const g = game,
        w = g.world;
      if (
        g.setup.mapFile.toUpperCase() !== map ||
        edition() !== expectedEdition ||
        g.me !== side ||
        g.setup.instant ||
        g.setup.net ||
        g.setup.attract ||
        g.setup.teamFactions?.join() !== 'Empire,Rebel' ||
        w.shooter ||
        (await loadContent()).mods.length
      )
        throw Error('Expected stock FoC solo Clash on Tatooine with Empire vs. Rebels');
      return { renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL', physics: w.battlePhysicsRule || 0 };
    }, preset);
    if (!old) assert(receipt.renderer === 'Fiber' && receipt.physics > 0, 'Universal renderer/physics pins missing');
    const result = await scoreCrowd(frame, count, preset);
    assert.deepEqual(errors, [], `${side} page errors`);
    return { side, count, repeat, chrome: browser.version(), ...receipt, result };
  } finally {
    await browser.close();
  }
}

const perBuild = runs =>
  ['browser', 'universal'].map(side => {
    const pair = runs.filter(run => run.side === side);
    assert.deepEqual(pair.map(run => run.repeat).sort(), [1, 2], `Expected two fresh ${side} runs`);
    return pair;
  });

function verifyRuns(runs, preset = infantry) {
  for (const count of preset.roster ? [preset.squads] : [1, preset.squads]) {
    const cases = runs.filter(run => run.count === count);
    const pairs = perBuild(cases);
    const start = cases[0].result.start,
      terrain = cases[0].result.terrain;
    for (const run of cases) {
      const { side, repeat, result } = run,
        label = `${side} ${count}-squad run ${repeat}`;
      assert.deepEqual(result.start, start, `${label}: starting soldiers differ`);
      assert.deepEqual(result.terrain, terrain, `${label}: lane passability differs`);
      assert(result.summary.accepted, `${label}: move not accepted for every squad`);
      if (!preset.roster) {
        assert.equal(result.summary.crossed, count * 9, `${label}: soldiers did not cross the gate`);
        assert.equal(result.summary.arrived, count * 9, `${label}: soldiers did not settle at their slots`);
        assert.equal(result.summary.blockedTicks, 0, `${label}: soldiers entered blocked cells`);
        assert.equal(result.summary.deaths + result.summary.damaged, 0, `${label}: soldiers were harmed`);
      }
    }
    if (preset.roster) {
      const score = run =>
        Object.fromEntries(
          ['infantry', 'walkers'].map(k => {
            const { total, crossed, arrived, belowClearanceTicks, damaged } = run.result.summary[k];
            return [k, { total, crossed, arrived, clearanceViolation: belowClearanceTicks > 0, damaged }];
          })
        );
      for (const [a, b] of pairs) assert.deepEqual(score(a), score(b), `${a.side}: mixed scores did not repeat`);
      const [browser, universal] = pairs.map(([first]) => score(first));
      for (const [name, total] of [
        ['infantry', 18],
        ['walkers', 2]
      ]) {
        assert.equal(browser[name].total, total);
        assert.equal(universal[name].total, total);
        assert.deepEqual(
          universal[name],
          { total, crossed: total, arrived: total, clearanceViolation: false, damaged: 0 },
          `Universal ${name} failed the mixed choke check; compare the reference in the report`
        );
      }
      for (const run of pairs[1]) {
        assert(Object.hasOwn(run.result, 'peakMixedOverlap'), 'Missing mixed-pair overlap measurement');
        const overlap = run.result.peakMixedOverlap;
        assert(!overlap || overlap.depth <= overlap.radii / 2, `Universal repeat ${run.repeat}: deep soldier–walker overlap ${JSON.stringify(overlap)}`);
      }
      console.log('Mixed comparison:', JSON.stringify({ browser, universal }));
    }
  }
}

async function main() {
  const preset = process.argv.includes('--mixed') ? mixed : infantry;
  await verifyReference();
  const runs = [];
  const path = join(mkdtempSync(join(tmpdir(), 'ewr-tatooine-crowd-parity-')), 'report.json');
  try {
    for (let i = 1; i <= 2; i++) {
      for (const count of preset.roster ? [preset.squads] : [preset.squads, 1]) {
        const pair = await Promise.allSettled([true, false].map(old => run(old, count, i, preset)));
        for (const entry of pair) {
          if (entry.status === 'rejected') continue;
          const trial = entry.value;
          runs.push(trial);
          console.log(
            JSON.stringify({
              side: trial.side,
              count,
              repeat: i,
              score: trial.result.summary,
              ...(preset.roster && { peakOverlap: trial.result.peakOverlap, peakMixedOverlap: trial.result.peakMixedOverlap })
            })
          );
        }
        const failed = pair.find(entry => entry.status === 'rejected');
        if (failed) throw failed.reason;
      }
    }
  } finally {
    writeFileSync(path, JSON.stringify({ reference, preset, runs }, null, 2));
    console.log(`Report: ${path}`);
  }
  verifyRuns(runs, preset);
  console.log(
    preset.roster
      ? 'PASS: matched mixed choke fixture, complete Universal arrival and no deep soldier–walker overlap in both repeats.'
      : 'PASS: matched Tatooine control and four-squad move on both builds, twice.'
  );
}

module.exports = { verifyRuns };
if (require.main === module)
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
