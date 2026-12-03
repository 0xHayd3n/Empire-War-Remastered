// Visual parts only. As in land.js, the mounted member names both the extra
// model and its socket. A projectile, a name like “trooper”, or an empty hand
// is not enough to infer a weapon. Never show a formation's ROOT marker boxes.
import { db } from '../gamedata.js';
import { loadModel } from '../model.js';

export function heldEquipment(type) {
  const parts = [], seen = new Set();
  for (const id of type?.list?.('HardPoints') || []) {
    const hp = db.hardpoint(id), model = hp?.str('Model_To_Attach').trim(), bone = hp?.str('Attachment_Bone').trim();
    if (!model || !bone || /^(?:root|none|null)$/i.test(bone) || /^(?:none|null)$/i.test(model)) continue;
    const key = model.toUpperCase() + '@' + bone.toUpperCase();
    if (!seen.has(key)) { parts.push({model,bone}); seen.add(key); }
  }
  return parts;
}

export async function equipSurfaceFigure(inst, parts, teamColor = null, wanted = () => true) {
  if (!parts?.length || !wanted()) return;
  await Promise.all(parts.map(async ({model,bone}) => {
    const socket = inst.bone(bone);
    if (!socket || socket.children.some(o => o.userData.surfaceEquipment === model)) return;
    const prop = await loadModel(model, {teamColor, fresh:true}).catch(() => null);
    if (!prop || !wanted()) return; // unavailable mounted art: leave the posed body alone
    for (const [name,mesh] of prop.meshByName) if (/MUZZLE.*FLASH/i.test(name)) mesh.visible = false;
    prop.syncFromBones();
    prop.root.userData.surfaceEquipment = model;
    socket.add(prop.root); // the authored local origin, orientation and scale
  }));
}
