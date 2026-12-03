// Static survey marker for a real TED control point that has no drawable body.
// This neutral map annotation isn't a capturable unit, faction flag or build site.
import * as T from 'three';
import { animName, loadALA, AnimState } from '../ala.js';

export function surveyBeacon() {
  const root = new T.Group(), materials = [], geometries = [];
  function part(geo, color, z, turn = false) {
    const mat = new T.MeshBasicMaterial({color}), mesh = new T.Mesh(geo, mat);
    if (turn) mesh.rotation.x = Math.PI/2;
    mesh.position.z = z; root.add(mesh); materials.push(mat); geometries.push(geo);
  }
  part(new T.CylinderGeometry(.27,.34,.11,8),0x73888d,.055,true);
  part(new T.CylinderGeometry(.06,.09,.58,6),0x415965,.39,true);
  part(new T.OctahedronGeometry(.20),0xc3efee,.79);
  root.name = 'Control point · survey beacon';
  return {root, dispose() { for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); }};
}

// Don't display a tactical faction emblem or capture progress in the survey.
export async function neutralPoint(inst, type, file) {
  const row = type?.tuples('Faction_Anim_Subindex').find(([name]) => name.toUpperCase() === 'NEUTRAL');
  const sub = Number.parseInt(row?.[1], 10);
  if (Number.isFinite(sub)) {
    for (const base of new Set([type.str('Land_Model_Anim_Override_Name'),file].filter(Boolean))) {
      const clip = await Promise.resolve(loadALA(animName(base, 'IDLE', sub))).catch(() => null);
      if (clip) { new AnimState(inst, clip).step(0); break; }
    }
  }
  for (const [name,node] of inst.meshByName) {
    const on = name === 'LIGHT_NEUTRAL';
    if (!on && !/_SYMBOL(?:$|_|#)/i.test(name)) continue;
    node.visible = on; node.userData.hidByBone = false;
    const bone = inst.bone(name); if (bone) bone.visible = on;
  }
  inst.syncFromBones();
}
