// Orbital composition in map units. Stock Abregado keeps its reviewed framing;
// every other body keeps the mounted model's center, scale and starting pose.
//
// Every constant here is a property of the map, never of the camera, the frame
// counter or any ship's transform: the planet cannot be steered by looking at
// it, and two frames of the same battle time pose the body identically.
//
// The caller owns the mesh. apply() writes the pose and the cloud clock into the
// live material and remembers what it replaced; restore() puts that state back
// exactly, so nothing outside the orbital draw observes a moved planet.
import * as T from 'three';

// Fixed map-space keys, calibrated against the stock Abregado Rae light rig.
export const SUNLIT_KEY = new T.Vector3(-0.941161, -0.276179, 0.194786).normalize();
export const TERMINATOR_KEY = new T.Vector3(-0.893098, -0.436472, -0.108942).normalize();

const CENTER = new T.Vector3(658.3531, 4051.6181, -6352.3916);
const RADIUS = 4256.4233;
const AXIS = new T.Vector3(0.233, -0.119, 0.965).normalize();
const MERIDIAN = new T.Quaternion(-0.12355679, 0.47020492, -0.44085537, 0.7545115).normalize();
// Battle time the calibrated meridian faces; the spin is a function of w.time only.
const EPOCH = 16.13333333333332;
const RATE = T.MathUtils.degToRad(0.3); // 0.3 degrees per running battle second.

// Find a grazing sun direction with the authored light's azimuth. The plane
// is defined from the disk to the fixed battlefield origin, never the camera.
export function terminatorSun(center, authoredSun, target = new T.Vector3()) {
  const towardBattle = center.clone().normalize().negate();
  target.copy(authoredSun).addScaledVector(towardBattle, -authoredSun.dot(towardBattle));
  if (target.lengthSq() < 1e-6) {
    target.set(0, 0, 1).cross(towardBattle);
    if (target.lengthSq() < 1e-6) target.set(0, 1, 0).cross(towardBattle);
  }
  return target.normalize().addScaledVector(towardBattle, -0.12).normalize();
}

// planet.fx assets may be spherical caps, so a bounding sphere often encloses
// only the cap or is centered inside the play area. Fit the actual globe in
// local coordinates. Reject flat cards and irregular meshes instead of
// inventing a planet. All work is done once at load time.
export function fitPlanetGeometry(geometry) {
  const position = geometry.attributes?.position;
  if (!position || position.count < 16) return null;
  const bounds = geometry.boundingSphere;
  if (!bounds || !(bounds.radius > 0)) return null;
  const points = [], mean = new T.Vector3();
  const count = Math.min(512, position.count);
  for (let i = 0; i < count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, Math.floor(i * position.count / count));
    p.sub(bounds.center).divideScalar(bounds.radius);
    points.push(p);
    mean.add(p);
  }
  mean.multiplyScalar(1 / count);
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  const rhs = new T.Vector3();
  for (const p of points) {
    p.sub(mean);
    const { x, y, z } = p;
    xx += x*x; xy += x*y; xz += x*z; yy += y*y; yz += y*z; zz += z*z;
    rhs.addScaledVector(p, p.lengthSq() * 0.5);
  }
  const skew = new T.Matrix3().set(xx,xy,xz, xy,yy,yz, xz,yz,zz);
  if (!(skew.determinant() > 1e-7 * (xx+yy+zz)**3)) return null;
  const offset = rhs.applyMatrix3(skew.invert());
  const distances = points.map(p => p.distanceTo(offset));
  const r = distances.reduce((sum, d) => sum+d, 0) / count;
  if (!(r > 0 && r < 50) || distances.some(d => Math.abs(d/r-1) > 0.025)) return null;
  const center = offset.add(mean).multiplyScalar(bounds.radius).add(bounds.center);
  const radius = r * bounds.radius;
  return { sphere: new T.Sphere(center, radius), cap: bounds.radius < radius * 0.95 || bounds.center.distanceTo(center) > radius * 0.08 };
}

export function createPlanetAnchor(mesh, { calibrated = false, fitted } = {}) {
  const sphere = fitted?.sphere || mesh.geometry.boundingSphere;
  if (!sphere || !(sphere.radius > 0) || !mesh.parent) throw new Error('Orbital planet has no usable bounding sphere');
  mesh.updateWorldMatrix(true, false);
  const scale = new T.Vector3(), meridian = new T.Quaternion();
  mesh.matrixWorld.decompose(new T.Vector3(), meridian, scale);
  const center = calibrated ? CENTER.clone() : sphere.center.clone().applyMatrix4(mesh.matrixWorld);
  const radius = calibrated ? RADIUS : sphere.radius * Math.max(scale.x, scale.y, scale.z);
  const axis = AXIS;
  const cap = !calibrated && fitted?.cap;
  const longitude = { value: 0 };
  if (calibrated) {
    scale.setScalar(radius / sphere.radius);
    meridian.copy(MERIDIAN);
  } else if (!(center.length() > radius && radius > 0) || Math.min(scale.x, scale.y, scale.z) < 0.97 * Math.max(scale.x, scale.y, scale.z)) {
    throw new Error('Mounted planet is not an exterior, spherical disk');
  }
  const spin = new T.Quaternion(),
    worldPose = new T.Matrix4(),
    inverseParent = new T.Matrix4(),
    oldMatrix = new T.Matrix4();
  const shift = new T.Vector3(),
    realCenter = new T.Vector3(),
    realRotation = new T.Quaternion();
  const uniforms = mesh.material.uniforms;
  const cloudTime = { value: 0 };
  let original = null;

  function apply(time) {
    if (original) throw new Error('Orbital draw re-entered');
    if (mesh.matrixAutoUpdate) mesh.updateMatrix();
    oldMatrix.copy(mesh.matrix);
    original = { auto: mesh.matrixAutoUpdate, time: uniforms.time, longitude: uniforms.orbitalLongitude };
    const delta = time - (calibrated ? EPOCH : 0);
    spin.setFromAxisAngle(axis, (delta * RATE) % (2 * Math.PI)).multiply(meridian);
    // A cap has no back to reveal. Move its material longitude instead of
    // rotating the cut edges into the battlefield.
    if (cap) {
      longitude.value = (delta * RATE / (2 * Math.PI)) % 1;
      uniforms.orbitalLongitude = longitude;
    } else {
      shift.copy(sphere.center).multiply(scale).applyQuaternion(spin).multiplyScalar(-1).add(center);
      worldPose.compose(shift, spin, scale);
      mesh.parent.updateWorldMatrix(true, false);
      inverseParent.copy(mesh.parent.matrixWorld).invert();
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(inverseParent, worldPose);
      mesh.updateWorldMatrix(false, false);
    }
    // Clouds stay locked to the body apart from an independent, very slow drift.
    cloudTime.value = Math.max(0, time) * 0.035;
    if (uniforms.time) uniforms.time = cloudTime;
  }

  // Readback for a caller that wants to log what was drawn; no renderer access.
  function sample(time, sun, sky) {
    realCenter.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
    if (cap) realRotation.copy(spin);
    else mesh.getWorldQuaternion(realRotation);
    return {
      time,
      center: realCenter.toArray(),
      radius: sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis(),
      spin: realRotation.toArray(),
      spinMode: cap ? 'longitude' : 'geometry',
      axis: axis.toArray(),
      sun: sun.toArray(),
      sky
    };
  }

  function restore() {
    if (!original) return;
    if (original.time) uniforms.time = original.time;
    if (original.longitude) uniforms.orbitalLongitude = original.longitude;
    mesh.matrixAutoUpdate = original.auto;
    mesh.matrix.copy(oldMatrix);
    mesh.updateWorldMatrix(true, false);
    original = null;
  }

  return { mesh, center, radius, apply, sample, restore };
}
