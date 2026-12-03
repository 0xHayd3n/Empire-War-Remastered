// Disposable stock FoC render fixture. No retail assets or user saves are stored here.
const fleetSpec = {
  id: 'abregado-capital-lines-v2',
  map: '_Space_Planet_AbregadoRae_01.ted',
  seed: 20261201,
  startTime: 10,
  warmTicks: 90,
  camera: { x: 0, y: 950, dist: 3600, yaw: 0 },
  sides: [
    { faction: 'Empire', capital: 'Star_Destroyer', fighter: 'TIE_Fighter_Squadron', x: -650, heading: 0 },
    { faction: 'Rebel', capital: 'Calamari_Cruiser', fighter: 'Rebel_X-Wing_Squadron', x: 650, heading: Math.PI }
  ],
  capitalY: [100, 950, 1800],
  fighterY: [400, 670, 1230, 1500]
};

// Pass directly to Playwright frame.evaluate(stageFleet, fleetSpec).
async function stageFleet(spec) {
  const g = window.game, w = g.world;
  if (g.setup.mapFile !== spec.map || g.mirror || g.lock || !w.skirmish) throw Error('Expected the direct Abregado stock skirmish');
  g.paused = true;
  g.settle();
  g.midStep = false;
  w.aiSuspended = true;
  const { db } = await import('/js/gamedata.js');
  const { seedSim } = await import('/js/game/simrandom.js');
  const { modelsForType } = await import('/js/game/sim.js');
  const { execute } = await import('/js/game/commands.js');
  const { preloadModels } = await import('/js/model.js');
  const sides = spec.sides.map(side => {
    const player = w.players.find(p => p.factionName === side.faction && p.id >= 0 && (side.faction === spec.sides[0].faction ? p === g.human : p.team !== g.human.team));
    const capital = db.type(side.capital), fighter = db.type(side.fighter);
    if (!player) throw Error(`Missing fixture seat for ${side.faction}; found ${w.players.filter(p => p.id >= 0).map(p => p.factionName).join(', ')}`);
    if (!capital || !fighter) throw Error(`Missing fixture types ${side.capital} (${!!capital}), ${side.fighter} (${!!fighter})`);
    return { side, player, capital, fighter };
  });
  await preloadModels(sides.flatMap(({ capital, fighter }) => [...modelsForType(capital), ...modelsForType(fighter)]));
  // Opening stations can launch their own seeded-at-load patrols, changing the
  // workload between browser runs. Strip the whole opening roster, including pads.
  for (const u of w.units) w.removeUnit(u);
  for (const q of w.squads) q.dead = true;
  w.units.length = 0;
  w.squads.length = 0;
  w.projectiles.length = 0;
  w.respawns.length = 0;
  for (const team of w.teams) team.station = null;
  w.time = spec.startTime;
  w.fog = false;
  seedSim(spec.seed);
  const lines = sides.map(({ side, player, capital, fighter }) => {
    const capitals = spec.capitalY.map(y => w.spawn(capital, player, side.x, y, side.heading));
    const squadrons = spec.fighterY.map(y => w.spawn(fighter, player, side.x * .55, y, side.heading));
    return { player, capitals, squadrons };
  });
  for (const [i, line] of lines.entries()) {
    const enemy = lines[1 - i];
    line.capitals.forEach((u, j) => execute(w, line.player, { c: 'attack', u: [u.id], t: enemy.capitals[j].id }));
    line.squadrons.forEach((q, j) => execute(w, line.player, { c: 'attack', u: [q.id], t: enemy.capitals[j % enemy.capitals.length].id }));
  }
  Object.assign(g.renderer.rig, spec.camera);
  for (let i = 0; i < spec.warmTicks; i++) w.update(1 / 30);
  return { ...spec, roster: lines.map(line => [line.capitals.length, line.squadrons.length]), fromSimTime: w.time };
}

module.exports = { fleetSpec, stageFleet };
