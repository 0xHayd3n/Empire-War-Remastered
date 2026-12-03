import { loadALO } from '../alo.js';
import { loadTexture } from '../dds.js';
import { buildModel } from '../model.js';
import { activeLanguage } from '../language.js';
import { fitShell, planetShells } from './planet-shell.js';

export async function installedPlanetPlans() {
  if (!document.querySelector('meta[name="swr-universal"]')) return {};
  try {
    const r = await fetch('/api/universal/atlas/planet-models?language=' + activeLanguage);
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}

async function donorShell(ref, host) {
  if (!ref) return null;
  const [file, index] = ref;
  const model = await loadALO(file);
  if (!model || !planetShells(model)?.includes(index)) return null;
  const mesh = model.meshes[index], p = mesh.subs[0].material.params;
  // Disappeared/incomplete local mount or unsupported texture: use the real
  // host body, not an untextured donor or an asset of the same name in the host.
  const maps = await Promise.all([p.BaseTexture, p.NormalTexture, p.CloudTexture, p.CloudNormalTexture].filter(Boolean).map(async f => {
    const t = loadTexture(f); await t.userData.ready;
    return !t.userData.missing && t.image?.width > 1 && t.image?.height > 1;
  }));
  return maps.every(Boolean) ? fitShell(mesh, host) : null;
}

export async function installedPlanetModel(file, plan) {
  const host = await loadALO(file), slots = host && planetShells(host);
  if (!slots) return null;
  const subs = await Promise.all(plan.map((ref, v) => donorShell(ref, host.meshes[slots[v]]).catch(() => null)));
  if (!subs.some(Boolean)) return null;
  const meshes = host.meshes.slice();
  if (slots[0] === slots[1]) {
    const m = meshes[slots[0]], name = m.name.replace(/_ALT0/i, '');
    // A native all-distance body still needs near/far switching if the donor
    // supplies separate assets. Its authored bone and animation don't change.
    meshes[slots[0]] = { ...m, name: name + '_ALT0', subs: subs[0] || m.subs };
    meshes.push({ ...m, name: name + '_ALT1', subs: subs[1] || m.subs });
  } else for (const [v, i] of slots.entries()) if (subs[v]) meshes[i] = { ...meshes[i], subs: subs[v] };
  const inst = buildModel({ ...host, meshes }, { alts: [0, 1, 2] });
  inst.planetArt = plan.map((ref, v) => subs[v] ? ref : null);
  return inst;
}
