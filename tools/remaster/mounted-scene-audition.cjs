// Capture controls in the isolated review page, not in the game or the release matrix.
const path = require('node:path');
const fs = require('node:fs');
const { PNG } = require('pngjs');
const assert = require('node:assert/strict');

function checkLandformFrame({ width, height, data }) {
  let exposed = 0, samples = 0;
  // Use the central world view, away from the HUD. This rejects a blank capture,
  // not a deliberately dim composition or the quality of a real landform.
  for (let y = Math.ceil(height * .24); y < height * .59; y += 2)
    for (let x = Math.ceil(width * .26); x < width * .74; x += 2) {
      const i = 4 * (y * width + x);
      exposed += Number(Math.max(data[i], data[i + 1], data[i + 2]) > 36);
      samples++;
    }
  if (!samples || exposed < samples * .12) throw Error('Landform control is blank; no legible ground in the world view');
}

module.exports = async function captureScene(body, page, out, view, c, diagnostics = false, materials = false, placementOnly = false, landforms = false) {
  const draw = () => body.evaluate((_, c) => yavinDraw({ c, on: true, warmFrames: 4 }), c);
  const shot = state => page.screenshot({ path: path.join(out, `${view}-${state}.png`) });
  await draw();
  if (placementOnly) {
    const scene = await body.evaluate(async (_, c) => {
      const g=game, mips=g.ground.material.uniforms.soilColor.value.mipmaps.map(m=>m.width);
      await yavinDraw({c,on:true,warmFrames:4});
      return {mipChain:mips,frames:{pan:{state:'pan', time:g.world.time,sky:g.map.environment.name,
        phase:[g.world.weather.name,g.world.weather.i,g.world.weather.level,g.world.weather.left],
        camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k])}}};
    },[c[0]+9,c[1]+3,...c.slice(2)]);
    try { await shot('pan'); } finally { await draw(); }
    // No scene overrides in this mode. Stock and readback rollback are still checked.
    return scene;
  }
  const before = materials ? PNG.sync.read(await page.screenshot()) : null;
  const scene = await body.evaluate(async (_, {materials,landforms}) => {
    const g = game, recipe = reviewRecipe, { gfx } = await import('/js/gfx.js'), T = await import('three');
    const show = new Map(), bindings = new Map();
    const hide = (m, k) => {
      if (!show.has(m)) show.set(m, m[k]);
      m[k] = false;
    };
    const ground = g.ground, relief = ground.getObjectByName('Endor displaced ground');
    const exterior = g.scene.getObjectByName('Exterior terrain');
    // Keep the actual terrain shader, mesh and lighting. Generic mesh materials bypass
    // the land pass on some renderers and can leave a near-black frame with a valid HUD.
    // A single BC3 block per source slice is enough to remove texture grain everywhere.
    const uniform = (src, word, alpha) => {
      const data = new Uint8Array(src.image.depth * 16);
      for (let j = 0; j < data.length; j += 16) {
        data[j] = data[j+1] = alpha;
        data[j+8] = data[j+10] = word & 255;
        data[j+9] = data[j+11] = word >> 8;
      }
      const texture = new T.CompressedArrayTexture([{ data, width: 4, height: 4 }], 4, 4, src.image.depth, src.format);
      texture.colorSpace = src.colorSpace;
      texture.wrapS = src.wrapS;
      texture.wrapT = src.wrapT;
      texture.minFilter = texture.magFilter = T.LinearFilter;
      texture.needsUpdate = true;
      return texture;
    };
    const U = ground.material.uniforms;
    const color = uniform(U.soilColor.value, (18 << 11) | (37 << 5) | 18, 128);
    // Match the shader's grain-gain centre to the replacement albedo. Leaving
    // the donor's mean in place paints the sampler lattice into a flat control.
    const mean = new T.Vector3(148 / 255, 150 / 255, 148 / 255);
    const surface = uniform(U.soilSurface.value, (16 << 11) | (32 << 5) | 31, 240);
    const bind = (field, value) => {
      if (field && !bindings.has(field)) {
        bindings.set(field, field.value);
        field.value = value;
      }
    };
    // Keep the loaded mip chain and array slices. In BC3 the first eight
    // bytes in each block are alpha (height in color, roughness in surface).
    const clone = (src, word, alpha) => {
      const mips = src.mipmaps.map(m => {
        const data = m.data.slice();
        for (let j = 0; j < data.length; j += 16) {
          if (alpha !== null) { data.fill(0, j, j + 8); data[j] = data[j + 1] = alpha; }
          if (word !== null) {
            data.fill(0, j + 8, j + 16);
            data[j + 8] = data[j + 10] = word & 255;
            data[j + 9] = data[j + 11] = word >> 8;
          }
        }
        return { ...m, data };
      });
      const tex = new T.CompressedArrayTexture(mips, src.image.width, src.image.height, src.image.depth, src.format);
      for (const k of ['colorSpace','wrapS','wrapT','minFilter','magFilter','anisotropy']) tex[k] = src[k];
      tex.needsUpdate = true;
      return tex;
    };
    const rgb = (r,g,b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
    const controls = materials ? {
      flatHeight: clone(U.soilColor.value, null, 128),
      flatSurface: clone(U.soilSurface.value, rgb(128,128,255), 240),
      flatColor: clone(U.soilColor.value, rgb(148,150,148), null)
    } : null;
    const living = new Set(Object.values(recipe.retainedPlants || {}).flat());
    const habitat = ['Reviewed habitat detail', 'Yavin broadleaf canopy'];
    const hideParts = group => group?.traverse(m => {
      if (m.isMesh && m.userData.habitatKind !== 'stones') for (const material of [m.material].flat()) if (material) hide(material, 'visible');
    });
    const reset = () => {
      for (const [field, value] of bindings) field.value = value;
      for (const [m, visible] of show) m.visible = visible;
      bindings.clear();
      show.clear();
      gfx.immersiveWeather = 'off';
    };
    window.sceneAudition = {
      ground() {
        for (const name of habitat) hideParts(g.scene.getObjectByName(name));
        // Material controls do not hide authored props. Their model/shadow LOD
        // can change across frames when an entire prop leaves the draw list.
        if (materials) return;
        g.scene.traverse(m => { if (m.isMesh && m.material?.defines?.NATURAL_PLANT) hide(m.material, 'visible'); });
        for (const prop of g.props) if (living.has(prop.modelFile.toUpperCase()))
          prop.grp.traverse(m => { if (m.isMesh) hide(m, 'visible'); });
      },
      terrain() {
        this.ground();
        for (const prop of g.props) prop.grp.traverse(m => { if (m.isMesh) hide(m, 'visible'); });
        if (landforms) g.scene.getObjectByName('Reviewed habitat detail')?.traverse(m => {
          if (m.isMesh) for (const material of [m.material].flat()) hide(material, 'visible');
        });
      },
      silhouette() {
        this.terrain();
        for (const m of [ground, relief, exterior]) if (m) {
          const u = m.material.uniforms;
          bind(u.map, color);
          bind(u.soilColor, color);
          bind(u.bump, surface);
          bind(u.soilSurface, surface);
          if (u.matSpecular) bind(u.matSpecular, u.matSpecular.value.map(() => mean));
        }
      },
      materialPass(flattenColor) {
        this.ground();
        for (const mesh of [ground, relief, exterior]) if (mesh) {
          const u = mesh.material.uniforms, tex = flattenColor ? controls.flatColor : controls.flatHeight;
          bind(u.map, tex);
          bind(u.soilColor, tex);
          if (flattenColor) {
            if (u.matSpecular) bind(u.matSpecular, u.matSpecular.value.map(() => mean));
          } else {
            bind(u.bump, controls.flatSurface);
            bind(u.soilSurface, controls.flatSurface);
          }
        }
      },
      atmosphere() { gfx.immersiveWeather = window.sceneShippingWeather; },
      reset,
      dispose() { reset(); color.dispose(); surface.dispose(); for (const tex of Object.values(controls || {})) tex.dispose(); }
    };
    return { weatherMode: window.sceneShippingWeather, phase: g.world.weather.name, sky: g.map.environment.name,
      ...(materials ? { mipChain: U.soilColor.value.mipmaps.map(m => m.width) } : {}) };
  }, {materials,landforms});
  const meta = state => body.evaluate(async (_,state) => ({ state,time:game.world.time,sky:game.map.environment.name,
    phase:[game.world.weather.name,game.world.weather.i,game.world.weather.level,game.world.weather.left],
    camera:['x','y','dist','pitch','yaw'].map(k=>game.view[k]),weatherMode:(await import('/js/gfx.js')).gfx.immersiveWeather
  }),state);
  if (diagnostics) scene.frames = {};
  try {
    for (const state of landforms ? ['terrain', 'silhouette'] : materials ? ['ground', 'atmosphere'] : ['ground', 'silhouette', 'atmosphere']) {
      await body.evaluate((_, state) => { sceneAudition.reset(); sceneAudition[state](); }, state);
      await draw();
      if (diagnostics) scene.frames[state] = await meta(state);
      const frame = await shot(state);
      if (state === 'silhouette') checkLandformFrame(PNG.sync.read(frame));
    }
    if (materials) for (const [state, flattenColor] of [['albedo',false],['surface',true]]) {
      await body.evaluate((_, flatten) => { sceneAudition.reset(); sceneAudition.materialPass(flatten); }, flattenColor);
      await draw();
      scene.frames[state] = await meta(state);
      await shot(state);
    }
    await body.evaluate(() => sceneAudition.reset());
    if (before) {
      // Restore at the original camera before the separate pan to avoid treating
      // prop LOD hysteresis as a texture restoration failure.
      await draw();
      const after = PNG.sync.read(await page.screenshot());
      let changed=0;
      for(let i=0;i<before.data.length;i+=4) {
        if([0,1,2].reduce((n,k)=>n+Math.abs(before.data[i+k]-after.data[i+k]),0)>12) changed++;
      }
      if (changed>40) {
        fs.writeFileSync(path.join(out,`${view}-rollback-before.png`),PNG.sync.write(before));
        fs.writeFileSync(path.join(out,`${view}-rollback-after.png`),PNG.sync.write(after));
      }
      assert(changed<=40, `Material controls did not restore ${view}: ${changed} changed pixels`);
      scene.materialRollback=changed;
    }
    const pan = [c[0] + 9, c[1] + 3, ...c.slice(2)];
    await body.evaluate((_, c) => yavinDraw({ c, on: true, warmFrames: 4 }), pan);
    if (diagnostics) scene.frames.pan = await meta('pan');
    await shot('pan');
  } finally {
    await body.evaluate(() => { sceneAudition.dispose(); delete window.sceneAudition; });
    await draw();
  }
  return scene;
};

module.exports.checkLandformFrame = checkLandformFrame;
