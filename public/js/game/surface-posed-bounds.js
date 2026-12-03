// Relative vendor URL: the portrait worker imports this module too, and a module
// worker resolves the same instance the page's import map names as 'three'.
import { Box3, Vector3 } from '../../vendor/three/build/three.module.js';

const p = new Vector3(),
  blended = new Vector3(),
  rigid = new Box3();
// Measure before the preview applies its placement transform. Shader-skinned
// vertices move with the palette, not with the mesh's static bounding box.
export function posedBox(inst, sampleLimit = 1200) {
  const box = new Box3(),
    skins = new Map(inst.skins.map(s => [s.mesh, s.mats]));
  inst.root.updateMatrixWorld(true);
  inst.root.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.material.visible || mesh.material.userData.additive) return;
    const g = mesh.geometry,
      positions = g.attributes.position,
      mats = skins.get(mesh),
      indices = g.attributes.skinIndex?.array,
      weights = g.attributes.skinWeight?.array;
    if (!positions) return;
    if (!mats || !indices || !weights) {
      if (g.boundingBox) box.union(rigid.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld));
      return;
    }
    const stride = Math.max(1, Math.ceil(positions.count / sampleLimit));
    for (let i = 0; i < positions.count; i += stride) {
      p.fromBufferAttribute(positions, i);
      blended.set(0, 0, 0);
      for (let j = i * 4; j < i * 4 + 4; j++) {
        const w = weights[j];
        if (!w) continue;
        const k = 16 * indices[j];
        blended.x += w * (mats[k] * p.x + mats[k + 4] * p.y + mats[k + 8] * p.z + mats[k + 12]);
        blended.y += w * (mats[k + 1] * p.x + mats[k + 5] * p.y + mats[k + 9] * p.z + mats[k + 13]);
        blended.z += w * (mats[k + 2] * p.x + mats[k + 6] * p.y + mats[k + 10] * p.z + mats[k + 14]);
      }
      box.expandByPoint(blended.applyMatrix4(mesh.matrixWorld));
    }
  });
  return box;
}
