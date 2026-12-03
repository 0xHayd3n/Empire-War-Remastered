import assert from 'node:assert/strict';
import { mapPaths } from '../public/js/mapreference.js';
import { isMarkerRole } from '../public/js/game/markerrole.js';
import { assignBaseLayout } from '../public/js/game/baselayoutdata.js';
import { savedCompanyMarker } from '../public/js/game/campaignland.js';
import { markers } from '../public/js/game/campaignbattle.js';

for (const [ref, dest] of [
  [' Test World ', ['Data/Art/Maps/Test World.ted', 'Data/CustomMaps/Test World.ted']],
  ['Maps\\The Rim\\Base.TED', ['Data/Art/Maps/The Rim/Base.TED']],
  ['.\\Data\\CustomMaps\\Base.ted', ['Data/CustomMaps/Base.ted']],
  ['Data\\Scenarios\\Planet', ['Data/Scenarios/Planet.ted']],
  ['', []],
  ['../Base', []],
  ['Data/Art/Maps/../Base', []],
  ['/Base', []],
  ['https://example.org/Base', []]
])
  assert.deepEqual(mapPaths(ref), dest);
assert.deepEqual(mapPaths('Home.ted', 'Data/CustomMaps/'), ['Data/CustomMaps/Home.ted']);
const t = (name, parent = null, specific = []) => ({
  name,
  parent,
  list: field => (field === 'Marker_For_Specific_Object_Type' ? specific : [])
});
const marker = (type, id) => ({ type, id, pos: [id * 20, 135, 92], x: id * 20, y: 135, rot: [0, 0, 90] });
const company = t('My company'),
  d = t('Defending Forces Position'),
  inside = t('IN_BASE_SPECIAL_STRUCTURE_POSITION');
const map = {
  objects: [
    marker(t('Mountain pass', t('Parent variant', d)), 1),
    marker(t('West base', inside), 2),
    marker(t('Fixed AA', inside, ['My AA']), 3),
    marker(t('Attacker_Entry_Position_Decor'), 4)
  ]
};
const record = { type: company, owner: 'Example', markerId: 1 };
const layout = assignBaseLayout({ owner: 'Example', groundStructures: [], garrison: [record] }, map.objects);
assert.deepEqual(
  layout.units.map(s => s.record),
  [record]
);
assert.deepEqual(
  layout.buildings.map(s => s.fixed),
  [false, true]
);
assert.deepEqual(savedCompanyMarker(map, 1), { x: 20, y: 135, heading: 0 });
assert.equal(markers(map, 'Defending Forces Position').length, 1);
assert.equal(isMarkerRole(map.objects[3].type, 'Attacker Entry Position'), false);
// A Galactic Conquest player need never have opened the skirmish list. Exercise the real TED
// readers on a cold VFS with one custom-only reference and one art/custom collision.
const { loadMap, loadMapHeader, loadMapLayoutHeader } = await import('../public/js/ted.js');
const header = kind => {
  const bytes = new Uint8Array(14),
    dv = new DataView(bytes.buffer);
  dv.setUint32(4, 6, true);
  bytes[8] = 1;
  bytes[9] = 4;
  dv.setInt32(10, kind, true);
  return bytes;
};
const files = new Map([
    ['Data/CustomMaps/Colony.ted', header(1)],
    ['Data/Art/Maps/Twin.ted', header(1)],
    ['Data/CustomMaps/Twin.ted', header(2)]
  ]),
  fetched = [];
const original = globalThis.fetch;
try {
  globalThis.fetch = async url => {
    const path = decodeURIComponent(String(url).replace(/^asset\//, ''));
    fetched.push(path);
    const data = files.get(path);
    return new Response(data, { status: data ? 200 : 404 });
  };
  assert.equal((await loadMap('Colony')).sourcePath, 'Data/CustomMaps/Colony.ted');
  assert.deepEqual(fetched, ['Data/Art/Maps/Colony.ted', 'Data/CustomMaps/Colony.ted']);
  assert.equal((await loadMapHeader('Colony')).kind, 1);
  assert.deepEqual((await loadMapLayoutHeader('Colony')).markers, []);
  assert.equal((await loadMap('Twin')).sourcePath, 'Data/Art/Maps/Twin.ted');
  assert.equal((await loadMapHeader('Data\\CustomMaps\\Twin')).kind, 2);
  await assert.rejects(loadMap('Data/CustomMaps/NotHere'), /map not found/);
} finally {
  globalThis.fetch = original;
}
console.log('PASS: cold campaign/custom map resolution, explicit path precedence, inherited tactical roles and matching saved slots.');
