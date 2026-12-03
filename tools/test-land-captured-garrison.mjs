import assert from 'node:assert/strict';
import test from 'node:test';
import { db, ObjType } from '../public/js/gamedata.js';
import { adoptGarrisons, tickGarrisons } from '../public/js/game/landgarrison.js';
import { tickCapturables } from '../public/js/game/landbase.js';

function type(name, props) {
  const t = new ObjType('GroundUnit', name);
  for (const [key, value] of Object.entries(props)) t.props.set(key.toLowerCase(), [value]);
  db.types.set(name.toUpperCase(), t);
  return t;
}
const crew = type('FactoryCrewFixture', {});
const facility = type('FactoryFixture', {
  LandBehavior: 'SPAWN_SQUADRON CAPTURE_POINT', Lua_Script: 'SecondaryHeavyFactory',
  Starting_Spawned_Units_Tech_0: `${crew.name}, 2`, Spawned_Squadron_Delay_Seconds: '0'
});

test('a factory captured by a new side can actually unload its authored garrison before its self-destruct', async () => {
  const u = { type: facility, side: 0, x: 0, y: 0, heading: 0, radius: 25, squad: { side: 0 }, capturable: { side: 0 } };
  const released = [];
  const world = { units: [u], factions: ['Empire', 'Rebel'], time: 0, garrisons: new Map(), garrisonBusy: 0,
    owned: [new Set(), new Set()], uncountedCompanies: new Set(), nearestOpen: (x,y) => ({x,y}),
    spawn: async (name, x, y, h, side) => {
      if (side === 1) released.push(name);
      return { company: {}, members: [{}] };
    }, hurt: u => { u.dead = true; } };
  adoptGarrisons(world);
  await tickGarrisons(world, true);
  await tickGarrisons(world, true);
  assert.equal(released.length, 0);
  world.time = 1;
  u.capturable.side = 1;
  tickCapturables(world);
  await tickGarrisons(world, true);
  await tickGarrisons(world, true);
  await tickGarrisons(world, true);
  assert.deepEqual(released, [crew.name, crew.name]);
  assert.equal(world.uncountedCompanies.size, 4, 'both sides’ authored companies are excluded from population');
  assert.equal(u.doomAt, 46, 'keep authored factory lifespan');
  world.time = 46;
  tickCapturables(world);
  assert(u.dead);
});
