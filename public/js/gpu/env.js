export const env = { programSources: null, lighting: null, softDepth: { name: 'softDepth' }, soft: true };

const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
export const webkit = /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);

const DROPPED = 'swr-webgpu-dropped';

// Private direct-renderer experiment. No storage access is required on workers.
export const compactParticleDirection = (() => {
  try { return globalThis.sessionStorage?.getItem('swr-webgpu-particle-compact-direction') === '1'; }
  catch { return false; }
})();

const dropped = () => {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DROPPED) === '1';
  } catch {
    return false;
  }
};

export function wantGPU() {
  if (typeof navigator === 'undefined' || !navigator.gpu || dropped()) return false;
  const params = new URLSearchParams(globalThis.location?.search);
  return !params.has('webgl') && params.get('renderer') !== 'webgl';
}

let dropping = false;
export function dropGPU() {
  if (dropping) return;
  dropping = true;
  if (typeof window === 'undefined') {
    postMessage({ gpuLost: true });
    return;
  }
  console.warn('webgpu: the graphics device keeps failing, reloading with WebGL');
  try {
    sessionStorage.setItem(DROPPED, '1');
  } catch {}
  window.swrLeaving = true;
  location.reload();
}
