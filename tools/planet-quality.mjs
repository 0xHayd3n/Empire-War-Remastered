import { parseALO } from '../public/js/alo.js';
import { planetShells } from '../public/js/game/planet-shell.js';

// Match authored type IDs, never a translated label, biome, texture or a
// substring. The Web Way suffix identifies a map layout, not another planet.
const identity = id => id.toLowerCase().replace(/_ww$/i, '').replace(/[\s_'-]/g, '');
const fileKey = s => s.toUpperCase();
const safe = s => typeof s === 'string' && /^[\w .'-]+$/.test(s);
export function surveyGlobes(archive, files) {
  const textures = new Map(), out = Object.create(null);
  function pixels(file) {
    if (!file) return 0;
    const name = file.replace(/^.*[\\/]/, ''), key = archive.resolve('Data/Art/Textures/' + (/\.\w+$/.test(name) ? name : name + '.dds'));
    if (!key) return 0;
    if (!textures.has(key)) {
      const b = archive.readPart(key, 0, 148);
      let w = 0, h = 0;
      if (b?.length >= 128 && b.toString('ascii', 0, 4) === 'DDS ') { w = b.readUInt32LE(16); h = b.readUInt32LE(12); }
      else if (b?.length >= 18 && /\.TGA$/.test(key) && [2, 3, 10, 11].includes(b[2])) { w = b.readUInt16LE(12); h = b.readUInt16LE(14); }
      textures.set(key, w > 1 && h > 1 && w <= 16384 && h <= 16384 ? w * h : 0);
    }
    return textures.get(key);
  }
  for (const file of files) {
    if (!safe(file)) continue;
    try {
      const key = archive.resolve('Data/Art/Models/' + (/\.alo$/i.test(file) ? file : file + '.alo'));
      if (!key || archive.index.get(key).size > 32 * 1024 ** 2) continue;
      const b = archive.read(key), model = parseALO(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { outline: 'planet' }), shells = planetShells(model);
      if (!shells) continue;
      const states = shells.map(i => {
        const { material: { params: p }, geometry } = model.meshes[i].subs[0];
        const maps = [p.BaseTexture, p.NormalTexture, p.CloudTexture, p.CloudNormalTexture].map(f => f ? pixels(f) : null);
        return { i, base: p.BaseTexture, pixels: maps[0], layers: maps.slice(1).reduce((n,v) => n + (v || 0), 0), tris: geometry.nPrims, complete: maps.every(v => v !== 0) };
      });
      out[fileKey(file)] = states;
    } catch { /* Unreadable art is never a candidate. */ }
  }
  return out;
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
export function linkGlobes(profiles, surveys) {
  const bank = new Map(), hosts = [], plans = Object.create(null);
  for (const p of profiles) {
    const plansForHost = plans[p.id] = Object.create(null), seen = new Map();
    for (const world of p.planets) {
      const [id, , , , , file] = world, states = surveys[p.id]?.[fileKey(file || '')];
      if (world[7] || !id || !states) continue;
      const k = identity(id), address = [id.toUpperCase(), fileKey(file)].join('|');
      if (seen.has(address)) { seen.get(address).worlds.push(world); continue; }
      const row = { p, file, states, address, plansForHost, worlds: [world], k };
      seen.set(address, row); hosts.push(row);
      if (!bank.has(k)) bank.set(k, []);
      bank.get(k).push(row);
    }
  }
  for (const h of hosts) {
    const score = s => [s.pixels || 0, Number(identity(s.base).includes(h.k)), s.layers, s.tris];
    const plan = [0, 1].map(view => {
      let best = h;
      for (const row of bank.get(h.k)) {
        const s = row.states[view];
        if (s.complete && compare(score(s), score(best.states[view])) > 0) best = row;
      }
      if (best === h) return null; // Same-quality mounts don't need another download.
      if (view === 0) {
        const cell = best.worlds[0][9], sheet = cell && best.p.sheets?.[cell[0]];
        if (sheet) for (const w of h.worlds) w[10] = [sheet, cell[1]];
      }
      return [`UXA${best.p.id}_${best.p.revision}__${best.file}`, best.states[view].i];
    });
    if (plan.some(Boolean)) h.plansForHost[h.address] = plan;
  }
  return plans;
}
