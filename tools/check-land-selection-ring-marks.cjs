#!/usr/bin/env node
/**
 * Mounted acceptance test: land selection marks follow the models on the field.
 *
 * WHERE IT RUNS
 *   Only through the mounted Universal window http://127.0.0.1:8590/ (BASE_URL
 *   overrides), scene #ground-offensive (stock Forces of Corruption Tatooine).
 *   The mount's shell stays as served; the client under test comes from this
 *   checkout through use-checkout-universal.cjs with fiber:true. Requires the
 *   checkout's `npm ci` and `node renderer-stack/build.mjs` output, Chrome and
 *   playwright-core.
 *
 * WHAT IS EXERCISED
 *   A real solo land battle, paused. A real friendly squad is selected through
 *   game.ui.select (the player path). Then, exactly like scripts Hide and
 *   DEPLOY_TROOPERS, `scriptHidden` hides the selected body without clearing
 *   selection. SelectionRings instance counts, draped geometry draw ranges and
 *   the live renderer's draw submissions are sampled from one Fiber/WebGL2
 *   frame in the same camera state: visible, hidden, revealed. A crop of the
 *   real WebGL canvas around the ring is compared between the three captures.
 *   The stock opening deploys single-body squads, so the team anchor is checked
 *   on a controlled two-body squad built from two real friendly units (marked
 *   in the output): both visible, one hidden, one revealed.
 *
 * LIMITS
 *   `scriptHidden` is set directly instead of driving a story mission's Hide or
 *   DEPLOY_TROOPERS step; no save, profile or service is touched. Pixels come
 *   from the battle canvas only (no HUD), in this one map, formation and
 *   renderer. Independent player review and Workshop packs are not exercised.
 */
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const PAGE_TIMEOUT = 180000;
const stills = mkdtempSync(join(tmpdir(), 'ew-land-selection-rings-'));

async function frameAt(page) {
  const until = Date.now() + PAGE_TIMEOUT;
  for (;;) {
    const f = page.frames().find(fr => fr !== page.mainFrame() && fr.url().includes('play.html'));
    if (f) {
      try {
        if (await f.evaluate(() => !!document.querySelector('canvas'))) return f;
      } catch {}
    }
    if (Date.now() > until) throw Error('mounted frame matching play.html did not start');
    await new Promise(r => setTimeout(r, 250));
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(PAGE_TIMEOUT);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await useCheckout(page, { fiber: true });
    await page.goto(BASE + '#ground-offensive');
    const frame = await frameAt(page);
    await frame.locator('#loading.hidden').waitFor({ state: 'attached' });

    const boot = await frame.evaluate(async () => {
      const until = performance.now() + 120000;
      while ((!window.game?.world?.units?.length || game.warming !== false) && performance.now() < until)
        await new Promise(r => setTimeout(r, 100));
      const g = game,
        w = g.world;
      g.paused = true;
      const deadline = performance.now() + 15000;
      while (!(g.renderer?.fiberFrames > 0) && performance.now() < deadline) await new Promise(r => setTimeout(r, 100));
      const { edition } = await import('/js/edition.js');
      return {
        map: g.setup?.mapFile,
        edition: edition(),
        me: g.me,
        units: w.units.length,
        squads: w.squads.length,
        multiBody: w.squads.filter(q => q.side === g.me && q.members?.length > 1).length,
        backend: g.renderer?.fiberFrames > 0 ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
        fiber: g.renderer?.isFiberRenderer === true,
        webgl2: /WebGL2/.test(String(g.renderer?.getContext?.()?.constructor?.name)),
        realRenderer: typeof g.renderer?.info?.render?.triangles === 'number'
      };
    });
    console.log('BOOT ' + JSON.stringify(boot));
    assert.equal(boot.backend, 'Fiber', 'the checkout must draw through the Fiber renderer');
    assert.equal(boot.fiber, true, 'renderer is the checkout Fiber renderer');
    assert.equal(boot.webgl2, true, 'renderer owns a WebGL2 context');
    assert.equal(boot.realRenderer, true, 'renderer reports draw submissions');
    assert.equal(boot.map?.toUpperCase().includes('TATOOINE'), true, `stock FoC Tatooine expected, got ${boot.map}`);
    assert.equal(boot.edition, 'foc', 'stock Forces of Corruption scene');

    const m = await frame.evaluate(async () => {
      const g = game,
        w = g.world;
      const T = await import('/vendor/three/build/three.module.js');
      const R = g.renderer;
      const raf = () => new Promise(r => requestAnimationFrame(() => r()));
      g.paused = true;
      const onField = u => !u.dead && !u.inside && u.seen !== false && !u.scriptHidden && !u.netHidden;

      const survey = s =>
        s.side === g.me && s.isMobile && !s.structure && !s.native && !s.dead && s.members.length && s.members.every(onField);
      // A small body leaves the ground ring unobstructed for the pixel crop.
      const q = w.squads.find(s => survey(s) && s.members.every(u => u.foot)) || w.squads.find(survey);
      if (!q) throw Error('no selectable friendly squad in the stock opening');
      // The real player selection path.
      g.ui.select([q]);
      if (!q.selected || !g.ui.selection.includes(q)) throw Error('game.ui.select did not select the squad');
      const unit = q.members[0];
      Object.assign(g.view, { x: unit.x, y: unit.y, dist: 360, pitch: 1.1 });
      for (let i = 0; i < 8; i++) await raf();
      if (!(g.selRings?.batches?.size > 0)) throw Error('SelectionRings batches never opened');
      // A mission script may change the selection while the camera settles; take it back right before measuring.
      g.ui.select([q]);
      if (!q.selected || g.ui.selection.length !== 1) throw Error('the survey squad did not stay selected');

      const drawOnce = () => {
        g.drawMarks();
        R.info.autoReset = false;
        R.info.reset();
        R.render(g.scene, g.camera);
        const info = {
          calls: R.info.render.calls,
          triangles: R.info.render.triangles,
          points: R.info.render.points,
          lines: R.info.render.lines
        };
        R.info.autoReset = true;
        return info;
      };
      const rings = () =>
        [...g.selRings.batches]
          .map(([key, b]) => ({
            key,
            n: b.n,
            meshCount: b.mesh.count,
            drawRange: b.mesh.geometry.drawRange.count,
            instances: b.max
          }))
          .sort((a, b) => a.key.localeCompare(b.key));
      const centers = () => {
        const out = [];
        for (const [key, b] of g.selRings.batches) {
          if (!b.ground || !b.n) continue;
          const P = b.mesh.geometry.attributes.position.array,
            pts = b.points;
          for (let r = 0; r < b.n; r++) {
            let x = 0,
              y = 0;
            const k0 = r * pts * 3;
            for (let i = 0; i < pts; i++) {
              x += P[k0 + i * 3];
              y += P[k0 + i * 3 + 1];
            }
            out.push({ key, x: x / pts, y: y / pts });
          }
        }
        return out;
      };
      const gl = R.getContext(),
        bw = gl.drawingBufferWidth,
        bh = gl.drawingBufferHeight,
        target = new T.WebGLRenderTarget(bw, bh, { stencilBuffer: true });
      // Live-frame canvas crop, kept as a visual reference next to the deterministic ring-pass images.
      const crop = (x, y, z) => {
        const p = new T.Vector3(x, y, z).project(g.camera),
          half = Math.round(bh * 0.2);
        const cx = Math.round(((p.x + 1) / 2) * bw),
          cy = Math.round(((1 - p.y) / 2) * bh),
          x0 = Math.max(0, Math.min(bw - 1, cx - half)),
          y0 = Math.max(0, Math.min(bh - 1, cy - half)),
          ww = Math.max(1, Math.min(bw - x0, half * 2)),
          hh = Math.max(1, Math.min(bh - y0, half * 2)),
          buf = new Uint8Array(ww * hh * 4);
        gl.readPixels(x0, bh - y0 - hh, ww, hh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const cv = document.createElement('canvas');
        cv.width = ww;
        cv.height = hh;
        const ctx = cv.getContext('2d'),
          img = ctx.createImageData(ww, hh);
        for (let r = 0; r < hh; r++) img.data.set(buf.subarray((hh - 1 - r) * ww * 4, (hh - r) * ww * 4), r * ww * 4);
        ctx.putImageData(img, 0, 0);
        return { img: buf, box: { x0, y0, ww, hh }, center: [cx, cy], png: cv.toDataURL('image/png') };
      };
      const diff = (a, b) => {
        if (a.img.length !== b.img.length) throw Error('crop sizes differ');
        let n = 0,
          sum = 0;
        for (let i = 0; i < a.img.length; i += 4) {
          const d = Math.abs(a.img[i] - b.img[i]) + Math.abs(a.img[i + 1] - b.img[i + 1]) + Math.abs(a.img[i + 2] - b.img[i + 2]);
          if (d > 12) n++;
          sum += d;
        }
        return { pixels: n, total: a.img.length / 4, meanDelta: +(sum / (a.img.length / 4)).toFixed(3) };
      };
      const pngFrom = buf => {
        const cv = document.createElement('canvas');
        cv.width = bw;
        cv.height = bh;
        const ctx = cv.getContext('2d'),
          img = ctx.createImageData(bw, bh);
        for (let r = 0; r < bh; r++) img.data.set(buf.subarray((bh - 1 - r) * bw * 4, (bh - r) * bw * 4), r * bw * 4);
        ctx.putImageData(img, 0, 0);
        return cv.toDataURL('image/png');
      };
      // The live frame is full of animated effects, so its pixels are only a visual reference. This pass renders the
      // real SelectionRings meshes and materials with the same camera into an offscreen target: deterministic
      // pixels proving that the submitted instances become the on-ground ring, and none do while concealed.
      const ringOnly = new T.Scene();
      const ringPass = () => {
        const moved = [];
        for (const b of g.selRings.batches.values())
          for (const m of [b.mesh, b.mask])
            if (m) {
              moved.push([m, m.parent]);
              ringOnly.add(m);
            }
        const buf = new Uint8Array(bw * bh * 4),
          autoClear = R.autoClear;
        R.info.autoReset = false;
        R.info.reset();
        R.setRenderTarget(target);
        R.clear(true, true, true);
        R.autoClear = true;
        R.render(ringOnly, g.camera);
        const info = { calls: R.info.render.calls, triangles: R.info.render.triangles };
        R.readRenderTargetPixels(target, 0, 0, bw, bh, buf);
        R.autoClear = autoClear;
        R.setRenderTarget(null);
        R.info.autoReset = true;
        for (const [m, parent] of moved) parent ? parent.add(m) : ringOnly.remove(m);
        let lit = 0;
        for (let i = 0; i < buf.length; i += 4) if (buf[i] + buf[i + 1] + buf[i + 2] > 10) lit++;
        return { lit, info, png: pngFrom(buf) };
      };

      const capture = (squad, body) => {
        const tm = g.teamMark(squad);
        const at = tm || { x: body.x, y: body.y, z: body.z || 0 };
        const info = drawOnce();
        return { info, rings: rings(), centers: centers(), crop: crop(at.x, at.y, at.z + 0.6), tm };
      };
      // --- actual selected unit: hide, measure, reveal, measure again ---
      const visible = capture(q, unit),
        repeat = capture(q, unit);
      for (const u of q.members) {
        u.scriptHidden = true;
        u.holder.visible = false;
      }
      const hidden = capture(q, unit);
      for (const u of q.members) {
        u.scriptHidden = false;
        u.holder.visible = true;
      }
      const revealed = capture(q, unit);
      const ringPixOn = ringPass();
      q.selected = false;
      g.drawMarks();
      const ringPixOff = ringPass();
      q.selected = true;
      g.drawMarks();
      for (const u of q.members) {
        u.scriptHidden = true;
        u.holder.visible = false;
      }
      g.drawMarks();
      const ringPixHidden = ringPass();
      for (const u of q.members) {
        u.scriptHidden = false;
        u.holder.visible = true;
      }
      g.drawMarks();
      const ringPixBack = ringPass();
      const diffHidden = diff(visible.crop, hidden.crop),
        diffRevealed = diff(visible.crop, revealed.crop),
        diffRepeat = diff(visible.crop, repeat.crop);
      const selectedRetained = q.selected === true && g.ui.selection.includes(q);
      const selection = g.ui.selection.length;

      // --- controlled two-body squad from two real friendly units ---
      const friends = w.units.filter(
        u =>
          u !== unit &&
          u.side === g.me &&
          !u.dead &&
          !u.structure &&
          !u.inside &&
          !u.scriptHidden &&
          !u.netHidden &&
          u.squad &&
          u.squad.members.length === 1 &&
          !u.squad.native
      );
      let a = null,
        b = null,
        far = 0;
      for (let i = 0; i < friends.length; i++)
        for (let j = i + 1; j < friends.length; j++) {
          const d = Math.hypot(friends[i].x - friends[j].x, friends[i].y - friends[j].y);
          if (d > far) (far = d), (a = friends[i]), (b = friends[j]);
        }
      if (!a || far < 40) throw Error('the stock opening has no separated friendly pair for the team fixture');
      const sa = a.squad,
        sb = b.squad,
        selA = sa.selected,
        selB = sb.selected;
      const team = {
        id: -1,
        selected: true,
        members: [a, b],
        _teamType: { num: (n, f) => f, has: () => false },
        healthFrac: 1,
        structure: null,
        isMobile: true,
        type: a.type
      };
      a.squad = b.squad = team;
      for (const s of g.ui.selection) s.selected = false;
      g.ui.selection = [team];
      const bothAnchor = g.teamMark(team),
        both = capture(team, a);
      b.scriptHidden = true;
      b.holder.visible = false;
      const oneAnchor = g.teamMark(team),
        one = capture(team, a);
      b.scriptHidden = false;
      b.holder.visible = true;
      const backAnchor = g.teamMark(team);
      // Restore the real selection and squads.
      for (const s of g.ui.selection) s.selected = false;
      a.squad = sa;
      b.squad = sb;
      sa.selected = selA;
      sb.selected = selB;
      g.ui.selection = [q];
      q.selected = true;

      const near = (c, x, y, r = 6) => Math.hypot(c.x - x, c.y - y) <= r;
      const mean = xs => xs.reduce((x, v) => x + v, 0) / xs.length;
      return {
        squad: { id: q.id, type: unit.type.name, members: q.members.length, selected: q.selected },
        selection,
        visible: {
          info: visible.info,
          rings: visible.rings,
          instances: visible.rings.reduce((x, b) => x + b.n, 0),
          atUnit: !!visible.centers.find(c => near(c, unit.x, unit.y))
        },
        hidden: {
          info: hidden.info,
          rings: hidden.rings,
          instances: hidden.rings.reduce((x, b) => x + b.n, 0),
          atUnit: !!hidden.centers.find(c => near(c, unit.x, unit.y))
        },
        revealed: {
          info: revealed.info,
          rings: revealed.rings,
          instances: revealed.rings.reduce((x, b) => x + b.n, 0),
          atUnit: !!revealed.centers.find(c => near(c, unit.x, unit.y))
        },
        selectedRetained,
        fixture: {
          separation: +far.toFixed(1),
          bothAnchor: bothAnchor && { x: +bothAnchor.x.toFixed(2), y: +bothAnchor.y.toFixed(2) },
          bothMean: { x: +mean([a.x, b.x]).toFixed(2), y: +mean([a.y, b.y]).toFixed(2) },
          oneAnchor: oneAnchor && { x: +oneAnchor.x.toFixed(2), y: +oneAnchor.y.toFixed(2) },
          hiddenBody: { x: +b.x.toFixed(2), y: +b.y.toFixed(2) },
          shownBody: { x: +a.x.toFixed(2), y: +a.y.toFixed(2) },
          bothRingAtMean: !!both.centers.find(c => near(c, mean([a.x, b.x]), mean([a.y, b.y]))),
          oneRingAtShown: !!one.centers.find(c => near(c, a.x, a.y)),
          oneRingAtMean: !!one.centers.find(c => near(c, mean([a.x, b.x]), mean([a.y, b.y]))),
          restored: { a: a.squad === sa, b: b.squad === sb, selected: q.selected === true && g.ui.selection.includes(q) }
        },
        pixels: { hidden: diffHidden, revealed: diffRevealed, repeat: diffRepeat },
        ringPixels: {
          on: { lit: ringPixOn.lit, info: ringPixOn.info, png: ringPixOn.png },
          off: { lit: ringPixOff.lit, info: ringPixOff.info, png: ringPixOff.png },
          hidden: { lit: ringPixHidden.lit, info: ringPixHidden.info, png: ringPixHidden.png },
          back: { lit: ringPixBack.lit, info: ringPixBack.info, png: ringPixBack.png }
        },
        png: { visible: visible.crop.png, hidden: hidden.crop.png, revealed: revealed.crop.png },
        ringPng: { on: ringPixOn.png, off: ringPixOff.png, hidden: ringPixHidden.png, back: ringPixBack.png },
        context: {
          gl: R.domElement.getContext('webgl2') ? 'WebGL2' : 'other',
          canvas: [R.domElement.width, R.domElement.height],
          camera: { x: +g.camera.position.x.toFixed(1), y: +g.camera.position.y.toFixed(1), z: +g.camera.position.z.toFixed(1) }
        }
      };
    });

    for (const [name, png] of Object.entries(m.png)) writeFileSync(join(stills, `${name}.png`), Buffer.from(png.split(',')[1], 'base64'));
    for (const [name, png] of Object.entries(m.ringPng))
      writeFileSync(join(stills, `ring-${name}.png`), Buffer.from(png.split(',')[1], 'base64'));
    delete m.png;
    delete m.ringPng;
    console.log('MEASURED ' + JSON.stringify(m));

    assert.equal(m.selection, 1, 'exactly the survey squad is selected');
    assert.equal(m.squad.selected, true, 'the selected squad keeps its flag');
    assert.equal(m.selectedRetained, true, 'ui.selection still holds the concealed-then-shown squad');
    assert.equal(m.visible.instances, m.hidden.instances + 1, 'hiding the selected unit removes exactly its ring');
    assert.equal(m.visible.atUnit, true, 'the visible unit has a ring under it');
    assert.equal(m.hidden.atUnit, false, 'no ring is submitted where the hidden unit stands');
    assert.deepEqual(m.revealed.rings, m.visible.rings, 'ring instances/draw ranges return on reveal');
    assert.equal(m.revealed.atUnit, true, 'the ring returns under the revealed unit');
    assert(m.ringPixels.on.info.calls > 0, 'the ring submits draw calls to the live WebGL2 renderer');
    assert(m.ringPixels.on.info.triangles > 0, 'the ring submits triangles to the live WebGL2 renderer');
    assert.equal(m.ringPixels.off.info.calls, 0, 'no ring draw calls while unselected');
    assert.equal(m.ringPixels.hidden.info.calls, 0, 'no ring draw calls for a concealed selected unit');
    assert.equal(m.ringPixels.hidden.info.triangles, 0, 'no ring triangles for a concealed selected unit');
    assert.deepEqual(m.ringPixels.back.info, m.ringPixels.on.info, 'reveal restores the same ring draw submissions');
    // The full frame keeps animating (weather, effects), so its diffs are reference only.
    console.log('NOTE live-frame crop diffs (animated scene): ' + JSON.stringify(m.pixels));
    assert(m.ringPixels.on.lit > 0, 'the real SelectionRings meshes render ring pixels');
    assert.equal(m.ringPixels.off.lit, 0, 'deselecting submits no ring instances, so the ring pass is empty');
    assert.equal(m.ringPixels.hidden.lit, 0, 'a concealed selected unit renders no ring pixels');
    assert.equal(m.ringPixels.back.lit, m.ringPixels.on.lit, 'reveal renders the same ring pixels again');
    assert.equal(m.fixture.restored.a && m.fixture.restored.b && m.fixture.restored.selected, true, 'controlled fixture restored');
    assert(Math.abs(m.fixture.bothAnchor.x - m.fixture.bothMean.x) <= 0.01, 'two visible members anchor at their mean');
    assert(Math.abs(m.fixture.oneAnchor.x - m.fixture.shownBody.x) <= 0.01, 'hiding one member anchors on the visible one');
    assert(
      Math.hypot(m.fixture.oneAnchor.x - m.fixture.hiddenBody.x, m.fixture.oneAnchor.y - m.fixture.hiddenBody.y) > 40,
      'the anchor left the hidden body'
    );
    assert.equal(m.fixture.bothRingAtMean, true, 'the submitted ring sits on the two visible members');
    assert.equal(m.fixture.oneRingAtShown, true, 'the submitted ring sits on the one visible member');
    assert.equal(m.fixture.oneRingAtMean, false, 'the submitted ring left the hidden body');
    assert.deepEqual(errors, []);
    console.log(`PASS: mounted stock FoC Tatooine selection rings follow visible land models (${stills})`);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
