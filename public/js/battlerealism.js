// Saved individual choices remain intact. Inherited properties (including AA, master shadows,
// render scale and HDR) stay live under either override; never serialize the effective view.
const original = { spacePresentation: 'inherit', surfaceRelief: 0, environmentLight: 0, materialFinish: 0,
  contactShade: 0, lensStreaks: 0, terrainLayers: 0, groundDaylight: false, rainSurfaces: false, cloudReceivers:false, litPuffs:false, mapReflections:false, leafLight:false, waterOptics:false, localSoil:false, aerialDepth: false, sharedWind: false, steadyDetail: false, planetAir: 0, orbitalLighting: 'map', closeHullEdges: false, fleetCoverage: false,
  closeHullShadows: false, sceneLight: false, hullBlastLight: false, hullDamageMarks: false, destroyerDetail: 'stock', destroyerSurface: 'stock' };
const realistic = { ...original, spacePresentation: 'deep-space', surfaceRelief: .55, environmentLight: .35,
  contactShade: .55, materialFinish: .7, terrainLayers: .85, groundDaylight: true, rainSurfaces: true, cloudReceivers:true, litPuffs:true, mapReflections:true, leafLight:true, waterOptics:true, localSoil:true, aerialDepth: true, sharedWind: true, steadyDetail: true, planetAir: .8, orbitalLighting: 'bounce', closeHullEdges: true,
  fleetCoverage: true, closeHullShadows: true, sceneLight: true, hullBlastLight: true, hullDamageMarks: true, destroyerDetail: 'finish', destroyerSurface: 'orbit' };
// A lighting-only treatment. Do not turn on hull replacements, supersampling, contact
// shade, map remasters, or new gameplay effects just to opt in to scene lighting.
const atmosphere = {
  spacePresentation: 'deep-space', orbitalLighting: 'bounce', sceneLight: true, hullBlastLight: true,
  groundDaylight: true, cloudReceivers: true, localSoil: true, aerialDepth: true, litPuffs: true
};
const cache = new WeakMap();
export const hasBattleAtmosphere = prefs => prefs.battleRealism !== 'off' && prefs.battleAtmosphere === 'atmospheric';
export function battlePrefs(prefs, allowAtmosphere = true) {
  const mode = prefs.battleRealism, enhanced = allowAtmosphere && hasBattleAtmosphere(prefs);
  if (!enhanced && mode !== 'on' && mode !== 'off') return prefs;
  let variants = cache.get(prefs);
  if (!variants) cache.set(prefs, variants = new Map());
  const key = (mode === 'on' || mode === 'off' ? mode : 'custom') + (enhanced ? ':air' : '');
  if (!variants.has(key)) variants.set(key, Object.freeze(Object.assign(Object.create(prefs),
    mode === 'on' ? realistic : mode === 'off' ? original : null, enhanced ? atmosphere : null)));
  return variants.get(key);
}
