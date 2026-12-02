// Focused cache contract for HullShadow: geometry identity, matrix, sun, unit and renderer
// already invalidate the cached depth map, but a same-geometry `drawRange` mutation must too.
// A shrink would keep a ghost of removed triangles and an emptied range must clear the map.
import assert from 'node:assert/strict';
import * as T from 'three';
import { HullShadow } from '../public/js/game/hullshadow.js';

const drawn = [];
const stub = {
  isWebGLRenderer: true,
  lost: false,
  setRenderTarget() {},
  getRenderTarget: () => null,
  clear: () => drawn.push('clear'),
  render: (scene, camera) => {
    for (const mesh of scene.children) {
      if (!mesh.visible) continue;
      const r = mesh.geometry.drawRange,
        total = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count,
        count = Math.max(0, Math.min(total, r.start + r.count) - r.start);
      drawn.push(['draw', count, mesh.geometry.uuid]);
    }
  },
  properties: { get: () => ({ currentProgram: { isReady: () => true } }) },
  pendingPipelines: () => []
};
const lighting = { sunDir: { value: new T.Vector3(0.42, -0.72, 0.55).normalize() } };

// A real Three box: 12 triangles / 36 indices, so 6 indices is exactly two triangles.
const geometry = new T.BoxGeometry(8, 3, 20);
assert.equal(geometry.index.count, 36);
const material = new T.ShaderMaterial({ uniforms: { shadowMap: { value: null } } });
const mesh = new T.Mesh(geometry, material);
const holder = new T.Group();
holder.add(mesh);
const unit = { obj: holder };
const shadow = new HullShadow();

const pass = () => {
  drawn.length = 0;
  const before = shadow.draws;
  const used = shadow.draw(stub, unit, undefined, lighting, undefined);
  return {
    used,
    rerendered: shadow.draws > before,
    rendered: drawn.filter(d => Array.isArray(d)),
    clears: drawn.filter(d => d === 'clear').length
  };
};

const first = pass();
assert.equal(first.used, true, 'A fitted hull must supply a shadow map');
assert.equal(first.rerendered, true, 'The first pass renders');
assert.deepEqual(
  first.rendered.map(d => d[1]),
  [36],
  'The first pass draws the whole box'
);

const same = pass();
assert.equal(same.rerendered, false, 'Unchanged unit, matrix, sun and geometry must not re-render');
assert.equal(same.clears, 0);

geometry.setDrawRange(0, 6);
const shrunk = pass();
assert.equal(shrunk.rerendered, true, 'A shrunk drawRange must invalidate the cached depth map');
assert.deepEqual(
  shrunk.rendered.map(d => d[1]),
  [6],
  'The depth pass must draw only the retained range'
);

const stillShrunk = pass();
assert.equal(stillShrunk.rerendered, false, 'A held drawRange must not re-render every frame');

geometry.setDrawRange(0, 0);
const emptied = pass();
assert.equal(emptied.rerendered, true, 'An emptied drawRange must invalidate the cached depth map');
assert.equal(emptied.clears, 1, 'An emptied drawRange must clear the cached depth map so no phantom shadow survives');
assert.deepEqual(
  emptied.rendered.map(d => d[1]),
  [0]
);

const restored = (geometry.setDrawRange(0, Infinity), pass());
assert.equal(restored.rerendered, true, 'Restoring the full drawRange must invalidate the cached depth map');
assert.deepEqual(
  restored.rendered.map(d => d[1]),
  [36]
);

// Neighbouring invalidation paths keep working: the same geometry under a moved mesh.
mesh.position.x += 4;
assert.equal(pass().rerendered, true, 'A moved hull mesh still invalidates');
mesh.position.x -= 4;
assert.equal(pass().rerendered, true, 'Restoring the hull mesh pose still invalidates');

// A replacement geometry is a different identity and still invalidates.
const other = new T.BoxGeometry(8, 3, 20);
mesh.geometry = other;
assert.equal(pass().rerendered, true, 'Swapping geometry still invalidates');

shadow.park();
shadow.dispose();
console.log(`Hull shadow drawRange cache: ${shadow.draws} depth passes, ${shadow.meshes.size} cached proxies released`);
