// One local exposure of the mounted TED. Only terrain, water and inert props enter this
// scene: no tactical game, frame loop, enemy roster, map extension or on-disk asset cache.
import * as T from 'three';
import { prepareSceneTextures } from '../dds.js';
import { lighting } from '../model.js';

export async function photograph(field, map, props) {
  const t = { ...map.terrain, paint: null, fog: null },
    nx = t.width ?? t.size,
    ny = t.height ?? t.size;
  if (nx * ny > 165000 || !t.layers.some(l => l.texture)) return null; // Keep the actual relief bake for oversized/unpainted maps.
  const { buildTerrain, buildWater, CELL } = await import('./terrain.js');
  if (field.dead) return null;
  const scene = new T.Scene();
  let gl, terrain, water;
  try {
    gl = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!gl.extensions.has('WEBGL_compressed_texture_s3tc')) return null;
    gl.outputColorSpace = T.LinearSRGBColorSpace;
    gl.setClearColor(0, 0);
    const edge = innerWidth >= 800 ? 1600 : 1024,
      width = (nx - 1) * CELL,
      height = (ny - 1) * CELL,
      m = Math.max(width, height);
    gl.setSize(Math.max(1, Math.round((edge * width) / m)), Math.max(1, Math.round((edge * height) / m)), false);
    // No remaster jobs, animation ticks or cloud clock in a photograph. Paint and fog belong to our shallow terrain copy.
    terrain = await buildTerrain(t, map, { isMirror: true, surveyExposure: true });
    if (field.dead) return null;
    water = await buildWater(t);
    scene.add(terrain, props);
    // (the same hand-over the battle makes: a mod's own terrain effect draws in place of Universal's ground)
    if (terrain.userData.effectGround) {
      scene.add(terrain.userData.effectGround);
      terrain.visible = false;
    }
    if (water) scene.add(water);
    await prepareSceneTextures(scene);
    if (field.dead) return null;
    const camera = new T.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, m * 8);
    camera.position.set(width / 2, height / 2, field.relief.mesh.geometry.boundingSphere.center.z + m * 4);
    camera.up.set(0, 1, 0);
    camera.lookAt(width / 2, height / 2, camera.position.z - 1);
    camera.updateMatrixWorld();
    // Let the driver link the actual scenery programs without blocking a live galaxy frame.
    // Never yield with the shared campaign lighting changed.
    await gl.compileAsync(scene, camera);
    if (field.dead) return null;
    const { sunDir, sunColor, ambient } = lighting,
      prev = [sunDir, sunColor, ambient].map(u => u.value.clone());
    try {
      sunDir.value.copy(field.sun);
      sunColor.value.setRGB(...field.landLight.direct);
      ambient.value.setRGB(...field.landLight.sky);
      // A single time-zero water sheet. No animated reflections or second camera loop.
      gl.render(scene, camera);
    } finally {
      [sunDir, sunColor, ambient].forEach((u, i) => u.value.copy(prev[i]));
    }
    if (gl.getContext().isContextLost()) return null;
    const print = document.createElement('canvas');
    print.width = gl.domElement.width;
    print.height = gl.domElement.height;
    const ctx = print.getContext('2d');
    ctx.translate(0, print.height);
    ctx.scale(1, -1);
    ctx.drawImage(gl.domElement, 0, 0);
    return print;
  } finally {
    props.removeFromParent();
    const u = terrain?.material.uniforms;
    u?.map.value.dispose();
    u?.bump.value.dispose();
    terrain?.geometry.dispose();
    terrain?.material.dispose();
    t.fog?.dispose();
    if (water) {
      const geometries = new Set();
      water.traverse(n => {
        if (n.isMesh) {
          geometries.add(n.geometry);
          n.material.dispose();
        }
      });
      for (const g of geometries) g.dispose();
    }
    gl?.dispose();
    gl?.forceContextLoss();
  }
}
