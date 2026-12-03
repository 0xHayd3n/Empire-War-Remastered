import * as T from 'three';
import { orbitalBody, east, north, facing } from './surface-orbit.js';
import { frontCap } from './surface-cap.js';
import { projectionTexture } from './surface-tablet.js';

function texture(canvas) {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
export class SurfaceGlobe {
  constructor(relief) {
    const g = relief.geometry;
    g.computeBoundingBox();
    const b = g.boundingBox;
    this.center = b.getCenter(new T.Vector3());
    const size = b.getSize(new T.Vector3());
    this.radius = Math.max(size.x, size.y) * 0.86;
    this.root = new T.Group();
    this.body = new T.Group();
    this.root.add(this.body);
    this.body.position.copy(this.center);
    this.body.position.z = b.min.z - this.radius - Math.max(5, this.radius * 0.014);
    const geo = g.clone();
    geo.computeVertexNormals(); // Flat TED normals for the optical material; orbit uses the unlit print.
    this.material = new T.MeshBasicMaterial({ transparent: true, depthWrite: false });
    this.plate = new T.Mesh(geo, this.material);
    this.plate.name = 'authored-map-exposure';
    this.plate.raycast = () => {};
    // Orbit shows the native globe, with a separate instrument in the HUD.
    // Only the transition and placement use this full rectangular TED print.
    this.plate.renderOrder = 1;
    this.root.add(this.plate);
    const pos = geo.attributes.position;
    this.flat = g.attributes.position;
    this.cap = new Float32Array(pos.count * 3);
    this.baseZ = this.body.position.z;
    this.halfExtent = Math.min(size.x, size.y) * 0.5;
    this.portalAnchor = new T.Vector3();
    this.portalEdge = new T.Vector3();
    this.minZ = b.min.z;
    this.align(null);
    this.print(relief.material.map.image);
    this.pose(0);
  }
  print(image) {
    this.original?.dispose(); this.projection?.dispose(); this.projection = null;
    this.original = texture(image);
    this.material.map = this.housing ? (this.projection = projectionTexture(image,this.housing)) : this.original;
    this.material.needsUpdate = true;
  }
  prepareProjection(housing) { return this.projection ??= projectionTexture(this.original.image,housing); }
  projectOn(housing) {
    if (housing === this.housing) return;
    this.housing = housing;
    this.material.map = housing ? this.prepareProjection(housing) : this.original;
    this.material.depthWrite = !!housing;
    this.material.transparent = !housing;
    this.body.visible = !housing;
  }
  mount(inst) {
    if (!inst || this.source === inst) return;
    this.source = inst;
    this.body.clear();
    const { root, shell } = orbitalBody(inst);
    const cap = frontCap(shell);
    root.position.multiplyScalar(this.radius);
    root.scale.multiplyScalar(this.radius);
    root.updateMatrix();
    this.body.add(root);
    this.align(cap);
    const t = this.t ?? 0;
    this.t = null;
    this.pose(t);
  }
  align(cap) {
    const p = new T.Vector3(),
      r = this.radius,
      span = cap?.span ?? 0.74;
    const portal = (u, v, height, out) => {
      u *= 0.285;
      v = 0.57 + 0.285 * v;
      const x = u * span,
        y = v * span,
        depth = cap ? cap.depth(u, v) : Math.sqrt(Math.max(0, 1 - x * x - y * y));
      // Uncovered samples on an irregular silhouette stay inside the body.
      const z = depth == null ? 0 : depth + 0.003 + Math.min(0.009, Math.max(0, (height - this.minZ) / r) * 0.06);
      out
        .copy(east)
        .multiplyScalar(x * r)
        .addScaledVector(north, y * r)
        .addScaledVector(facing, z * r);
      out.x += this.center.x;
      out.y += this.center.y;
      out.z += this.baseZ;
    };
    portal(0, 0, this.minZ, this.portalAnchor);
    portal(1, 0, this.minZ, this.portalEdge);
    for (let i = 0; i < this.flat.count; i++) {
      portal(
        (this.flat.getX(i) - this.center.x) / this.halfExtent,
        (this.flat.getY(i) - this.center.y) / this.halfExtent,
        this.flat.getZ(i),
        p
      );
      p.toArray(this.cap, 3 * i);
    }
  }
  pose(blend) {
    const t = Math.min(1, blend);
    if (this.t === t) return;
    this.t = t;
    const flatten = t * t * (3 - 2 * t);
    this.material.opacity = T.MathUtils.smoothstep(t, 0.06, 0.65);
    this.plate.visible = t > 0.06;
    this.body.scale.setScalar(1 + 3 * flatten);
    this.body.position.z = this.baseZ - 3 * this.radius * flatten;
    const k = 1 - flatten,
      pos = this.plate.geometry.attributes.position;
    for (let i = 0; i < pos.array.length; i++) pos.array[i] = this.flat.array[i] + (this.cap[i] - this.flat.array[i]) * k;
    pos.needsUpdate = true;
    this.plate.frustumCulled = false;
  }
  dispose() {
    this.body.clear();
    this.original.dispose(); this.projection?.dispose();
    this.material.dispose();
    this.plate.geometry.dispose();
  }
}
