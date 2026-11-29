// The retail base game is not a separate Universal menu profile. Read its real
// archives (--base), or apply --mod directories in mounting order, parent first.
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { openGame } from './megfs.mjs';
import { loadGameData } from '../public/js/gamedata.js';
import { auditPortraitRoster } from './portrait-roster-audit.mjs';
const { values } = parseArgs({ options: { game: { type: 'string' }, base: { type: 'boolean' }, mod: { type: 'string', multiple: true, default: [] } } });
const game = values.game || process.env.SWR_GAME;
if (!game || !existsSync(join(game, 'GameData'))) throw Error('Set SWR_GAME or pass --game <Empire at War install>.');
for (const layer of values.mod) if (!existsSync(join(layer, 'Data')) && !existsSync(join(layer, 'data'))) throw Error('Missing mod layer: ' + layer);
const archive = openGame(game, values.mod, { expansion: !values.base });
try {
  globalThis.fetch = async url => {
    const path = String(url);
    if (path.startsWith('api/find?q=')) {
      const re = new RegExp(decodeURIComponent(path.slice(11)), 'i');
      return Response.json([...archive.index.keys()].filter(name => re.test(name)));
    }
    const key = archive.resolve(decodeURIComponent(path.replace(/^asset\//, '').split('?')[0]));
    const body = key && archive.read(key);
    return new Response(body || null, { status: body ? 200 : 404 });
  };
  await loadGameData();
  const stats = await auditPortraitRoster({ js: new URL('../public/js/', import.meta.url).href });
  console.log('PASS', [values.base ? 'EaW' : 'FoC', ...values.mod.map(p => basename(p))].join(' + '), stats);
} finally { archive.close(); }
