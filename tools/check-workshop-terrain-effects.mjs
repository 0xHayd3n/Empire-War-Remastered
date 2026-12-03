// Which of a mod's terrain and liquid effects would draw, and which keep Universal's own ground and water.
//
//   node tools/check-workshop-terrain-effects.mjs [--game <install>] [--detail 3] [<mod folder>...]
//
// The runtime asks for exactly these paths (public/js/game/terrain.js):
//
//   Data/Art/Shaders/Terrain/TerrainRenderBump.fxo   the ground's layer passes (+ TerrainFogOfWar.fxo)
//   Data/Art/Shaders/Terrain/TerrainWater.fxo        the water
//   Data/Art/Shaders/Terrain/TerrainLava.fxo         the lava
//   Data/Art/Shaders/Terrain/TerrainIce.fxo          the ice
//
// and draws a mod's own effect only when the mounted copy of one of them is not the original game's and is its own
// shader (it takes material values the original does not, or needs a newer shader model) and its technique at this
// shader detail translates to one pass. Anything else keeps Universal's drawing, which is the whole point of printing
// this: a file at the active path is not evidence on its own, and a copy under Terrain_Unused is never read.
//
// With no mod folders, every installed Workshop item is checked on its own.
import fs from 'node:fs';
import path from 'node:path';
import { openGame } from './megfs.mjs';
import { readLibrary } from './workshop-library.mjs';
import { compileEffectBytes, effectInterface } from '../public/js/d3d9/material.js';

const args = process.argv.slice(2);
const value = name => {
  const at = args.indexOf(name);
  if (at < 0) return null;
  const got = args[at + 1];
  args.splice(at, 2);
  return got;
};
const DETAIL = Number(value('--detail') ?? 3);
const GAME = value('--game') || process.env.SWR_GAME || readLibrary(undefined, null).game;
if (!GAME || !fs.existsSync(path.join(GAME, 'GameData'))) throw Error('Set SWR_GAME or pass --game <Empire at War install>.');
const library = readLibrary(undefined, null);

// The effect a mod's copy stands for, by the same rule d3d9/material.js applies at runtime.
function verdict(bytes, original, shader) {
  if (!original) return { effect: true, why: 'the game has no effect of that name' };
  const mine = new Uint8Array(bytes),
    theirs = new Uint8Array(original);
  if (mine.byteLength === theirs.byteLength && mine.every((b, i) => b === theirs[i])) return { effect: false, why: 'identical to the original' };
  const mod = effectInterface(mine, DETAIL),
    base = effectInterface(theirs, DETAIL);
  if (!(mod.model > base.model || [...mod.parameters].some(name => !base.parameters.has(name))))
    return { effect: false, why: 'a rebuild of the original (no new values, no newer shader model)' };
  try {
    if (!compileEffectBytes(mine, shader, DETAIL)) return { effect: false, why: 'its technique here is fixed function or several passes' };
  } catch (error) {
    return { effect: false, why: 'it cannot be translated (' + error.message + ')' };
  }
  return { effect: true, why: mod.model > base.model ? `shader model ${mod.model}` : 'takes material values the original does not' };
}

const EFFECTS = [
  ['TerrainRenderBump.fx', 'the ground, layer by layer'],
  ['TerrainFogOfWar.fx', 'the fog over the ground'],
  ['TerrainWater.fx', 'the water'],
  ['TerrainLava.fx', 'the lava'],
  ['TerrainIce.fx', 'the ice']
];

const folder = 'Data/Art/Shaders/Terrain/';
const original = openGame(GAME, []);
const mods = args.length
  ? args
  : fs.existsSync(path.join(GAME, '..', '..', 'workshop', 'content', '32470'))
    ? fs
        .readdirSync(path.join(GAME, '..', '..', 'workshop', 'content', '32470'))
        .map(id => path.join(GAME, '..', '..', 'workshop', 'content', '32470', id))
        .filter(dir => fs.existsSync(dir))
    : [];

let draws = 0;
for (const mod of mods) {
  const name = (library.cards.find(card => card.primary === path.basename(mod)) || {}).name || path.basename(mod);
  let mounted;
  try {
    mounted = openGame(GAME, [mod]);
  } catch (error) {
    console.log(`${name} (${path.basename(mod)})\n  not mounted here (${error.code || error.message}): nothing to draw`);
    continue;
  }
  const lines = [];
  for (const [shader, what] of EFFECTS) {
    const key = (folder + shader).replace(/\.fx$/, '.fxo').replace(/\//g, '\\').toUpperCase();
    if (!mounted.index.has(key)) continue;
    const said = verdict(mounted.read(key), original.index.has(key) ? original.read(key) : null, shader);
    if (said.effect) draws++;
    lines.push(`  ${said.effect ? 'DRAWS  ' : 'own prg'} ${shader.padEnd(22)} ${what.padEnd(26)} ${said.why}`);
  }
  console.log(`${name} (${path.basename(mod)})`);
  console.log(lines.length ? lines.join('\n') : '  no terrain or liquid effect at the paths the runtime reads: Universal draws them');
  mounted.close();
}
original.close();
console.log(
  draws
    ? `\n${draws} mod-owned terrain or liquid effect${draws === 1 ? '' : 's'} draw for real at these paths.`
    : '\nNo installed mod owns a terrain or liquid effect at the paths the runtime reads: every one of them keeps Universal\'s ground and liquids.'
);
