// Mounted Universal probe: does the shipped park-time floor fit honour geometry.drawRange?
// Requires the mounted Universal launcher (127.0.0.1:8590), the stock game and playwright-core.
// The mounted game data stays untouched: useCheckout substitutes this checkout's client JS,
// so the module and parking path exercised here are the ones in this checkout.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('../use-checkout-universal.cjs');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await useCheckout(page, { fiber: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:8590/#infantry-ragdolls');
    const ui = page.frameLocator('#game');
    await ui.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 200000 });

    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    assert.ok(frame, 'the mounted game frame should exist');
    await frame.waitForFunction(() => window.game?.vehicleWrecks && game.ui && !game.warming && game.world?.units?.length, null, {
      timeout: 180000
    });

    const result = await frame.evaluate(async () => {
      const THREE = await import('three');
      const { exactClearance } = await import('/js/game/ragdoll-surface.js');
      const g = window.game,
        w = g.world,
        layer = g.vehicleWrecks;
      g.paused = true;
      if (g.cine?.on) g.cine.stop();

      // A. The shipped module, over a real BufferGeometry: one leftover triangle
      // far below the floor and one drawn triangle just above it.
      const deep = new THREE.BufferGeometry();
      deep.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          new Float32Array([0, 0, -8, 0.2, 0, -8, 0, 0.2, -8, 0, 0, 0.5, 0.2, 0, 0.5, 0, 0.2, 0.5]),
          3
        )
      );
      deep.setIndex([0, 1, 2, 3, 4, 5]);
      const rigid = { mesh: { geometry: deep, visible: true }, s: { matrix: new THREE.Matrix4() }, bind: new THREE.Matrix4() };
      const ranged = [0, 0];
      deep.setDrawRange(3, 3);
      exactClearance([rigid], () => 0, null, 10, ranged);
      const whole = [0, 0];
      deep.setDrawRange(0, 6);
      exactClearance([rigid], () => 0, null, 10, whole);

      // B. Real stock troopers, parked through the layer's own parking path. The
      // drawn skin is measured the way the GPU draws it, honouring drawRange.
      const heightAt = (await import('/js/game/terrain.js')).heightAt;
      const FLOOR = 0.07;
      const at = new THREE.Vector3(),
        local = new THREE.Vector3(),
        out = new THREE.Vector3(),
        m = new THREE.Matrix4();

      function surface(mesh) {
        const geo = mesh.geometry,
          index = geo.index,
          pos = geo.attributes.position;
        const total = index ? index.count : pos.count;
        const referenced = index ? [...new Set(index.array)] : Array.from({ length: pos.count }, (_, i) => i);
        function rows(start, count) {
          mesh.onBeforeRender();
          const pal = mesh.material.uniforms.boneMatrices.value,
            from = Math.max(0, start),
            to = Math.min(total, from + count),
            { skinIndex, skinWeight } = geo.attributes,
            seen = new Set(),
            out2 = [];
          for (let i = from; i < to; i++) {
            const j = index ? index.getX(i) : i;
            if (seen.has(j)) continue;
            seen.add(j);
            local.fromBufferAttribute(pos, j);
            out.set(0, 0, 0);
            for (let k = 0; k < 4; k++) {
              const weight = skinWeight.getComponent(j, k);
              if (!weight) continue;
              out.addScaledVector(at.copy(local).applyMatrix4(m.fromArray(pal, 16 * skinIndex.getComponent(j, k))), weight);
            }
            out.applyMatrix4(mesh.matrixWorld);
            out2.push({ j, x: out.x, y: out.y, z: out.z });
          }
          return out2;
        }
        const need = list => list.reduce((worst, p) => Math.max(worst, heightAt(g.terrain, p.x, p.y) + FLOOR - p.z), -Infinity);
        const below = list => list.reduce((worst, p) => Math.max(worst, heightAt(g.terrain, p.x, p.y) - p.z), -Infinity);
        const lift = (before, after) => {
          const by = new Map(after.map(p => [p.j, p]));
          return before.reduce((worst, p) => {
            const q = by.get(p.j);
            return q ? Math.max(worst, q.z - p.z) : worst;
          }, 0);
        };
        return { geo, index, pos, total, referenced, rows, need, below, lift };
      }

      function casualty(name) {
        const u = w.units.find(o => o.foot && o.type.name === name && o.holder.visible);
        if (!u) throw Error('no living stock ' + name + ' on this map');
        w.hurt(u, 1e9, null);
        const wreck = layer.live.find(r => r.u === u);
        const d = wreck?.doll;
        if (!d) throw Error('no ragdoll for the killed ' + name);
        const mesh = d.root.children.find(o => o.material?.defines?.SKINNED);
        if (!mesh) throw Error('no skinned mesh on the ragdoll');
        for (let i = 0; i < 150; i++) layer.step(1 / 60);
        return { u, wreck, d, mesh };
      }

      // B1. Untouched stock geometry: the real park must still sit the skin on the
      // floor, so the drawRange fix is not a change of placement for normal bodies.
      const first = casualty('Stormtrooper');
      const one = surface(first.mesh);
      const oneRange = { start: one.geo.drawRange.start, count: one.geo.drawRange.count };
      const oneBefore = one.rows(oneRange.start, oneRange.count);
      layer.park(first.wreck);
      const oneAfter = one.rows(oneRange.start, oneRange.count);
      const natural = {
        parked: first.d.parked,
        range: oneRange,
        drawn: oneBefore.length,
        referenced: one.referenced.length,
        lift: one.lift(oneBefore, oneAfter),
        needBefore: one.need(oneBefore),
        needAfter: one.need(oneAfter),
        below: one.below(oneAfter)
      };

      // B2. Same real body, one drawn triangle, and the vertices outside that
      // drawn span parked 8 m deep by an in-memory offset that is never uploaded
      // (needsUpdate is not set). This is the leftover-buffer shape the bug
      // mis-measured: only the drawn vertices may move the corpse.
      const second = casualty('Stormtrooper');
      const two = surface(second.mesh);
      const saved = two.pos.array.slice();
      const drawnCount = 3,
        drawnIndex = new Set(Array.from({ length: drawnCount }, (_, i) => (two.index ? two.index.getX(i) : i)));
      two.geo.setDrawRange(0, drawnCount);
      for (const j of two.referenced) if (!drawnIndex.has(j)) two.pos.setZ(j, two.pos.getZ(j) - 8);
      const twoBefore = two.rows(0, drawnCount);
      const deepNeed = two.need(two.rows(0, two.total));
      layer.park(second.wreck);
      const twoAfter = two.rows(0, drawnCount);
      const controlled = {
        parked: second.d.parked,
        drawn: twoBefore.length,
        span: [two.geo.drawRange.start, two.geo.drawRange.count],
        needDrawn: two.need(twoBefore),
        needDeep: deepNeed,
        lift: two.lift(twoBefore, twoAfter),
        needAfter: two.need(twoAfter),
        below: two.below(twoAfter)
      };
      // Leave the geometry's own vertices as authored. The narrowed span stays for
      // the frozen corpse only; this page is disposable and never saved.
      two.pos.array.set(saved);
      two.pos.needsUpdate = false;

      return {
        edition: (await import('/js/edition.js')).edition(),
        map: g.setup.mapFile,
        backend: (g.renderer?.renderer ?? g.renderer)?.isFiberRenderer
          ? 'fiber'
          : g.renderer?.gpu
            ? 'webgpu'
            : 'webgl',
        units: w.units.filter(o => o.foot).map(o => o.type.name),
        live: layer.live.length,
        settled: layer.settled.length,
        module: { ranged: ranged[0], whole: whole[0] },
        natural,
        controlled
      };
    });

    assert.equal(result.edition, 'foc');
    assert.equal(result.backend, 'fiber', 'this probe must run on the Fiber route');
    assert.match(result.map, /\.ted$/i);

    // A. The red case from the regression test, on the shipped module.
    assert.equal(result.module.ranged, 0, `ranged geometry lifted ${result.module.ranged}`);
    assert.ok(Math.abs(result.module.whole - 8.07) < 1e-6, `whole-buffer control lifted ${result.module.whole}`);

    // B1. A normal stock body parks on the floor, not above it.
    assert.equal(result.natural.parked, true);
    assert.ok(result.natural.drawn > 100, `expected a full drawn skin, got ${result.natural.drawn} vertices`);
    assert.ok(result.natural.below <= 1e-3, `parked skin is ${result.natural.below} below the terrain`);
    assert.ok(Math.abs(result.natural.needAfter) < 0.02, `parked skin is not tight: ${result.natural.needAfter}`);

    // B2. The real parking path ignores the deep undrawn vertices.
    assert.equal(result.controlled.parked, true);
    assert.ok(result.controlled.needDeep > 5, `undrawn vertices must be deep: ${result.controlled.needDeep}`);
    const wanted = Math.max(0, result.controlled.needDrawn);
    assert.ok(
      Math.abs(result.controlled.lift - wanted) < 0.02,
      `parked lift ${result.controlled.lift} should match the drawn need ${wanted}`
    );
    assert.ok(
      result.controlled.lift < result.controlled.needDeep - 1,
      `parked lift ${result.controlled.lift} still counted an undrawn triangle (${result.controlled.needDeep})`
    );
    assert.ok(result.controlled.below <= 1e-3, `drawn skin is ${result.controlled.below} below the terrain`);
    assert.ok(Math.abs(result.controlled.needAfter) < 0.02, `drawn skin is not tight: ${result.controlled.needAfter}`);

    console.log(JSON.stringify({ ...result, errors }, null, 1));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
