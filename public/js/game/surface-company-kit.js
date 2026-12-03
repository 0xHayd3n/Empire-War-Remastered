// Some EAWX strategic companies name a display body with only a ROOT marker.
// Their mounted GenericCompanySpawner descriptor names the actual squads. Read
// its literal data (never execute a script), accepting only an unconditional
// initial squad member with the same ground body and animation family. Unknown
// or ambiguous descriptors keep the original display body with no guessed kit.
import { db } from '../gamedata.js';
import { findFiles, fetchText } from '../vfs.js';
import { surfaceSubject } from './surface-models.js';
import { heldEquipment } from './surface-equipment.js';

let names;
const cache = new Map();
export function initialSquads(text) {
  const literal = String(text || '').replace(/--[^\r\n]*/g,'');
  if(!/\bScripts\s*=\s*\{\s*["']company-spawn["']\s*,?\s*\}/i.test(literal)) return [];
  const start=/\bSpawn_Units\s*=\s*\{/.exec(literal); if(!start)return [];
  // Do not take lookalike keys from other tables in the same file.
  let depth=1,end=start.index+start[0].length;const from=end;
  for(;end<literal.length && depth;end++){if(literal[end]==='{')depth++;else if(literal[end]==='}')depth--;}
  const data=literal.slice(from,end-1), squads=[];
  for(const m of data.matchAll(/\[\s*["']([\w]+)["']\s*\]\s*=\s*\{\s*DEFAULT\s*=\s*\{\s*Initial\s*=\s*(\d+)\s*,\s*Reserve\s*=\s*\d+\s*,?\s*\}\s*,?\s*\}/gi))
    if(+m[2]>0)squads.push({type:m[1],count:+m[2]});
  return squads;
}
export async function resolveSurfaceRig(file,rig) {
  if(!rig?.spawn || rig.parts) return rig;
  const key=JSON.stringify([rig.spawn,file.toUpperCase(),rig.override]);
  if(!cache.has(key))cache.set(key,(async()=>{
    names ||= findFiles('GAMEOBJECTS\\\\COMPANY-OBJECTS\\\\[^\\\\]+\\.LUA$').then(paths=>{
      const byName=new Map();for(const p of paths){const n=p.split(/[\\/]/).pop().slice(0,-4).toUpperCase();byName.set(n,byName.has(n)?'':p);}return byName;
    });
    const path=(await names).get(rig.spawn); if(!path)return [];
    const squads=initialSquads(await fetchText(path)).sort((a,b)=>b.count-a.count);
    for(const {type} of squads) {
      for(const member of surfaceSubject(db.type(type),'unit').bodies) {
        if(member.str('Land_Model_Name').trim().toUpperCase()!==file.toUpperCase())continue;
        const override=member.str('Land_Model_Anim_Override_Name').trim().replace(/\.alo$/i,'').toUpperCase();
        if(override!==rig.override)continue;
        const parts=heldEquipment(member);if(parts.length)return parts;
      }
    }
    return [];
  })().catch(()=>[]));
  return {...rig,parts:await cache.get(key)};
}
