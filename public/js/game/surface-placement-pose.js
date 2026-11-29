// A map miniature is a still, not a tactical unit. Resolve the actual member's
// authored rig and pose it in model space before it can enter the scene.
import { AnimState, loadALA } from '../ala.js';
import { findFiles } from '../vfs.js';
import { heldEquipment, equipSurfaceFigure } from './surface-equipment.js';
import { resolveSurfaceRig } from './surface-company-kit.js';

let index;
const still = /_(?:IDLE|ATTENTION|ATTACKIDLE|CROUCHIDLE|MOVE|BUILD|CINEMATIC)_\d\d\.ALA$/;
function clipIndex() {
  // One name-only listing per mounted frame, including non-zero idle variants.
  // Never probe a different profile, play a script or fetch an entire clip set.
  return (index ||= findFiles('MODELS\\\\[^\\\\]*\\.ALA$')
    .then(paths => {
      const byRig = new Map();
      for (const path of paths) {
        const file = path.split(/[\\/]/).pop().toUpperCase(),
          key = file.slice(0, -7);
        if (!still.test(file)) continue;
        if (!byRig.has(key)) byRig.set(key, []);
        byRig.get(key).push(file);
      }
      for (const files of byRig.values()) files.sort();
      return byRig;
    })
    .catch(() => null));
}
const arm = /arm(?!or|ature)|clavicle|elbow|shoulder/i;
function changed(b) {
  const rest = b.userData.rest;
  return rest && (b.quaternion.angleTo(rest.q) > 0.06 || b.position.distanceToSquared(rest.p) > 0.001);
}

// Only these resolved XML facts cross into a portrait worker, never a live type or skeleton.
export function poseRig(type) {
  const cats = type?.categories(),
    vehicle = /vehicle/i.test(type?.tag || '') || cats?.has('VEHICLE');
  const foot = /infantry/i.test((type?.tag || '') + ' ' + (type?.str('MovementClass') || '')) || cats?.has('INFANTRY') || cats?.has('INFANTRYHERO');
  const override = type
      ?.raw('Land_Model_Anim_Override_Name')
      ?.map(s => s.trim())
      .filter(Boolean)
      .at(-1)
      ?.replace(/\.alo$/i, '')
      .toUpperCase();
  const parts = !vehicle && foot ? heldEquipment(type) : [];
  const spawn = !parts.length && foot && /^GenericCompanySpawner(?:\.lua)?$/i.test(type?.str('Lua_Script').trim()) ? type.name.toUpperCase() : '';
  const drawn = /\bHOLSTER_WEAPON\b/i.test((type?.str('LandBehavior')||'')+' '+(type?.str('Behavior')||'')) && type.str('Holster_Weapon_Bone_Name').trim().toUpperCase();
  const cinematic = type?.name?.toUpperCase()==='MOV_MOTHMA' && type.str('Land_Model_Name').trim().toUpperCase()==='MOV_MOTHMA.ALO';
  return { override: override || '', vehicle: !!vehicle, foot: !!foot, ...(cinematic ? {cinematic:true} : {}), ...(parts.length ? {parts} : {}), ...(spawn ? {spawn} : {}), ...(drawn ? {drawn} : {}) };
}

export async function posePlacement(inst, type, file, kind, wanted = () => true, teamColor = null) {
  const rig = await resolveSurfaceRig(file,poseRig(type));
  if (!wanted() || !(await poseStill(inst, file, kind, rig, wanted)) || !wanted()) return false;
  if (kind !== 'building') await equipSurfaceFigure(inst, rig.parts, teamColor, wanted);
  return wanted();
}

export async function poseStill(inst, file, kind, rig = {}, wanted = () => true) {
  if (inst.bones.length < 2) return true; // A rigid mesh is already authored in place.
  const building = kind === 'building', arms = !building && inst.bones.some(b => arm.test(b.name));
  const needsPose = !building && !rig.vehicle && (arms || (inst.skins.length && (rig.foot || kind === 'infantry')));
  const model = file.replace(/\.alo$/i, '').toUpperCase();
  const bases = [...new Set([rig.override, model, 'MOV_' + model, 'MOV_E' + model.slice(1)].filter(Boolean))];
  const known = await clipIndex();
  const idles = rig.drawn ? ['ATTACKIDLE','CROUCHIDLE','IDLE','ATTENTION'] : ['IDLE','ATTENTION','ATTACKIDLE','CROUCHIDLE'];
  for (const mode of building ? ['IDLE', 'BUILD'] : [...idles, ...(rig.cinematic ? ['CINEMATIC'] : []), ...(needsPose ? ['MOVE'] : [])]) {
    for (const base of bases) {
      const prefix = base + '_' + mode;
      for (const name of known ? known.get(prefix) || [] : [prefix + '_00.ALA']) {
        if (!wanted()) return false;
        const clip = await Promise.resolve(loadALA(name)).catch(() => null);
        if (!wanted()) return false;
        if (!clip?.frames) continue;
        const state = new AnimState(inst, clip);
        if (!state.bound.length || (needsPose && !state.bound.some(({ bone }) => (arms ? arm.test(bone.name) : bone.parent !== inst.root))))
          continue;
        const prior =
          needsPose &&
          state.bound.map(({ bone: b }) => [
            b,
            b.position.clone(),
            b.quaternion.clone(),
            b.visible,
            b.userData.baseVis,
            b.userData.animHid
          ]);
        state.seek(mode === 'BUILD' ? 1 : 0.31);
        if (!needsPose || state.bound.some(({ bone }) => (!arms || arm.test(bone.name)) && changed(bone))) {
          // syncSkins keeps child meshes of a hidden joint off while allowing
          // its skeleton to animate. In a drawn idle the joint is visible again;
          // restore its named held part, not its idle FX, trails or holster.
          if (rig.drawn && /ATTACKIDLE|CROUCHIDLE/.test(mode)) {
            const joint = String(rig.drawn).replace(/^B_/, '');
            for (const [n,g] of inst.meshByName) {
              const part = n.toUpperCase().replace(/^B_/, '');
              if ((part===joint || (part==='HILT' && /SABER|SABRE/.test(joint))) && g.parent?.visible && !g.parent.userData.animHid) g.visible=true;
            }
          }
          return true;
        }
        // Don't contaminate the next candidate with an incompatible partial rig.
        for (const [b, p, q, visible, baseVis, hid] of prior) {
          b.position.copy(p);
          b.quaternion.copy(q);
          b.visible = visible;
          b.userData.baseVis = baseVis;
          b.userData.animHid = hid;
        }
        inst.syncFromBones();
      }
    }
  }
  // Keep authentic rigid vehicles/buildings. An unposed person instead tries
  // another real member, then the existing movable portrait/name fallback.
  return !needsPose;
}
