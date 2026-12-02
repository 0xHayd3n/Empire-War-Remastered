import * as T from '../../vendor/three/build/three.module.js';

// The eye sits in front of the model (-y, the direction ground models face) and
// above it (+z); buildings trade front for footprint, because their read is the
// roof and the pads around it. Framing itself is by the posed box, so one pair of
// angles covers every company, unit and structure.
export const VIEW = {
  ship: new T.Vector3(1, -0.72, 0.78).normalize(), // broadside and dorsal silhouette, including long capital ships
  building: new T.Vector3(0.3, -1, 0.62).normalize(),
  unit: new T.Vector3(0.45, -1, 0.3).normalize()
};
import { fadeRows, featherCuts } from './surface-portrait-bust.js';
const MARGIN = 1.06; // a little air around the silhouette

// A person's still is a bust: crown to hips, not crown to chest. The pad, the
// tile and the class mark are already spent, so the figure has to carry the
// identity by itself; a chest crop spends most of the tile on one shoulder,
// hides the offered company and leaves the pad's contact shadow crossing the
// body. The whole silhouette is the wrong answer too - a trooper's feet are not
// what a player picks them by. A vehicle or a structure keeps `frameCamera`.
const BUST = {
  rise: 0.24, // a helmet, hood or lekku above the head joint is still the head
  waist: 0.58, // a standing figure's hips sit this far below its crown
  hem: 0.34, // never crop above the chest...
  crown: 0.7, // ...and never past a full torso, whatever the rig reports
  air: 1.07 // a little air so a tall helmet does not touch the top edge
};
const HEAD = ['B_Head', 'Head'],
  NECK = ['B_Neck', 'Neck'],
  CHEST = ['B_Chest', 'Chest'],
  HIPS = ['B_Pelvis', 'Pelvis', 'B_Hips', 'Hips', 'B_Spine', 'Spine'];

// A posed head or hip joint is more reliable than the top vertex of a carried
// rifle, a raised blade or the belt of a backpack. The same plausibility gate
// applies to every joint, so a stray bone never becomes the frame.
function joint(inst, box, names) {
  for (const name of names) {
    const at = inst.bone(name)?.getWorldPosition(new T.Vector3());
    if (at && at.z > box.min.z + 0.45 * (box.max.z - box.min.z) && at.z <= box.max.z + 0.04 * (box.max.z - box.min.z))
      return at;
  }
  return null;
}

export function frameInfantry(camera, inst, box, aspect) {
  inst.root.updateMatrixWorld(true);
  const size = box.getSize(new T.Vector3()),
    h = Math.max(0.001, size.z),
    centre = box.getCenter(new T.Vector3()),
    head = joint(inst, box, HEAD) || joint(inst, box, NECK) || joint(inst, box, CHEST),
    hips = joint(inst, box, HIPS);
  // The crown is what sits on the head: a helmet, a hood or a pair of montrals
  // still belongs to the head, while a rifle, a raised blade or a banner above it
  // does not. Only a rig that carries something *taller* than that is clamped.
  const above = head ? box.max.z - head.z : 0,
    crown = head && above > BUST.rise * h ? head.z + BUST.rise * h : box.max.z;
  // A rig without hips still gets a waist, from the same standing proportion;
  // a rig with implausible ones is clamped back onto the torso.
  const hem = T.MathUtils.clamp(hips ? hips.z : crown - BUST.waist * h, box.min.z + (1 - BUST.crown) * h, crown - BUST.hem * h);
  const span = T.MathUtils.clamp(crown - hem, BUST.hem * h, BUST.crown * h) * BUST.air;
  // Centre on the body's own axis: a rifle carried out front should not slide
  // the figure off the pad, so leave the depth extent to the near/far planes.
  const axis = hips || centre;
  centre.set(axis.x, axis.y, (crown + hem) / 2);
  const depth = Math.max(h, size.length());
  camera.up.set(0, 0, 1);
  camera.position.copy(centre).addScaledVector(new T.Vector3(0.16, -1, 0.06).normalize(), 2 * depth);
  camera.lookAt(centre);
  camera.left = (-span * aspect) / 2;
  camera.right = -camera.left;
  camera.top = span / 2;
  camera.bottom = -camera.top;
  camera.near = 0.01 * depth;
  camera.far = 5 * depth;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

const _size = new T.Vector3(),
  _corner = new T.Vector3();

// Exact fit: project the eight box corners into the camera's own axes and size the
// orthographic frame to them, so a squat bunker and a tall walker both fill the
// tile without per-category magic numbers.
export function frameCamera(camera, box, view, aspect, margin = MARGIN) {
  camera.up.set(0, 0, 1);
  const radius = Math.max(box.getSize(_size).length(), 1e-4);
  camera.position.copy(view).multiplyScalar(radius * 2);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    zMin = Infinity,
    zMax = -Infinity;
  for (let i = 0; i < 8; i++) {
    _corner
      .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
      .applyMatrix4(camera.matrixWorldInverse);
    minX = Math.min(minX, _corner.x);
    maxX = Math.max(maxX, _corner.x);
    minY = Math.min(minY, _corner.y);
    maxY = Math.max(maxY, _corner.y);
    zMin = Math.min(zMin, _corner.z);
    zMax = Math.max(zMax, _corner.z);
  }
  const halfH = ((maxY - minY) / 2) * margin,
    halfW = ((maxX - minX) / 2) * margin,
    h = Math.max(halfH, halfW / aspect),
    w = h * aspect,
    cx = (maxX + minX) / 2,
    cy = (maxY + minY) / 2;
  camera.left = cx - w;
  camera.right = cx + w;
  camera.top = cy + h;
  camera.bottom = cy - h;
  camera.near = Math.max(radius * 0.02, -zMax - radius);
  camera.far = -zMin + radius;
  camera.updateProjectionMatrix();
}

// The page and the portrait worker share this: a worker has no document, so its
// still is cut on an OffscreenCanvas and never touches the page's DOM.
const stillCanvas = (w, h) => {
  if (typeof document !== 'undefined') return Object.assign(document.createElement('canvas'), { width: w, height: h });
  return new OffscreenCanvas(w, h);
};

// The diagonal of a 3D box often includes a lot of empty air (long vehicles,
// antennas, spread-out structures). Fit the actual rendered alpha silhouette
// into the tile with a two-pixel gutter, without cutting off any extremities.
export function fittedStill(source, whole) {
  const cv = stillCanvas(source.width, source.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0);
  const { width: w, height: h } = cv,
    image = ctx.getImageData(0, 0, w, h), data = image.data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 0) {
        x0 = Math.min(x, x0);
        x1 = Math.max(x, x1);
        y0 = Math.min(y, y0);
        y1 = Math.max(y, y1);
      }
  if (x1 < x0) throw Error('Model produced no visible portrait');
  // Inspect the render boundary before fitting: once cropped art has been
  // inset into a gutter there is no reliable way to tell that it was cut.
  const clipped = featherCuts(data,w,h,whole);
  if (!whole) fadeRows(data,w,h);
  if (clipped || !whole) ctx.putImageData(image,0,0);
  if (!whole) return cv;
  const sw = x1 - x0 + 1,
    sh = y1 - y0 + 1,
    k = Math.min((w - 4) / sw, (h - 4) / sh),
    dw = sw * k,
    dh = sh * k;
  const output = clipped ? stillCanvas(w,h) : cv, target = clipped ? output.getContext('2d') : ctx;
  target.clearRect(0, 0, w, h);
  target.drawImage(clipped ? cv : source, x0, y0, sw, sh, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return output;
}
