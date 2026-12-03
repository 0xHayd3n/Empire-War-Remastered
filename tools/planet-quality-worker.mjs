import { parentPort, workerData } from 'node:worker_threads';
import { openGame } from './megfs.mjs';
import { loadPack } from './universal-library.mjs';
import { surveyGlobes } from './planet-quality.mjs';
const { game, home, id, revision, folder, files } = workerData;
const pack = id === 'stock' ? null : loadPack(home, id, folder);
if ((pack?.revision || 'stock') !== revision) throw Error('Planet art revision changed.');
const art = openGame(game, [], { packedLayer: pack?.entries });
try { parentPort.postMessage(surveyGlobes(art, files)); } finally { art.close(); }
