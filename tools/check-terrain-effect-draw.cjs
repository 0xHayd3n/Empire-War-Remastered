// Which ground and liquids a land battle actually draws, in a real battle on a real map.
//
//   SWR_URL=http://127.0.0.1:8590 node tools/check-terrain-effect-draw.cjs            (fallback: Universal draws)
//   SWR_URL=http://127.0.0.1:8590 EXPECT=effect node tools/check-terrain-effect-draw.cjs
//
// Fallback is the shipping case: no installed mod owns a terrain or liquid effect at the paths the runtime reads
// (tools/check-workshop-terrain-effects.mjs), so Universal's own ground mesh and its own water passes must be the
// ones drawn, with the mod-effect ground absent. EXPECT=effect is the positive case, for a mounted mod that does own
// one: the ground mesh must be handed over to the mod's effect passes and the water to the mod's own sheet.
// Both need the mod-effect layer (public/js/d3d9/material.js, public/js/model.js) that provides the effects.
const { launchBrave } = require('./brave-browser.cjs'),
  assert = require('node:assert/strict');
const URL = process.env.SWR_URL || 'http://127.0.0.1:8590',
  ROUTE = process.env.ROUTE || 'endor-ultra',
  EXPECT = process.env.EXPECT === 'effect' ? 'effect' : 'fallback';
(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 520 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/Shader Error|GPUValidationError|GL_INVALID_OPERATION|Error while (?:parsing|validating)/.test(m.text()))
        errors.push(m.text().slice(0, 600));
    });
    await page.goto(`${URL}/#${ROUTE}`);
    const report = await page
      .frameLocator('#game')
      .locator('body')
      .evaluate(async () => {
        const wait = () => new Promise(requestAnimationFrame),
          deadline = performance.now() + 120000;
        while (!window.game?.ground || !window.game?.camera) {
          if (performance.now() > deadline) throw Error('battle did not start');
          await wait();
        }
        // Two drawn frames, so the ground and the water have been submitted at least once.
        game.modeSuspended = true;
        await wait();
        await wait();
        const scene = game.scene,
          ground = game.ground,
          water = game.water,
          effect = ground.userData.effectGround || null,
          names = objects => objects.map(o => o.name || o.type);
        return {
          map: game.map?.file || null,
          route: game.setup?.map || null,
          groundVisible: ground.visible,
          groundIsMesh: !!ground.isMesh,
          groundHasMaterial: !!ground.material?.uniforms,
          groundProgram: ground.material?.type || null,
          effectGround: effect ? { visible: effect.visible, children: names(effect.children) } : null,
          effectInScene: !!effect && scene.children.includes(effect),
          water: water
            ? {
                children: water.children.map(m => ({
                  name: m.name || m.type,
                  program: m.material?.type || null,
                  uniforms: Object.keys(m.material?.uniforms || {}).sort()
                })),
                hasMirror: !!water.userData.mirror,
                hasExterior: !!water.userData.attachExterior
              }
            : null,
          waterInScene: !!water && scene.children.includes(water),
          waterMode: game.terrain?.water?.mode || 0,
          layers: ground.userData.soil?.length || 0,
          landscape: !!(ground.userData.landscape || ground.userData.reviewedLandscape || ground.userData.endorLandscape)
        };
      });
    console.log(JSON.stringify(report, null, 1));
    assert.equal(report.groundIsMesh, true, 'the battle keeps Universal\'s ground mesh');
    assert.equal(report.groundHasMaterial, true, 'with the uniforms the rest of the battle reads');
    if (report.waterMode) assert.equal(report.waterInScene, true, 'the map has its water');
    if (EXPECT === 'effect') {
      assert.equal(report.groundVisible, false, 'the ground mesh steps aside for the mod\'s effect');
      assert(report.effectGround && report.effectInScene, 'the mod\'s effect ground is drawn');
      assert(report.effectGround.children.length > 1, 'a pass per layer, in layer order');
      if (report.waterMode)
        assert(
          report.water.children.length === 1 && report.water.children[0].uniforms.includes('BaseTexU'),
          `the mod's own water draws (${JSON.stringify(report.water)})`
        );
    } else {
      assert.equal(report.groundVisible, true, 'Universal draws the ground');
      assert.equal(report.effectGround, null, 'no mod terrain effect took it over');
      if (report.waterMode)
        assert(
          report.water.children.some(child => /ShaderMaterial/.test(child.program || '')),
          `Universal's own water passes draw (${JSON.stringify(report.water)})`
        );
      assert.deepEqual(errors, [], 'no shader, GPU or page errors');
    }
    console.log(`${EXPECT === 'effect' ? 'the mod\'s own terrain and liquid effects' : 'Universal\'s own ground and liquids'} drawn on ${report.map}`);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
