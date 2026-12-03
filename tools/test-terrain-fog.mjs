import assert from 'node:assert/strict';
import test from 'node:test';
import { paintFog } from '../public/js/game/terrain.js';

for (const [elapsed, brightness] of [[6, 150], [3, 203]]) {
  test(`a temporary reveal preserves explored terrain at brightness ${brightness}`, () => {
    const terrain = { size: 16 };
    paintFog(terrain, [[0, 0, 1]]);
    paintFog(terrain, [], true, elapsed, 6);
    const pixels = terrain.fog.image.data;
    assert.equal(pixels[0], brightness);
    const previous = pixels.slice();
    const seen = terrain.fogSeen.slice();
    const light = terrain.fogLight.slice();

    paintFog(terrain, null, false);
    assert(pixels.every(value => value === 255), 'the entire map is visible during the reveal');
    paintFog(terrain, [], true, 0, 6);
    assert.equal(pixels[0], brightness, 'explored ground immediately returns to its old brightness');
    assert.equal(pixels.at(-1), 0, 'unexplored ground returns to darkness');
    assert.deepEqual(pixels, previous);
    assert.deepEqual(terrain.fogSeen, seen);
    assert.deepEqual(terrain.fogLight, light);
  });
}

test('an explicitly remembered reveal still marks the whole terrain explored', () => {
  const terrain = { size: 16 };
  paintFog(terrain, null);
  paintFog(terrain, [], true, 6, 6);
  assert(terrain.fogSeen.every(value => value === 1));
  assert(terrain.fog.image.data.every(value => value === 150));
});
