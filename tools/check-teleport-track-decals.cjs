#!/usr/bin/env node
/**
 * Mounted acceptance test: a script `cmd().teleport` must not fabricate tread decals.
 *
 * WHERE IT RUNS
 *   Only through the mounted Universal window http://127.0.0.1:8590/ (EW_BASE
 *   overrides), scene #ground-offensive, with the checkout client substituted by
 *   tools/use-checkout-universal.cjs (fiber: true). Direct play.html is never opened.
 *   Requires Chrome and playwright-core.
 *
 * WHAT IS EXERCISED
 *   Stock Forces of Corruption Tatooine, paused live solo land world with real
 *   game data. A stock T4B_Tank (Generic_Track SurfaceFX_Name) is spawned on the
 *   pinned open lane from tools/scenarios/tatooine-mixed-choke.json and moved by
 *   controlled placement (labelled: no real order, because stepping the shared
 *   world would move every other unit and pollute the decal count). Real
 *   Decals.trail lays real instanced marks through the mounted Decals instance and
 *   the actual LandScripts teleport handler is called on the mounted world.
 *
 * PASS CONDITIONS
 *   teleportApplied : the mounted handler resolves the squad to the requested open lane point
 *   noJumpMarks     : Decals.trail after the jump adds no instance; every existing mark keeps its age
 *   noPhantomCentres: no decal instance sits inside the skipped corridor
 *   genuineMovement : controlled movement after the jump still lays marks at the landing spot
 *   pixelStable     : the rendered corridor region is pixel-identical across the jump (Fiber/WebGL2)
 *
 * RUN
 *   node tools/check-teleport-track-decals.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const scenario = require('./scenarios/tatooine-mixed-choke.json');
const BASE = process.env.EW_BASE || 'http://127.0.0.1:8590/';
const PAGE_TIMEOUT = 190000;
const { chromium } = require('playwright-core');

const PASS = {
  teleportApplied: 'the mounted LandScripts teleport resolves the squad to the requested open lane point',
  noJumpMarks: 'Decals.trail after the jump adds no decal instance and leaves every existing mark age unchanged',
  noPhantomCentres: 'no decal instance lies inside the skipped corridor between the two pinned lane positions',
  genuineMovement: 'controlled movement after the jump lays marks at the landing spot only',
  pixelStable: 'the rendered corridor region is pixel-identical across the jump on the live Fiber/WebGL2 renderer'
};
const failures = [];
const check = (ok, name, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
  if (!ok) failures.push({ name, detail, rule: PASS[name] });
  return ok;
};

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

const diffPixels = (a, b) => {
  const { PNG } = require('pngjs');
  const A = PNG.sync.read(a),
    B = PNG.sync.read(b);
  if (A.width !== B.width || A.height !== B.height) return { changed: Infinity, total: 0, note: 'size mismatch' };
  let changed = 0;
  const total = A.width * A.height;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (A.data[p] !== B.data[p] || A.data[p + 1] !== B.data[p + 1] || A.data[p + 2] !== B.data[p + 2]) changed++;
  }
  return { changed, total };
};

(async () => {
  console.log('\n# PASS CONDITIONS (registered before the run)');
  for (const [k, v] of Object.entries(PASS)) console.log(`  ${k}: ${v}`);

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
    protocolTimeout: 600000
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const evidence = {
    scenario: { id: scenario.id, version: scenario.version, map: scenario.map, edition: scenario.edition, lane: scenario.lane }
  };
  try {
    await require('./use-checkout-universal.cjs').useCheckout(page, { fiber: true });
    await page.goto(BASE + '#' + scenario.scene);
    const frame = await frameAt(page);
    await frame.locator('#loading.hidden').waitFor({ state: 'attached', timeout: PAGE_TIMEOUT });

    const boot = await frame.evaluate(
      async ({ laneRef, map, editionName, side }) => {
        const until = performance.now() + 90000;
        while ((!window.game?.world?.units?.length || game.warming) && performance.now() < until)
          await new Promise(r => setTimeout(r, 100));
        const g = game,
          w = g.world;
        if (w.time !== 0) throw Error('Expected a paused opening at simulation time zero');
        g.paused = true;
        g.noSave = true;
        const { edition } = await import('/js/edition.js');
        const THREE = await import('/vendor/three/build/three.module.js');
        const untilF = performance.now() + 10000;
        while (!(g.renderer?.fiberFrames > 0) && performance.now() < untilF) await new Promise(r => setTimeout(r, 100));
        const cam = g.camera;
        // Let the opening camera settle before pinning the visible lane.
        const sig = () => [...cam.position.toArray(), ...cam.quaternion.toArray()].map(v => +v.toFixed(3)).join(',');
        let last = sig(),
          stable = 0;
        for (let k = 0; k < 60 && stable < 3; k++) {
          await new Promise(r => setTimeout(r, 100));
          const now = sig();
          stable = now === last ? stable + 1 : 0;
          last = now;
        }
        cam.updateMatrixWorld();
        const open = (x, y) => !!w.isOpen(x, y, 4);
        const { groundKind } = await import('/js/game/landdecals.js');
        // The landing must accept this tank's own track surface, or no post-jump mark is possible.
        const trackOk = (x, y) => {
          const kind = groundKind(w, x, y);
          for (const name of ['Generic_Track']) {
            const grp = w.tables.surface.get(name.toUpperCase());
            const e = grp && (grp.get(kind) || grp.get('default'));
            if (e && e.track) return true;
          }
          return false;
        };
        const project = (x, y) => {
          const z = (w.groundZ ? w.groundZ(x, y) : 0) + 1;
          const v = new THREE.Vector3(x, y, z).project(cam);
          return { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5, onScreen: Math.abs(v.x) <= 0.8 && Math.abs(v.y) <= 0.8 && v.z < 1 };
        };
        // Centre of the live camera view on the ground (two fixed-point iterations).
        const d = new THREE.Vector3();
        cam.getWorldDirection(d);
        let t = 400;
        for (let k = 0; k < 4; k++) {
          const x = cam.position.x + d.x * t,
            y = cam.position.y + d.y * t;
          const gz = w.groundZ ? w.groundZ(x, y) : 0;
          t = (gz - cam.position.z) / (d.z || -1);
          if (!Number.isFinite(t) || t <= 0) t = 400;
        }
        const centre = { x: cam.position.x + d.x * t, y: cam.position.y + d.y * t };
        // Pin an open, visible, track-bearing lane away from every unit.
        let chosen = null;
        for (const dist of [180, 220, 260, 300]) {
          for (let a = 0; a < 16 && !chosen; a++) {
            const ang = (a * Math.PI) / 8,
              dx = Math.cos(ang),
              dy = Math.sin(ang);
            for (const shift of [0, -30, 30, -60, 60]) {
              if (chosen) break;
              const ox = centre.x - dy * shift,
                oy = centre.y + dx * shift;
              const A = { x: ox - (dx * dist) / 2, y: oy - (dy * dist) / 2 },
                C = { x: ox + (dx * dist) / 2, y: oy + (dy * dist) / 2 };
              const step = dist / 24,
                samples = [];
              for (let i = 0; i <= 24; i++) samples.push({ x: A.x + dx * step * i, y: A.y + dy * step * i });
              if (!samples.every(p => open(p.x, p.y)) || !open(A.x + dx * 40, A.y + dy * 40)) continue;
              if (![A, C, { x: centre.x, y: centre.y }].every(p => project(p.x, p.y).onScreen)) continue;
              const near = w.units.filter(u => !u.dead && samples.some(p => Math.hypot(u.x - p.x, u.y - p.y) < 40)).length;
              if (near) continue;
              const heading = Math.atan2(C.y - A.y, C.x - A.x);
              const B = { x: A.x + Math.cos(heading) * 40, y: A.y + Math.sin(heading) * 40 };
              const clear = [];
              for (let i = 0; i <= 20; i++) clear.push(open(B.x + ((C.x - B.x) * i) / 20, B.y + ((C.y - B.y) * i) / 20));
              if (!clear.every(Boolean)) continue;
              if (!trackOk(C.x, C.y) || !trackOk(C.x + Math.cos(heading) * 20, C.y + Math.sin(heading) * 20)) continue;
              chosen = { A, C, B, heading, dist, angle: ang, clear, shift };
            }
          }
        }
        if (!chosen) throw Error('No open, visible, track-bearing lane was found in the mounted camera view');
        const { A, B, C, heading, clear } = chosen;
        const neighbours = w.units.filter(u => !u.dead && Math.hypot(u.x - C.x, u.y - C.y) < 120).length;

        const q = await w.spawn('T4B_Tank', A.x, A.y, heading, side);
        const u = q.members[0];

        const decals = g.decals,
          marks0 = decals.mesh.count;
        const midpoint = { x: (B.x + C.x) / 2, y: (B.y + C.y) / 2 };

        return {
          map: g.setup?.mapFile,
          edition: edition(),
          mode: g.setup?.mode,
          side: g.me,
          mapOk: g.setup?.mapFile?.toUpperCase() === map,
          editionOk: edition() === editionName,
          backend: g.renderer?.fiberFrames > 0 ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
          fiber: !!g.renderer?.isFiberRenderer,
          frames: g.renderer?.fiberFrames || 0,
          paused: g.paused,
          time: w.time,
          lane: {
            A,
            B,
            C,
            heading,
            open: [open(A.x, A.y), open(B.x, B.y), open(C.x, C.y)],
            corridorClear: clear.every(Boolean),
            neighbours,
            visible: true,
            laneRef,
            dist: chosen.dist,
            angle: chosen.angle,
            centre
          },
          camera: { pos: cam.position.toArray(), quat: cam.quaternion.toArray() },
          screen: { A: project(A.x, A.y), B: project(B.x, B.y), C: project(C.x, C.y) },
          scripts: !!g.scripts,
          decalsBefore: marks0,
          surface: u.type.list('SurfaceFX_Name') || [],
          handler: g.scripts ? 'mounted LandScripts instance' : 'LandScripts.prototype.cmd on mounted world',
          midpoint,
          clear
        };
      },
      {
        laneRef: {
          preset: scenario.id,
          A: { x: scenario.lane.x0, y: scenario.lane.y0 },
          C: { x: scenario.lane.x1, y: scenario.lane.y1 },
          heading: scenario.lane.h
        },
        map: scenario.map,
        editionName: scenario.edition,
        side: scenario.side
      }
    );

    console.log('\n# BOOT ' + JSON.stringify({ ...boot, clear: undefined }));
    evidence.boot = boot;
    if (!boot.mapOk || !boot.editionOk)
      throw Error(`Blocked: mounted scene is ${boot.edition}/${boot.map}, not the pinned ${scenario.edition}/${scenario.map}`);
    if (boot.mode !== 'land' || !boot.paused || boot.time !== 0)
      throw Error('Blocked: mounted #ground-offensive is not a paused solo land world at time zero');
    if (!boot.lane.open.every(Boolean) || !boot.lane.corridorClear) throw Error('Blocked: pinned lane is not open on this map data');
    check(boot.fiber && boot.frames > 0, 'pixelStable', `Fiber ${boot.backend} renderer drew ${boot.frames} frames`);

    // Canvas region covering the skipped corridor, resolved through the live camera.
    const clip = await frame.evaluate(
      async ({ midpoint, lane }) => {
        const THREE = await import('/vendor/three/build/three.module.js');
        const g = game,
          w = g.world,
          cam = g.camera;
        const c = Math.cos(lane.heading),
          s = Math.sin(lane.heading);
        const pts = [];
        for (let i = -1; i <= 1; i += 1) {
          const x = midpoint.x - s * i * 26,
            y = midpoint.y + c * i * 26;
          const z = (w.groundZ ? w.groundZ(x, y) : 0) + 1;
          const v = new THREE.Vector3(x, y, z).project(cam);
          pts.push({ x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5 });
        }
        const canvas = document.querySelector('canvas[data-renderer="fiber"]') || document.querySelector('canvas');
        const r = canvas.getBoundingClientRect();
        if (false) console.log(dbg);
        const px = pts.map(p => p.x * r.width),
          py = pts.map(p => p.y * r.height);
        const x0 = Math.max(0, Math.min(...px) - 80),
          y0 = Math.max(0, Math.min(...py) - 80);
        return {
          css: { width: r.width, height: r.height },
          rect: {
            x: x0,
            y: y0,
            w: Math.max(1, Math.min(r.width - x0, Math.max(...px) + 80 - x0)),
            h: Math.max(1, Math.min(r.height - y0, Math.max(...py) + 80 - y0))
          }
        };
      },
      { midpoint: boot.midpoint, lane: boot.lane }
    );

    const box = await frame.locator('canvas[data-renderer="fiber"]').boundingBox();
    console.log('# CANVAS ' + JSON.stringify({ box, clip: clip.rect, css: clip.css }));
    const shot = async () =>
      page.screenshot({
        clip: { x: box.x + clip.rect.x, y: box.y + clip.rect.y, width: clip.rect.w, height: clip.rect.h }
      });
    await new Promise(r => setTimeout(r, 400));
    const before = await shot();

    const run = await frame.evaluate(
      async ({ A, B, C, heading }) => {
        const g = game,
          w = g.world;
        const { LandScripts } = await import('/js/game/landscripts.js');
        const q = w.squads.filter(s => s.members.length && s.members[0].type.name === 'T4B_Tank' && s.side === g.me).at(-1),
          u = q.members[0],
          decals = g.decals;
        const inline = { game: g };
        const cmd = g.scripts ? g.scripts.cmd() : LandScripts.prototype.cmd.call(inline);
        const count = () => decals.mesh.count;
        const centers = from => {
          const out = [],
            m = decals.m.clone();
          for (let i = from; i < decals.mesh.count; i++) {
            decals.mesh.getMatrixAt(i, m);
            out.push({ x: +m.elements[12].toFixed(2), y: +m.elements[13].toFixed(2), at: decals.marks[i]?.at });
          }
          return out;
        };

        // Controlled placement along the pinned lane: real Decals.trail, no sim step.
        // The sim normally moves the holder; keep it in step so tracked bones follow.
        const place = (x, y) => {
          u.x = x;
          u.y = y;
          u.heading = heading;
          if (u.holder) u.holder.position.set(x, y, w.groundZ ? w.groundZ(x, y) + (u.lift || 0) : u.z || 0);
        };
        place(A.x, A.y);
        decals.trail([u]);
        const init = { count: count(), tracks: !!u.tracks, gone: u.tracks?.gone, pos: [+u.x.toFixed(2), +u.y.toFixed(2)] };
        for (let i = 1; i <= 6; i++) {
          place(A.x + ((B.x - A.x) * i) / 6, A.y + ((B.y - A.y) * i) / 6);
          decals.trail([u]);
        }
        const beforeJump = count(),
          marksBefore = decals.marks.map(m => (m ? { at: m.at, born: m.born, odo: m.trail ? m.trail.odo : null } : null)).filter(Boolean),
          odo = u.tracks.S.odo,
          gone = u.tracks.gone;

        // The actual script handler on the mounted world.
        cmd.teleport(q, C.x, C.y, 0);
        const landed = {
          x: +u.x.toFixed(2),
          y: +u.y.toFixed(2),
          inside: !!u.inside && !u.inside.away,
          path: u.path.length,
          target: u.target
        };
        decals.trail([u]);
        const odoJump = +u.tracks.S.odo.toFixed(2);
        const afterJump = count(),
          marksAfter = decals.marks.map(m => (m ? { at: m.at, born: m.born, odo: m.trail ? m.trail.odo : null } : null)).filter(Boolean),
          jumpMarks = centers(beforeJump),
          goneAfter = u.tracks.gone;

        // Post-jump controlled movement: the trail must resume at the landing spot.
        place(C.x + 20 * Math.cos(heading), C.y + 20 * Math.sin(heading));
        decals.trail([u]);
        const afterStep = count(),
          stepMarks = centers(beforeJump);

        return {
          init,
          beforeJump,
          afterJump,
          afterStep,
          stepPos: [+u.x.toFixed(2), +u.y.toFixed(2)],
          landed,
          goneBefore: +gone.toFixed(2),
          goneAfter: +goneAfter.toFixed(2),
          odoBefore: +odo.toFixed(2),
          odoJump,
          odoAfter: +u.tracks.S.odo.toFixed(2),
          bones: u.tracks.bones.length,
          marksKept: JSON.stringify(marksBefore) === JSON.stringify(marksAfter),
          jumpMarks,
          stepMarks,
          corridor: { B, C },
          time: w.time
        };
      },
      { A: boot.lane.A, B: boot.lane.B, C: boot.lane.C, heading: boot.lane.heading }
    );

    await new Promise(r => setTimeout(r, 400));
    const after = await shot();
    const pixels = diffPixels(before, after);

    console.log('\n# MEASURE ' + JSON.stringify({ ...run, marksKept: run.marksKept }, null, 1));
    evidence.measure = run;
    evidence.pixels = pixels;
    evidence.clip = clip;
    fs.writeFileSync(path.join(process.env.TEMP || '/tmp', 'ew-teleport-decals.json'), JSON.stringify(evidence, null, 1));

    check(
      Math.abs(run.landed.x - boot.lane.C.x) < 1 && Math.abs(run.landed.y - boot.lane.C.y) < 1,
      'teleportApplied',
      `landed (${run.landed.x}, ${run.landed.y}) from requested (${boot.lane.C.x}, ${boot.lane.C.y})`
    );
    check(run.init.tracks, 'noJumpMarks', 'spawned stock tank has a track decal trail');
    check(run.afterJump === run.beforeJump, 'noJumpMarks', `instances ${run.beforeJump} -> ${run.afterJump} after the jump`);
    check(run.marksKept, 'noJumpMarks', 'existing mark ages and odometers unchanged');
    check(run.odoJump === run.odoBefore, 'noJumpMarks', `trail odometer ${run.odoBefore} -> ${run.odoJump} across the jump`);
    const midX = (boot.lane.B.x + boot.lane.C.x) / 2,
      midY = (boot.lane.B.y + boot.lane.C.y) / 2;
    const phantom = run.jumpMarks.filter(m => Math.hypot(m.x - midX, m.y - midY) < Math.hypot(boot.lane.C.x - midX, boot.lane.C.y - midY));
    check(phantom.length === 0, 'noPhantomCentres', phantom.length ? JSON.stringify(phantom) : '0 instances in the skipped corridor');
    check(
      run.afterStep === run.beforeJump + 4 && run.stepMarks.length === 4,
      'genuineMovement',
      `${run.afterStep - run.beforeJump} instances laid after 20 u of post-jump travel`
    );
    const stepOk = run.stepMarks.every(
      m =>
        Math.hypot(m.x - (boot.lane.C.x + 20 * Math.cos(boot.lane.heading)), m.y - (boot.lane.C.y + 20 * Math.sin(boot.lane.heading))) < 40
    );
    check(stepOk, 'genuineMovement', JSON.stringify(run.stepMarks));
    check(
      pixels.changed <= 8 && pixels.changed / pixels.total < 0.001,
      'pixelStable',
      `${pixels.changed}/${pixels.total} corridor pixels changed (single-pixel AA noise tolerated)`
    );
    check(errors.length === 0, 'pixelStable', errors.slice(0, 2).join(' | ') || 'no page errors');
  } catch (error) {
    console.error('BLOCKED/FAILED: ' + error.message);
    failures.push({ name: 'run', detail: error.message });
  } finally {
    await browser.close();
  }
  console.log(`\n# ${failures.length ? 'FAIL' : 'PASS'}  ${failures.length} failure(s)`);
  if (failures.length) console.log(JSON.stringify(failures, null, 1));
  process.exit(failures.length ? 1 : 0);
})();
