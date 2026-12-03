import assert from 'node:assert/strict';
import { orbitalNeighborhood } from '../public/js/game/orbit-neighborhood.js';

const type = (name, pos, map, { label, background, tag = 'Planet' } = {}) => ({
  name, tag, label,
  list: () => tag === 'Planet' ? ['PLANET', 'SELECTABLE'] : [],
  bool: () => !!background,
  has: () => !!map,
  str: () => map || '',
  vec: () => pos
});
const bespin = type('Bespin', [0, 0, 0], '_MP_SPACE_BESPIN.TED');
const corellia = type('Corellia', [140, 50, 0], '_MP_SPACE_CORELLIA.TED');
const atzerri = type('Atzerri', [-20, 37, 0], '_MP_SPACE_ATZERRI.TED');
const ord = type('Ord_Mantell', [122, 76, 0], '_MP_SPACE_ORD_MANTELL.TED', { label: 'Ord Mantell' });
const types = [bespin, corellia, atzerri, ord, type('Bespin_WW', [0.01, 0.01, 0], 'alt-bespin.ted'),
  type('Icon_Shipyard', [0.1, 0.1, 0], 'decorative.ted'),
  type('Dust', [0.2, 0.2, 0], 'dust.ted', { background: true }),
  type('Banner', [0.3, 0.3, 0], 'banner.ted', { tag: 'GroundCompany' }),
  type('Annotation', [0.4, 0.4, 0])];
const get = (setup, map) => orbitalNeighborhood(setup, map, types, t => t.label);
const local = get({ mapFile: '_MP_SPACE_BESPIN.TED' });
assert.equal(local.relation, 'neighbor');
assert.equal(local.siteId, 'Bespin');
assert.equal(local.worldId, 'Atzerri');
assert.deepEqual(local.offset, [-20, 37]);
assert.equal(get({ mapFile: 'Bespin.ted', campaign: { planetType: 'Corellia' } }, { planet: 'Bespin' }).worldId, 'Ord_Mantell');
assert.equal(get({ mapFile: 'Orbital Skirmish.ted', planetBattle: { id: 'Ord Mantell' } }).worldId, 'Corellia');
assert.deepEqual(get({ mapFile: '_MOD_SPACE_BESPIN_ALT.TED' }, { planet: '' }), local);
assert.deepEqual(get({ mapFile: '_MP_SPACE_DEEP_CORE.TED' }), {
  relation: 'uncharted', site: null, siteId: null, world: null, worldId: null, map: '_MP_SPACE_DEEP_CORE.TED'
});
console.log('PASS orbital geography: exact locations, real nearest neighbors, proxy exclusion, and no invented named worlds');
