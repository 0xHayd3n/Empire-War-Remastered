// Track and soot marks are laid on the ground, not welded to the height they sampled.
// A crater that opens under them lowers the drawn surface; the mark has to be re-seated
// on it, exactly like the soot and crater fields already are, or it hangs in the new bowl
// for the rest of the battle. A rim that rises through a mark buries it instead.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';

// Bare node has no document base: texture fetches stay pending and never reject.
globalThis.fetch = () => new Promise(() => {});

const { Decals } = await import('../public/js/game/landdecals.js');

function layer() {
  const ground = { z: 10, slope: 0 };
  const scene = new Scene();
  const world = {
    time: 0,
    units: [],
    wet: null,
    tables: {},
    terrain: {
      size: 8,
      width: 8,
      height: 8,
      water: null,
      heights: new Float32Array(64),
      layerIndex: new Uint8Array(64),
      layers: [{ texture: 'dirt' }]
    }
  };
  const decals = new Decals(world, scene);
  decals.heightAt = (x, y) => ground.z + ground.slope * x;
  return { decals, ground };
}

const at = (decals, i) => {
  const a = decals.mesh.instanceMatrix.array;
  return { x: a[i * 16 + 12], y: a[i * 16 + 13], z: a[i * 16 + 14], nx: a[i * 16 + 8], ny: a[i * 16 + 9], nz: a[i * 16 + 10] };
};
// Instanced attributes are Float32.
const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-3, `${what || 'value'} ${actual} != ${expected}`);
const mark = { uv: [0, 0, 1, 1], strength: 1, bump: 0, tex: 1 };
const fade = { born: 0, seconds: 30 };

test('a mark is laid just clear of the ground it samples', () => {
  const { decals } = layer();
  decals.put(0, 0, 8, 6, 0, mark, fade);
  const m = at(decals, 0);
  near(m.z, 10.35, 'flat mark height');
  assert.ok(Math.abs(m.nz - 1) < 1e-6, 'flat ground keeps the mark flat');
});

test('a crater under a mark re-seats it on the new surface', () => {
  const { decals, ground } = layer();
  decals.put(0, 0, 8, 6, 0, mark, fade);
  ground.z = 4; // a bowl opened where the mark was laid
  decals.settle(0, 0, 26);
  const m = at(decals, 0);
  assert.ok(m.z < 4.4 && m.z > 4.3, `mark stayed at ${m.z}, expected it seated at 4.35`);
});

test('a rim that rises through a mark lifts it back onto the surface', () => {
  const { decals, ground } = layer();
  decals.put(10, 0, 8, 6, 0, mark, fade);
  ground.z = 12; // the crater lip rose over the mark
  decals.settle(10, 0, 26);
  near(at(decals, 0).z, 12.35, 'lifted mark height');
});

test('re-seating follows the new slope, not just the height', () => {
  const { decals, ground } = layer();
  decals.put(0, 0, 8, 6, 0, mark, fade);
  ground.slope = 0.6;
  decals.settle(0, 0, 26);
  const m = at(decals, 0);
  assert.ok(m.z > 10.3, 'the mark sits on the sloped surface');
  assert.ok(m.nz < 0.9 && Math.abs(m.nx) > 0.4, `mark normal ${m.nx}/${m.nz} did not follow the slope`);
});

test('only the marks inside the changed patch are resampled', () => {
  const { decals, ground } = layer();
  decals.put(0, 0, 8, 6, 0, mark, fade);
  decals.put(200, 0, 8, 6, 0, mark, fade);
  const far = at(decals, 1);
  ground.z = 3;
  decals.settle(0, 0, 26);
  near(at(decals, 0).z, 3.35, 'the mark over the crater');
  near(at(decals, 1).z, far.z, 'a mark 200 units away');
});

test('a settled patch ignores empty slots and nonsense arguments', () => {
  const { decals, ground } = layer();
  decals.put(0, 0, 8, 6, 0, mark, fade);
  ground.z = 5;
  decals.settle(0, 0, 0);
  decals.settle(NaN, 0, 10);
  decals.settle(1e6, 1e6, 10);
  near(at(decals, 0).z, 10.35, 'no patch, no move');
  decals.settle(0, 0, 12);
  near(at(decals, 0).z, 5.35);
});
