// Nightly's default for page-owned gameplay surfaces. Simulation, saves and the
// explicit render-worker path continue to use the native types.
const assets = new URL('../../vendor/fiber/', import.meta.url);
let unavailable = false;
// Universal consumes its launch query before entering a mounted era's setup.
// A renderer override belongs to that mounted window, not to its current URL.
const launchSearch = globalThis.location?.search;

export function wantsFiberRenderer(search = launchSearch) {
  if (unavailable) return false;
  const params = new URLSearchParams(search);
  return !['native', 'legacy', 'webgl'].includes(params.get('renderer')) && !params.has('webgl') && !params.has('worker');
}

export async function openFiberRenderer(options) {
  if (!wantsFiberRenderer() || typeof document === 'undefined') return null;
  try {
    const { createFiberRenderer } = await import(new URL('runtime.js', assets).href);
    // The game sizes its canvas buffer with setSize(..., false) and uses CSS for
    // layout. Do not let Fiber's first mount (before DOM insertion) write 0px CSS.
    return await createFiberRenderer({ ...options, preserveCanvasStyle: true });
  } catch (error) {
    unavailable = true;
    console.warn('Fiber renderer unavailable; using the normal renderer for this window.', error);
    return null;
  }
}

export function wantsSpaceLook(setup) {
  // Only called by the tactical space game. The renderer-only look is independent
  // of edition, ordered mods, saves, and live/replayed network inputs.
  return !!setup && !setup.attract && !setup.headless;
}

export function calibratedOrbit(setup, { foc, stock }) {
  return !!(stock && foc && setup.mapFile?.toLowerCase() === '_space_planet_abregadorae_01.ted');
}

export async function openFiberOrbit(view, options) {
  const { createSpaceAtmosphere } = await import(new URL('orbital.js', assets).href);
  return createSpaceAtmosphere(view, options);
}
