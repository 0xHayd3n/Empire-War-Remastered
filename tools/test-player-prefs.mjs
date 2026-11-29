import assert from 'node:assert/strict';
import { tacticalSpeed, saveTacticalSpeed, FAST_FORWARD } from '../public/js/game/galacticspeed.js';
import {geometryKey,readGeometry,saveGeometry,clearGeometry} from '../public/js/game/elementgeometry.js';
import { commonItemKey, itemKey, readItems, saveItem, resetItems } from '../public/js/game/interfaceitems.js';
import { layoutKey, readLayout, saveLayoutField } from '../public/js/game/interfacelayout.js';
import { applyPreferences, preferenceChanges, preferenceSnapshot } from '../public/js/playerprefs.js';
function store(seed) {
  const data = new Map(Object.entries(seed));
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const from = store({'swr-keys':'{"PAUSE":["KeyU"]}', 'swr-instant-setup':'{"players":["stock"],"budget":2000}', 'swr.mpname':'profile A'});
const before = preferenceSnapshot(from,{'swr-gfx':{shadows:true,bloom:true,battleRealism:'custom',level:2}});
from.setItem('swr-gfx','{"shadows":false,"bloom":true,"battleRealism":"on","level":-1}');
from.setItem('swr-subtitles','0'); from.setItem('swr-instant-setup','{"players":["another"],"budget":3000}');
from.removeItem('swr-keys'); from.setItem('swr.mpname','private');
const patch = preferenceChanges(before,preferenceSnapshot(from));
assert.deepEqual({...patch},{'swr-gfx/shadows':'false','swr-keys/PAUSE':null,'swr-instant-setup/budget':'3000','swr-subtitles':'0'});
const to=store({'swr.mpname':'profile B','swr-gfx':'{"shadows":true,"bloom":false,"battleRealism":"off","level":1}',
  'swr-keys':'{"PAUSE":["KeyJ"],"MOVE":["KeyV"]}','swr-instant-setup':'{"players":["mod"],"budget":1000}'});
applyPreferences(to,{...patch,'swr.mpname':'bogus','swr-gfx/battleRealism':'"on"','swr-instant-setup/players':'["bogus"]','swr-keys/__proto__':'["x"]'});
assert.deepEqual(JSON.parse(to.getItem('swr-gfx')),{shadows:false,bloom:false,battleRealism:'off',level:-1});
assert.deepEqual(JSON.parse(to.getItem('swr-instant-setup')),{players:['mod'],budget:3000});
assert.deepEqual(JSON.parse(to.getItem('swr-keys')),{MOVE:['KeyV']});
assert.equal(to.getItem('swr-subtitles'),'0'); assert.equal(to.getItem('swr.mpname'),'profile B');
const local = store({});
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
assert.equal(tacticalSpeed(), 1);
saveTacticalSpeed(1.25);
assert.equal(tacticalSpeed(), 1.25);
saveTacticalSpeed(9);
assert.equal(tacticalSpeed(), 1.25);
assert.equal(FAST_FORWARD, 2);

// Returning to traditional pause is portable without replacing a mod's other view settings.
const pauseSource=store({}), pauseDest=store({'swr-player-view-v1':'{"radarScale":1.5}'});
const initialPause=preferenceSnapshot(pauseSource,{'swr-player-view-v1':{pausePresentation:'frozen'}});
pauseSource.setItem('swr-player-view-v1','{"pausePresentation":"traditional"}');
applyPreferences(pauseDest,preferenceChanges(initialPause,preferenceSnapshot(pauseSource)));
assert.deepEqual(JSON.parse(pauseDest.getItem('swr-player-view-v1')),{radarScale:1.5,pausePresentation:'traditional'});
// The Galaxy Map planet view is one more choice in the same record: unedited defaults stay local.
const planetSource=store({}), planetDest=store({'swr-player-view-v1':'{"radarScale":1.5}'});
const initialPlanet=preferenceSnapshot(planetSource,{'swr-player-view-v1':{planetView:'surface'}});
planetSource.setItem('swr-player-view-v1','{"planetView":"organizer"}');
const planetPatch=preferenceChanges(initialPlanet,preferenceSnapshot(planetSource));
assert.deepEqual({...planetPatch},{'swr-player-view-v1/planetView':'"organizer"'});
applyPreferences(planetDest,planetPatch);
assert.deepEqual(JSON.parse(planetDest.getItem('swr-player-view-v1')),{radarScale:1.5,planetView:'organizer'});
applyPreferences(planetDest,{'swr-player-view-v1/planetView':null});
assert.deepEqual(JSON.parse(planetDest.getItem('swr-player-view-v1')),{radarScale:1.5});
// A mod switch carries only the edited mode/field, and reset propagates as a tombstone.
const stock = store({}), mod = store({}), space = layoutKey('space');
saveLayoutField('land', 'dock', 'right', mod);
saveLayoutField('space', 'spacing', 'compact', mod);
const empty = preferenceSnapshot(stock);
saveLayoutField('space', 'presentation', 'shared', stock);
const shared = preferenceSnapshot(stock);
assert.deepEqual({...preferenceChanges(empty,shared)},{[space+'/presentation']:'"shared"'});
applyPreferences(mod,preferenceChanges(empty,shared));
assert.equal(readLayout('space', mod).presentation,'shared');
assert.equal(readLayout('space', mod).spacing,'compact');
assert.equal(readLayout('land', mod).dock,'right');
assert.equal(readLayout('galaxy', mod).presentation,'original');
saveLayoutField('space','presentation','original',stock);
applyPreferences(mod,preferenceChanges(shared,preferenceSnapshot(stock)));
assert.equal(readLayout('space',mod).presentation,'original');
assert.equal(readLayout('space',mod).spacing,'compact');
mod.setItem(space,'not json');
assert.equal(readLayout('space',mod).dock,'left');
mod.setItem(space,'{"dock":"bogus","privateAction":"mod name"}');
assert.equal(readLayout('space',mod).dock,'left');
assert(!Object.hasOwn(preferenceSnapshot(mod),space+'/privateAction'));
const panels = store({}), galaxy = layoutKey('galaxy');
saveLayoutField('space','reserves','dock',panels);
saveLayoutField('space','artwork','icons',panels);
saveLayoutField('land','activity','strip',panels);
saveLayoutField('galaxy','priority','mod',panels);
saveLayoutField('galaxy','reserves','dock',panels); // not a strategic panel
saveLayoutField('space','heroes','unknown mod id',panels);
assert.deepEqual({...preferenceSnapshot(panels)}, {
  [space+'/reserves']:'"dock"',[space+'/artwork']:'"icons"',[layoutKey('land')+'/activity']:'"strip"',[galaxy+'/priority']:'"mod"'
});
applyPreferences(stock, {...preferenceSnapshot(panels), [galaxy+'/reserves']:'"strip"'});
assert.equal(readLayout('space',stock).reserves,'dock');
assert.equal(readLayout('space',stock).heroes,'original');
assert.equal(readLayout('galaxy',stock).priority,'mod');
assert(!('reserves' in JSON.parse(stock.getItem(galaxy))));
// Only built-in command identities are portable. Mod IDs, dialog names and controls
// with the same ID in different dialog resources remain separate.
const a = store({}), b = store({});
const pause = itemKey('hud','b_play_pause_t'), script = itemKey('hud','MOD_SCRIPT'),
  field = itemKey('field','IDD_MOD','IDC_OK'), another = itemKey('field','IDD_OTHER','IDC_OK');
saveItem('space',pause,'pin',a); saveItem('space',script,'strip',a);
saveItem('land',pause,'mark',a); saveItem('space',field,'mark',a); saveItem('space',another,'pin',a);
saveItem('space',itemKey('dialog','IDD_MOD'),'right',a);
assert(!readItems('space',a).has(another));
assert.equal(readItems('space',a).get(script),'strip');
const named=preferenceSnapshot(a);
assert.deepEqual({...named},{[commonItemKey('space')+'/b_play_pause_t']:'"pin"',[commonItemKey('land')+'/b_play_pause_t']:'"mark"'});
applyPreferences(b,named); assert.deepEqual([...readItems('space',b)],[[pause,'pin']]);
resetItems('space',a); applyPreferences(b,preferenceChanges(named,preferenceSnapshot(a)));
assert.equal(readItems('space',a).size,0); assert.equal(readItems('space',b).size,0); assert.equal(readItems('land',b).get(pause),'mark');
a.setItem(commonItemKey('space'),'{broken'); assert.equal(readItems('space',a).size,0);
const gs=store({}),gm=store({}),geo=geometryKey('space');
saveGeometry('space',pause,{x:34,size:85},gs);saveGeometry('space',script,{y:-13},gs);
saveGeometry('space',field,{opacity:60},gs);saveGeometry('land',pause,{size:125},gs);
assert(!preferenceSnapshot(gs)[geo+'/MOD_SCRIPT']);const portable=preferenceSnapshot(gs);
assert.deepEqual({...portable},{[geo+'/b_play_pause_t']:'"34,0,85,100"',[geometryKey('land')+'/b_play_pause_t']:'"0,0,125,100"'});
applyPreferences(gm,{...portable,[geo+'/panel-hud']:'"0,0,Infinity,0"'});assert.equal(readGeometry('space',gm).size,1);
assert.deepEqual(readGeometry('space',gm).get(pause),{x:34,y:0,size:85,opacity:100});
saveGeometry('space',pause,{size:-1},gs);assert.equal(readGeometry('space',gs).get(pause).size,85);
clearGeometry('space',gs);applyPreferences(gm,preferenceChanges(portable,preferenceSnapshot(gs)));
assert.equal(readGeometry('space',gm).size,0);assert.equal(readGeometry('space',gs).size,0);assert.equal(readGeometry('land',gm).get(pause).size,125);
console.log('Element geometry: private identities, portable transforms, bounded values and mode reset passed');
console.log('Named controls: mode isolation, portable pins, private dialog and script IDs, reset passed');
console.log('Interface layouts: isolated modes, cross-mount panels, reset and invalid storage passed');
console.log('Portable preferences: field-level merge, false, reset binding, untouched settings, local-only records passed');
