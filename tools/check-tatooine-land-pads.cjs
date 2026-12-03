// Stock FoC simulation commands on a mounted Fiber skirmish. Infantry are
// staged near the pads; capture, purchase, construction, and attacks are real.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-tatooine-land-parity.cjs');
const old = process.argv.includes('--browser');
const compareBunker = process.argv.includes('--compare-bunker');

async function run() {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const frame = await launch(page, old);
    if (compareBunker) console.log(`${old ? 'Browser Edition' : 'Universal'}: mounted stock Tatooine`);
    const result = await frame.evaluate(async ({ bunkerOnly, old, compareBunker }) => {
      const g = game, w = g.world, side = g.me;
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== '_MP_LAND_TATOOINE.TED' ||
        g.factions[side] !== 'Empire' || g.setup.net || w.shooter || (!old && !g.renderer.isFiberRenderer))
        throw Error('Expected stock Empire FoC Tatooine skirmish');
      g.paused = true;
      w.aiSuspended = true;
      seedSim(20261202);
      const require = (condition, label) => { if (!condition) throw Error(label); };
      const stepUntil = (seconds, done) => {
        for (let i = 0; i < seconds * 30 && !done(); i++) w.update(1 / 30);
        return done();
      };
      const capture = async ([x, y], type) => {
        const site = w.sites.find(s => s.point?.type.name === type && Math.hypot(s.x - x, s.y - y) < 1);
        require(site?.point.side === -1 && !site.structure, `Expected an empty neutral ${type}`);
        const at = w.nearestOpen(site.x - 42, site.y - 36);
        require(at, 'Expected open infantry staging area');
        const q = await w.spawn('Imperial_Stormtrooper_Squad', at.x, at.y, 0, side);
        require(q?.members.length === 9, 'Stock infantry company changed');
        require(stepUntil(12, () => site.point.side === side), `${type} capture did not finish`);
        return { site, q, at };
      };
      const construct = async (site, name) => {
        const type = w.siteOptions(site, side).find(t => t.name === name);
        require(type, `Captured pad did not offer ${name}`);
        const r = g.command({ c: 'build', b: `site${w.sites.indexOf(site)}`, type: name, n: 1 });
        require(!r?.why && site.building, `Build rejected: ${r?.why || name}`);
        require(stepUntil(90, () => site.building?.done || site.structure), `Build timer never reached zero: ${name}`);
        // finishSite loads native models asynchronously after the build timer.
        const end = performance.now() + 20000;
        while (site.building && !site.structure && performance.now() < end) await new Promise(r => setTimeout(r, 20));
        require(site.structure, `No native model/structure after building ${name}`);
        return site.structure;
      };
      let padResult;
      if (!bunkerOnly) {
        const { site: pad } = await capture([1895.05, 3148.75], 'Skirmish_Build_Pad');
        const turret = await construct(pad, 'UC_Empire_Buildable_Anti_Vehicle_Turret'), balance = w.credits[side];
        g.command({ c: 'ability', kind: 'SELL', u: [turret.squad.id], on: true });
        const refund = w.credits[side] - balance;
        require(turret.dead && !pad.structure && refund > 0 && refund === turret.sellFor, 'Selling the turret did not reopen and refund its pad');
        require(stepUntil(45, () => w.siteOptions(pad, side).length > 0), 'Sold pad did not reopen for construction');
        const replacement = await construct(pad, 'UC_Empire_Buildable_Anti_Infantry_Turret');
        require(replacement.type.name === 'Empire_Anti_Infantry_Turret', 'Wrong replacement turret');
        padResult = { refund, replacement: replacement.type.name };
      }

      const { site, q } = await capture([489.46, 2180.59], 'Bunker_Pad');
      const bunker = await construct(site, 'UC_Empire_Bunker');
      const entry = g.command({ c: 'garrison', u: [q.id], t: bunker.squad.id });
      require(!entry?.why && stepUntil(15, () => q.members.length === 9 && q.members.every(u => u.inside === bunker)), 'Infantry could not enter the bunker');
      const boarding = { troops: q.members.length, gunPorts: q.members.filter(u => u.gunner).length, boxPath: q.box?.path.length ?? null };
      const field = w.nearestOpen(bunker.x + 42, bunker.y);
      require(field, 'Expected clear ground for the opposing company');
      await w.spawn('Rebel_Infantry_Squad', field.x, field.y, Math.PI, 1);
      const members = new Set(q.members);
      const fire = w.fire;
      let fired = 0;
      w.fire = function (u, ...args) {
        if (members.has(u) && u.inside === bunker) fired++;
        return fire.call(this, u, ...args);
      };
      w.aiSuspended = false; // This flag also suspends automatic target acquisition.
      try {
        // In a comparison, record the fire difference and still score exit and
        // the next move instead of stopping at the reference's first failure.
        const canFire = stepUntil(6, () => fired > 0);
        if (!compareBunker || !old) require(canFire, 'Garrisoned infantry did not fire at a visible enemy');
      } finally {
        w.aiSuspended = true;
        w.fire = fire;
      }
      g.command({ c: 'ungarrison', u: [bunker.squad.id], q: q.id });
      require(q.members.length === 9 && q.members.every(u => !u.inside && !u.gunner), 'Not all nine troops exited the bunker');
      const u = q.members[0], team = w.teamOf(q);
      const clearExit = stepUntil(15, () => !team?.path.length && w.isOpen(u.x, u.y, u.need));
      if (!compareBunker || !old) require(clearExit, 'Squad did not reach open ground on its authored exit leg');
      const body = team || u, start = { x: body.x, y: body.y };
      const goal = [[0, -110], [110, 0], [0, 110], [-110, 0]].map(([x, y]) => ({ x: start.x + x, y: start.y + y }))
        .find(p => w.clear(start.x, start.y, p.x, p.y, u.need) &&
          Math.abs(w.map.playMin[0] - p.x) > 100 && Math.abs(w.map.playMin[1] - p.y) > 100);
      require(goal, 'Fixture has no open move lane near the bunker exit');
      g.command({ c: 'move', u: [q.id], ...goal });
      const accepted = body.path.at(-1);
      const distinctMove = !!accepted && Math.hypot(accepted.x - start.x, accepted.y - start.y) > 25;
      const reached = distinctMove && stepUntil(12, () => Math.hypot(body.x - accepted.x, body.y - accepted.y) < 18);
      if (!compareBunker || !old) {
        require(distinctMove, 'Exited squad did not receive a distinct route');
        require(reached, 'Exited squad did not reach the accepted order');
      }
      return { ...padResult, bunker: bunker.type.name, boarding, fired, exited: q.members.length, clearExit, reached,
        renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL', physics: w.battlePhysicsRule ?? null };
    }, { bunkerOnly: compareBunker || process.argv.includes('--bunker-only'), old, compareBunker });
    assert.deepEqual(errors, [], 'Unexpected page errors');
    console.log(`${old ? 'Browser' : 'Universal'} ${compareBunker ? 'result' : 'PASS'}: stock Tatooine pads`, result);
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });