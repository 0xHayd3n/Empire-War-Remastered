import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digest } from './workshop-battle-art.mjs';
import { dossierPhotos } from './planet-dossier-photos.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-archive-'));
try {
  const map = 'DATA/ART/MAPS/SHARED.TED',
    bytes = Buffer.from('reviewed TED'),
    image = Buffer.from('private JPEG'),
    mapSHA = digest(bytes),
    imageSHA = digest(image),
    stack = 'f'.repeat(64),
    item = '123',
    planet = 'Planet_A',
    kind = 'land',
    row = { mode: 'planet', planet, map, kind, status: 'verified photo' },
    key = map.replaceAll('/', '\\'),
    game = {
      index: new Map([[key, { size: bytes.length, file: path.join(dir, mapSHA), readBytes: () => bytes }]]),
      resolve: n => (n === map ? key : null)
    };
  const manifest = { stack, version: 1, photos: [{ source: 'reviewed-map-capture', map, planet, kind, mapSHA, imageSHA }] };
  fs.writeFileSync(path.join(dir, stack + '.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, imageSHA + '.jpg'), image);
  const catalog = (rows, profile = item) =>
    fs.writeFileSync(path.join(dir, item + '.json'), JSON.stringify({ item: profile, stack, rows }));
  const store = () => dossierPhotos(game, item, dir, dir);
  catalog([row]);
  let lookup = store();
  assert.deepEqual(await lookup(map, kind, planet), { bytes: image, mapSHA });
  assert.equal(await lookup(map, kind, 'Planet_B'), null);
  assert.equal(await lookup(map, 'space', planet), null);
  assert.equal(await lookup('DATA/CUSTOMMAPS/SHARED.TED', kind, planet), null);
  assert.equal(dossierPhotos(game, '456', dir, dir), null);
  game.index.get(key).file = path.join(dir, 'b'.repeat(64));
  assert.equal(await lookup(map, kind, planet), null);
  game.index.get(key).file = path.join(dir, mapSHA);
  catalog([row, row]);
  assert.equal(await store()(map, kind, planet), null);
  catalog([{ ...row, status: 'no verified photo' }]);
  assert.equal(await store()(map, kind, planet), null);
  catalog([row], '456');
  assert.equal(store(), null);
  catalog([row]);
  fs.writeFileSync(path.join(dir, imageSHA + '.jpg'), 'changed');
  assert.equal(await store()(map, kind, planet), null);
  console.log('PASS: archived planet captures require the mounted profile, reviewed planet, exact map and intact image.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
