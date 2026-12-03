// A Galactic Conquest save in the sparse shape the game still accepts, for the Campaign
// Continuity Lab (.agents/skills/campaign-continuity-lab/SKILL.md).
//
// Honest label: this is NOT a file an older build wrote. The workspace holds no genuine
// pre-Universal galactic save, and a version 1 galactic save was never supported: savegame.js
// `upgrade()` rewrites any version < 2 straight to mode 'space', so no version 1 conquest save
// exists to test. What is real is the accepted schema below, read off the code:
//
//   * `validate()` requires format 'sw-revival-save', version <= SAVE_VERSION, mode 'galactic',
//     `setup.campaign`, and `galaxy.planets` as an array.
//   * `applyGalaxy()` fills every other named field with a default (`??`, `||`, `Object.hasOwn`).
//
// So the fixture is the required subset of the current schema with every later-added feature
// field removed. It stands in for a save written before those fields existed, and the pilot
// proves the real resume path restores it. Fleet entries stay exactly as the current code writes
// them: the fleet block is what the continuity assertion reads, so it is the constant, not the
// variable.
//
// Genuine older-format support that does exist, for the record: `upgrade()` migrates version 1
// tactical (space/land) saves, and `restore()` still reads the pre-`hu` `hp` hull field. Both are
// battle saves, out of scope for a conquest fleet move.

export const PRIOR_SAVE = {
  name: 'sw-revival-save v2 galactic, sparse (pre-feature-field shape)',
  label: 'synthetic: derived from validate()/applyGalaxy() in public/js/game/{savegame,galaxy}.js, not recovered from an older build',
  // Every key below is one applyGalaxy handles as absent: it passes through a `??` default, a
  // `|| []`/`|| {}` fallback, or an `Object.hasOwn` guard. Removing them changes no restored value
  // the pilot asserts (planet owners, fleet location/owner/units, player credits).
  omit: {
    galaxy: [
      'universalPath',
      'universalRules',
      'vessels',
      'convoy',
      'recovery',
      'hire',
      'fighterSupport',
      'paintPolicy',
      'humans',
      'nextId',
      'diplomacy',
      'campaignAutoResolve',
      'groundAutoResolve',
      'randomEvents',
      'aiPathfinders',
      'visibility',
      'hostState',
      'scriptUI',
      'screenText',
      'storyFlags'
    ],
    players: [
      'abilityOverrides',
      'corruptionMissions',
      'blackMarket',
      'blackMarketTutorial',
      'sabotageTutorial',
      'captureRewards',
      'builtCounts',
      'unlockedTypes',
      'lockedTypes',
      'disabledTypes',
      'advisorHints',
      'advisorHintIndex',
      'advisorHintFrame',
      'bounty',
      'bribeMultiplier',
      'creditMultiplier',
      'tutorial'
    ],
    planets: [
      'corruption',
      'siphon',
      'politicalEffects',
      'visibilityModifiers',
      'upgrades',
      'gambling',
      'fleetSeq',
      'piracy',
      'sabotageCount',
      'tacticalStructures'
    ]
  }
};

// Returns a copy of a save in the prior shape. Never mutates the input, so the caller keeps the
// current-format snapshot to compare against.
export function sparseGalacticSave(save, omit = PRIOR_SAVE.omit) {
  const out = structuredClone(save);
  const galaxy = out.galaxy || {};
  const drop = (object, keys) => {
    for (const key of keys) delete object[key];
  };
  let removed = 0;
  const count = (object, keys) => {
    for (const key of keys) if (Object.hasOwn(object, key)) removed++;
    drop(object, keys);
  };
  count(galaxy, omit.galaxy);
  for (const player of galaxy.players || []) count(player, omit.players);
  for (const planet of galaxy.planets || []) count(planet, omit.planets);
  return { save: out, removed };
}
