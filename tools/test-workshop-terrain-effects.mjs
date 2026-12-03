// The mod-effect ground and liquid builders, without a mounted mod or a graphics device: what they hand the effect,
// which cells each layer pass covers, how the blend textures and the sliding axes are rebuilt. The draw itself is
// exercised against a mounted effect by tools/check-workshop-terrain-effects.cjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
const three = new URL('../public/vendor/three/build/three.module.js', import.meta.url).href;
register(
  'data:text/javascript,' +
    encodeURIComponent(`export function resolve(n,c,next){return n==='three'?{url:${JSON.stringify(three)},shortCircuit:true}:next(n,c)}`),
  import.meta.url
);
const T = await import(three),
  { effectGround, effectWater } = await import('../public/js/game/terrain.js');

// A stub for the marerial layer: it records what the terrain asks each effect for.
function materials() {
  const asked = [];
  return {
    asked,
    alphaBlendedEffect: effect => ({ ...effect, blended: true }),
    gameEffectMaterial(compiled, params) {
      asked.push({ compiled, params });
      return { params };
    }
  };
}

const CELL = 20;

// A 4×4 map: three ground layers, one of them a hole, and cells carrying each of them.
function patch() {
  const n = 4,
    layerIndex = new Uint8Array(n * n);
  layerIndex[1 * n + 1] = 1; // (1,1) an overlay layer
  layerIndex[3 * n + 0] = 2; // (0,3) rock
  layerIndex[3 * n + 1] = 2; // (1,3) rock
  layerIndex[0 * n + 3] = 3; // (3,0) a hole
  return {
    size: n,
    width: n,
    height: n,
    heights: new Float32Array(n * n),
    layerIndex,
    layers: [
      { texture: 'ground.tga', bump: 'ground_bump.tga', tile: 215, diffuse: [1, 0.5, 0.25], shininess: 12 },
      { texture: 'grass.tga', tile: 100, turn: 0.5 },
      { texture: 'rock.tga', bump: 'rock_bump.tga' },
      { texture: 'hole.tga', hole: true }
    ]
  };
}

const used = [0, 1, 2];

function ground(patch, materials, fog = true) {
  return effectGround(patch, materials, { effect: 'renderbump' }, fog ? { effect: 'fow' } : null, used);
}

function indices(mesh) {
  const index = mesh.geometry.getIndex();
  return index ? [...index.array] : [];
}

test('the ground draws a pass per layer, in layer order, with the layer values the game sets', () => {
  const layers = patch(),
    m = materials(),
    group = ground(layers, m);
  assert.equal(group.children.length, used.length + 1, 'one pass per layer and the fog of war pass');
  assert.deepEqual(
    group.children.slice(0, used.length).map(mesh => mesh.renderOrder),
    [-100, -99, -98],
    'drawn in layer order, ahead of the opaque ground'
  );
  assert.deepEqual(
    m.asked.slice(0, used.length).map(({ params }) => [params.diffuseTexture, params.normalTexture, params.shininess]),
    [
      ['ground.tga', 'ground_bump.tga', 12],
      ['grass.tga', '', 32],
      ['rock.tga', 'rock_bump.tga', 32]
    ]
  );
  assert.deepEqual(m.asked[0].params.materialDiffuse, [1, 0.5, 0.25, 1], 'the layer colour, opaque');
  assert.deepEqual(m.asked[0].compiled, { effect: 'renderbump', blended: true }, 'drawn alpha blended by the game');
  assert.deepEqual(m.asked.at(-1).compiled, { effect: 'fow' }, 'the fog pass follows with the effect as it is');
  assert.deepEqual(m.asked[0].params.blendTexScale, [1 / (CELL * 4), 1 / (CELL * 4)]);
});

test('a layer pass covers the cells it touches and is opaque at its own vertices and lowest cells', () => {
  const layers = patch(),
    group = ground(layers, materials()),
    [base, grass, rock] = group.children,
    blend = mesh => mesh.material.params.blendTexture.image.data,
    opaqueAt = (mesh, vertex) => blend(mesh)[vertex * 4 + 3],
    n = layers.size;
  // The overlay layer draws the four cells whose corner it owns.
  assert.deepEqual(indices(grass), [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 4, 5, 9, 4, 9, 8, 5, 6, 10, 5, 10, 9]);
  assert.equal(opaqueAt(grass, 1 * n + 1), 255, 'opaque where the layer is');
  assert.equal(opaqueAt(grass, 1 * n + 2), 0, 'transparent where it is not');
  // The base layer draws every drawn cell, including the one holding a hole corner.
  assert.equal(indices(base).length, 9 * 6, 'every authored cell, once');
  assert.deepEqual(indices(rock), [8, 9, 13, 8, 13, 12, 9, 10, 14, 9, 14, 13], 'only the two rock cells');
  // The lowest layer at a cell is opaque there, so the first pass covers it.
  assert.equal(opaqueAt(base, 1 * n + 2), 255);
  assert.equal(opaqueAt(base, 2 * n + 2), 255);
  assert.equal(opaqueAt(rock, 3 * n + 0), 255);
  assert.equal(opaqueAt(rock, 3 * n + 1), 255);
  // A hole corner belongs to no pass: the cell keeps only its drawn corners.
  assert.equal(opaqueAt(base, 3), 0, 'the hole vertex is not painted by any layer');
  assert.equal(opaqueAt(rock, 3), 0);
});

test('the fog pass covers every drawn cell and skips the map holes', () => {
  const group = ground(patch(), materials()),
    fog = group.children.at(-1);
  assert.equal(indices(fog).length, 9 * 6);
  assert.equal(fog.renderOrder, -50);
});

test('paving rebuilds the blend textures and cells from the layer of every vertex', () => {
  const layers = patch(),
    group = ground(layers, materials()),
    [base, grass] = group.children;
  assert.equal(indices(grass).length, 24);
  // A cell paved to the overlay layer's own layer index.
  for (const i of [10, 11, 14, 15]) layers.layerIndex[i] = 1;
  group.userData.repave();
  assert.equal(indices(grass).length, 42, 'the paved cell and the cells its corners touch join the overlay pass');
  assert.equal(grass.material.params.blendTexture.image.data[10 * 4 + 3], 255);
  assert.equal(base.material.params.blendTexture.image.data[10 * 4 + 3], 255, 'still opaque as the lowest layer');
});

test('a rectangular map draws only its authored cells and keeps its normals', () => {
  const layers = patch(),
    group = ground(layers, materials()),
    base = group.children[0],
    { position, normal } = base.geometry.attributes;
  layers.width = 3;
  assert.equal(base.geometry.attributes.position.count, 16);
  assert.equal(position.getX(4), 0, 'the row below the first starts a new line');
  assert.equal(position.getY(4), CELL);
  assert(normal.getZ(0) > 0.98, 'flat ground still faces up');
});

test('water, lava and ice hand the effect the map each mode uses', () => {
  const geometry = () =>
      new T.BufferGeometry().setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0]), 3)
      ),
    sheet = (mode, textures, extra = {}) => {
      const geo = geometry();
      geo.setAttribute('depth', new T.BufferAttribute(new Float32Array([0.5, 1, 2]), 1));
      const m = materials(),
        mesh = effectWater(
          {
            mode,
            tint: [0.25, 0.5, 0.75],
            reflect: 0.5,
            bend: 0.5,
            bendUnder: 0.25,
            tintAlpha: 0.9,
            glint: [1, 1, 1],
            fade: 10,
            least: 0.2,
            textures,
            ...extra
          },
          { changingValues: Symbol('changing'), ...m },
          geo,
          { effect: mode },
          i => ({ tile: i ? 20 : 10, turn: 0, speed: 2, heading: 0 }),
          { value: 0 },
          { reflection: 'reflection', refraction: 'refraction' }
        );
      return { mesh, params: m.asked[0].params, geo };
    };
  const water = sheet(1, ['bump.tga', 'base', '']),
    lava = sheet(2, ['base.tga', 'crust.tga', 'crustbump.tga']),
    ice = sheet(3, ['ice.tga', 'bump.tga']);
  assert.deepEqual(
    [water.params.Bump0Texture, water.params.BaseTexture],
    ['bump.tga', 'base.tga'],
    'a texture name without an extension is a .tga'
  );
  assert.deepEqual(water.params.WaterColor, [0.25, 0.5, 0.75, 0.9], 'the colour alpha comes from the map');
  assert.deepEqual(water.params.RefractionDistortionScale, [0.005, 0.005], 'the refraction bend comes from the map');
  assert.deepEqual(water.params.WaterRefractC, [0.125, 0.25, 0.375, 1]);
  assert.equal(water.params.reflection, 'reflection');
  assert.equal(water.params.refraction, 'refraction');
  assert.deepEqual(
    [lava.params.BaseTexture, lava.params.CrustTexture, lava.params.CrustBumpTexture],
    ['base.tga', 'crust.tga', 'crustbump.tga']
  );
  assert.deepEqual([ice.params.IceTexture, ice.params.BumpTexture], ['ice.tga', 'bump.tga']);
  assert.equal(ice.params.IceDiffuse.at(-1), 1);
});

test('the water shader fades toward the shore and slides its textures with its ripples', () => {
  const geo = new T.BufferGeometry().setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0]), 3)
    ),
    time = { value: 0 },
    m = materials();
  geo.setAttribute('depth', new T.BufferAttribute(new Float32Array([0, 1, 2]), 1));
  const mesh = effectWater(
    {
      mode: 1,
      tint: [1, 1, 1],
      reflect: 0.5,
      bend: 0.5,
      bendUnder: 0.5,
      tintAlpha: 0.5,
      textures: ['', '', ''],
      fade: 10,
      least: 0.25
    },
    { changingValues: Symbol('changing'), ...m },
    geo,
    { effect: 1 },
    i => ({ tile: i ? 4 : 8, turn: 0, speed: 2, heading: 0 }),
    time,
    {}
  );
  const alpha = [...geo.attributes.color.array].filter((_, i) => i % 4 === 3);
  assert(alpha[0] === 0.25 && Math.abs(alpha[1] - 0.325) < 1e-6 && Math.abs(alpha[2] - 0.4) < 1e-6, `faded ${alpha}`);
  assert.equal(m.asked[0].params.BaseTexU[3], 0, 'the axes start where the clock is');
  time.value = 5;
  mesh.userData.slide();
  assert.equal(m.asked[0].params.BaseTexU[3], 10, 'the base texture slides at its ripple speed');
  assert.equal(m.asked[0].params.BaseTexU[0], 1 / 8, 'and tiles across at its ripple tile');
  assert.equal(m.asked[0].params.Bump0TexU[0], 1 / 8, 'the bump tiles across like the base texture');
  assert(Math.abs(m.asked[0].params.Bump0TexU[3] - 10 * Math.cos(Math.PI / 4)) < 1e-6, 'the bump slides a quarter turn aside');
  assert.equal(geo.attributes.normal.getZ(0), 1, 'a flat sheet faces up');
  assert.equal(mesh.renderOrder, 1);
});
