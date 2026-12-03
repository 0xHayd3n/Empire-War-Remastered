// Refinish the drawn surface of exact stock props. No geometry, prop placements,
// animation, collision, picks or simulation data is replaced.
import * as T from 'three';
import { parseDDS } from '../dds.js';
import { fetchBinary } from '../vfs.js';
import { digest } from '../texture-showcase/recipes.js';
import { instanceable, sceneryInputs } from '../model.js';
import { groveMaterial } from './endor-grove.js';

const art = new URL('../../art/', import.meta.url);
const key = s => s.replace(/\.(?:DDS|TGA)$/i, '').toUpperCase();
const pair = (color, normal) => `${key(color)}:${key(normal)}`;

async function loadMaps(row, first, signal, owned) {
  for (const k of ['color','surface']) {
    const r = await fetch(new URL(`${row.pack}/${row.id}-${k}.dds`,art),{signal});
    if (!r.ok) throw Error('Missing scenery ' + row.id + ' ' + k);
    const b = await r.arrayBuffer();
    if (await digest(b) !== row[k+'Hash']) throw Error('Changed scenery donor ' + row.id + ' ' + k);
    const d = parseDDS(b);
    if (d.width!==2048 || d.height!==2048 || d.mipmaps.length!==12 || d.format!==T.RGBA_S3TC_DXT5_Format)
      throw Error('Incomplete scenery scan ' + row.id);
    const mips = d.mipmaps.slice(first), texture = new T.CompressedTexture(mips,mips[0].width,mips[0].height,d.format);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.magFilter = T.LinearFilter;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    owned.push(texture);
  }
}

export async function prepareStockScenery(game, policy, first, signal) {
  const owned=[], changed=[], counts={}, materials=new Map(), textures=new Map();
  let on = false;
  const update = use => {
    if (on===use) return;
    for (const [part, original, modern, holder] of changed) {
      part.reviewedScenery = use ? { original, material: modern } : null;
      part.material = use ? modern : original;
      game.batches?.plans.delete(holder);
    }
    on=use;
  };
  const dispose = () => {update(false); for (const o of owned) o.dispose(); owned.length=0;};
  try {
    const winners={...policy.sources};
    for (const [model, def] of Object.entries(policy.targets)) winners['DATA/ART/MODELS/'+model]=def.hash;
    await Promise.all(Object.entries(winners).map(async ([file, hash])=>{
      const b=await fetchBinary(file,{keep:false});
      if (!b || await digest(b)!==hash) throw Error('Changed stock scenery: '+file);
    }));
    for (const [family, row] of Object.entries(policy.donors)) {
      const begin=owned.length;
      await loadMaps(row,first,signal,owned);
      textures.set(family,[owned[begin],owned[begin+1],row.tileMeters]);
    }
    function finish(family, old) {
      const flags=['FOW_DIM','SELF_SHADOW'].filter(flag=>old.defines?.[flag]), k=[family,...flags].join(':');
      if (!textures.has(family)) throw Error('Unknown stock scenery finish: '+family);
      if (materials.has(k)) return materials.get(k);
      const [color,surface,tileMeters]=textures.get(family), m=groveMaterial(color,surface,false);
      m.defines={NATURAL_STONE:1,SCENERY_SCAN:1,...Object.fromEntries(flags.map(flag=>[flag,1]))};
      m.side=old.side;
      m.uniforms.colorization.value.w=1/(10*tileMeters);
      m.uniforms.specular.value.setRGB(.16,.16,.16);
      m.uniforms.emissive.value.setRGB(.027,.026,.023);
      m.name='Reviewed scenery · '+family;
      instanceable.add(m);
      materials.set(k,m);
      owned.push(m);
      return m;
    }
    for (const p of game.props) {
      const name=p.modelFile.toUpperCase(), def=policy.targets[name];
      if (!def) continue;
      let count=0;
      p.grp.traverse(part=>{
        const old=part.material, src=part.isMesh && sceneryInputs(old);
        if (!src || old.defines?.ALPHA || old.defines?.SKINNED || old.defines?.ADDITIVE || old.defines?.UNLIT) return;
        const family=def.slots[pair(src.color,src.normal)];
        if (!family) return;
        changed.push([part,old,finish(family,old),p.grp]);
        count++;
      });
      if (!count) throw Error('Missing reviewed opaque surfaces on '+name);
      counts[name]=(counts[name]||0)+1;
    }
    for (const [name,def] of Object.entries(policy.targets))
      if (counts[name]!==def.count) throw Error('Changed stock scenery placements: '+name);
    if (signal.aborted) throw Error('Scenery preparation cancelled');
    return {update,dispose,shaders:[...materials.values()],receipt:{parts:changed.length,counts,tier:2048>>first}};
  } catch(e) { dispose(); throw e; }
}
