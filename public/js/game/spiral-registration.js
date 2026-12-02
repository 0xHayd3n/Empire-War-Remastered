// Optical fits in native, post-placement XY axes (map units before XML scale).
// Measured face-on at the mounted profile's actual galaxy plane. Only aggregate
// geometry and colour coefficients: no sampled image or mod asset dependencies.
const stock = {
  radius: 311,
  z: -11.5,
  arms: 2,
  pitch: -2.66,
  phase: 0.58,
  aspect: 1,
  yaw: 0,
  bar: 1.1,
  arm: [0.39, 0.88, 2.65],
  core: [7.4, 10.2, 15]
};
const eawx = {
  radius: 469,
  z: 5.5,
  arms: 4,
  pitch: 2.12,
  phase: 0.4,
  aspect: 1,
  yaw: 0,
  bar: 1,
  arm: [0.19, 2.45, 4.35],
  core: [25, 12, 9]
};
const awakening = {
  radius: 418.5,
  z: -12,
  arms: 2,
  pitch: 5.18,
  phase: 1.25,
  aspect: 0.887,
  yaw: 0.884,
  bar: 2,
  arm: [3.1, 3.25, 4.35],
  core: [8.5, 7.1, 5.8]
};
const remake = { ...eawx, radius: 418.5, z: 11.5, pitch: 2.18, phase: 0.51, arm: [0.66, 0.6, 1.3], core: [21, 10, 9] };
export const naturalDisk = { arms: 2, pitch: 2.46, phase: 0.55, aspect: 1, yaw: 0, bar: 1.2, arm: [0.67, 0.8, 1], core: [5.3, 4, 2.72] };
const optics = {
  stock,
  1125571106: eawx,
  1976399102: eawx,
  3417277973: eawx,
  1397421866: awakening,
  3387971722: awakening,
  1770851727: remake
};
export const isGalaxyLayer = file => /(?:^|[\\/])w_galaxy00\.alo$/i.test(file || '');
export function registeredSpiral(profile, row) {
  const fit = optics[profile];
  if (!fit || !row || !isGalaxyLayer(row[5]) || !(row[6] > 0)) return null;
  return { ...fit, x: row[2], y: row[3], z: row[4] + fit.z * row[6], radius: fit.radius * row[6] };
}
