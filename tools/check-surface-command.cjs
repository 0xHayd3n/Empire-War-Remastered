// Disposable campaign in the mounted Universal window; no archive pixels leave the install.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: process.env.SURFACE_MOTION ? 'no-preference' : 'reduce'
      }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(60000);
    if (process.env.SURFACE_GL) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    await f.getByRole('button', { name: 'System menu' }).click();
    await f.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = f.getByRole('dialog', { name: 'Settings', exact: true });
    for (const name of ['Gameplay', 'UI Layout', 'Galaxy Map']) await settings.getByRole('tab', { name, exact: true }).click();
    const appearance = settings.getByRole('combobox', { name: 'Planet view', exact: true });
    assert.equal(await appearance.inputValue(), 'surface');
    const display = settings.getByRole('combobox', {name:'Ground placement display'});
    assert.equal(await display.inputValue(),'tablet');
    const print = settings.getByRole('combobox', {name:'New hologram maps'});
    assert.equal(await print.inputValue(),'relief');
    await print.selectOption('photo'); // Exercise the optional full photographic exposure in this check.
    // The isolated launcher has no prepared portrait library. Test live baking without it.
    await settings.getByRole('combobox', { name: 'Roster portraits', exact: true }).selectOption('live');
    await display.selectOption('terrain'); await display.selectOption('tablet');
    await appearance.selectOption('organizer');
    await settings.getByRole('button', { name: 'Back', exact: true }).click();
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    const board = f.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && game.view, null, { timeout: 150000 });
    const zoom = await frame.evaluate(() => {
      game.storyDialog?.close();
      game.userPaused = game.paused = true;
      const p = game.galaxy.planets.find(
        p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map')
      );
      game.zoomIn(p.index);
      return performance.now();
    });
    const root = f.getByRole('region', { name: 'Surface command' });
    await f.locator('.planet-overview .overview-art').waitFor();
    assert(await root.isHidden());
    assert(await frame.evaluate(() => !game.surfaceCommand.field));
    await frame.evaluate(async () => (await import('/js/game/viewpreferences.js')).setViewOption('planetView', 'surface'));
    await root.waitFor({ state: 'visible' });
    await frame.waitForFunction(() => game.surfaceCommand.active && !!game.surfaceCommand.field?.relief.mesh);
    console.log('First relief frame (cold, ms):', await frame.evaluate(t => Math.round(performance.now() - t), zoom));
    await frame.waitForFunction(() => [...game.surfaceCommand.field.figures.values()].some(x => x.measure));
    console.log('Renderer:', await frame.evaluate(() => game.renderer.constructor.name));
    const shot = async tag => {
      await frame.evaluate(
        () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))))
      );
      return page.screenshot({ path: join(tmpdir(), `surface-command-${process.env.SURFACE_GL ? 'gl-' : ''}${tag}.png`) });
    };
    async function checkRim() {
      assert(
        await frame.evaluate(() => {
          const f = game.surfaceCommand.field,
            g = f.globe.plate.geometry,
            a = g.attributes.position,
            b = f.relief.mesh.geometry.attributes.position;
          return a.count === b.count && a.array.every((v, i) => Math.abs(v - b.array[i]) < 0.001) && !f.horizon;
        }),
        'editing print uses the unextended, unchanged TED coordinates'
      );
    }
    async function checkPanelLinks() {
      assert(await frame.evaluate(async () => {
        const {orbitRadius} = await import('/js/game/surface-orbit.js'), s=game.surfaceCommand,
          svg=s.frameUI.leaders.root, rect=svg.getBoundingClientRect(), r=orbitRadius(innerWidth,innerHeight);
        return rect.width===innerWidth && rect.height===innerHeight && getComputedStyle(svg).visibility==='visible' &&
          getComputedStyle(s.root).backgroundImage==='none' && getComputedStyle(s.root).backgroundColor==='rgba(0, 0, 0, 0)' &&
          getComputedStyle(s.frameUI.owner,'::before').backgroundImage==='none' && getComputedStyle(s.dossier.well).maskImage==='none' &&
          [...s.root.querySelectorAll('.sc-fleet,.sd-summary,.sd-section')].every(node=>{const cs=getComputedStyle(node);return cs.borderImageSource==='none'&&cs.borderTopStyle==='none'&&cs.backgroundColor==='rgba(0, 0, 0, 0)'&&cs.backgroundImage==='none';}) &&
          [...svg.querySelectorAll('g')].every(g=>{const source=g.dataset.source, node=source.startsWith('fleet-')?s.fleets.panes.get(Number(source.slice(6))).heading:source==='details'?s.name:s.dossier.sections.querySelector(`[data-field="${source}"] .sd-heading`), p=g.querySelector('path');
            if(!p?.getTotalLength()||!node)return false;const box=node.getBoundingClientRect(),start=p.getPointAtLength(0),end=p.getPointAtLength(p.getTotalLength());
            const text=document.createRange();text.selectNodeContents(node);
            const bounds=text.getClientRects(),outer=source.startsWith('fleet-')?Math.min(...Array.from(bounds,b=>b.left)):Math.max(...Array.from(bounds,b=>b.right));
            return Math.abs(start.x-outer)<1 && Math.abs(box.top-5-start.y)<1 && Math.abs(Math.hypot(end.x-innerWidth/2,end.y-innerHeight/2)-r)<1;}) &&
          [0,1,2].every(i=>svg.querySelector(`[data-source="fleet-${i}"]`));
      }),'no preview gradients; visible links span the actual title to its outer text edge and terminate on the planet rim');
    }
    async function checkPatrol() {
      const result = await frame.evaluate(async () => {
        const s=game.surfaceCommand, f=s.field, a=s.air, eye=f.panorama,
          { orbitRadius }=await import('/js/game/surface-orbit.js'), radius=orbitRadius(innerWidth,innerHeight), saved=a.phase;
        const poses=new Set();let inSector=true;
        try {
          for(let step=0;step<=32;step++){
            a.phase=step*Math.PI/16;
            a.render({render(scene){scene.updateMatrixWorld(true);}},eye,f.globe.body.position,f.globe.radius);
            for(const ship of a.scene.children){const c=ship.position.clone().setFromMatrixPosition(ship.matrixWorld).project(eye),
              x=c.x*innerWidth/(2*radius), y=c.y*innerHeight/(2*radius), angle=Math.atan2(y,x)*180/Math.PI;
              poses.add(`${x.toFixed(3)},${y.toFixed(3)}`);inSector&&=angle>=112&&angle<=152&&Math.hypot(x,y)>1.03&&Math.hypot(x,y)<1.35;}
          }
        }finally{a.phase=saved;a.render({render(scene){scene.updateMatrixWorld(true);}},eye,f.globe.body.position,f.globe.radius);}
        const cards=[...s.fleets.root.querySelectorAll('.sc-card')];
        return {inSector,moved:poses.size>a.scene.children.length,cards:cards.map(b=>({tip:b.dataset.swrTip,label:b.getAttribute('aria-label'),text:b.innerText}))};
      });
      assert(result.inSector && result.moved, 'mounted ships patrol only the upper-left sector');
      assert(result.cards.length && result.cards.every(b=>b.tip&&b.label&&!/[a-z]/i.test(b.text)),
        `fleet cards need accessible names without captions: ${JSON.stringify(result.cards)}`);
    }
    async function checkLimb() {
      const heights = await frame.evaluate(async () => {
        const T = await import('three'),
          f = game.surfaceCommand.field,
          ray = new T.Raycaster(),
          p = new T.Vector2(),
          probes = [];
        f.globe.body.traverseVisible(m => {
          if (!m.isMesh || m.material.transparent) return;
          const probe = new T.Mesh(m.geometry, m.material);
          probe.matrixWorld.copy(m.matrixWorld);
          probes.push(probe);
        });
        return [-0.82, 0, 0.82].map(x => {
          let lo = -0.75,
            hi = 0.98;
          for (let i = 0; i < 10; i++) {
            const mid = (lo + hi) / 2;
            ray.setFromCamera(p.set(x, mid), f.camera);
            if (ray.intersectObjects(probes, false).length) lo = mid;
            else hi = mid;
          }
          return lo;
        });
      });
      console.log('Projected limb heights:', heights.map(x => x.toFixed(2)).join(' / '));
      assert(heights[1] < 0.88 && heights[1] > -0.65, 'planet and space both visible');
      assert(heights[1] - (heights[0] + heights[2]) / 2 > 0.04, 'round limb rises above its flanks, not a flat horizon');
    }
    const mid = { x: 720, y: 430 };
    const wheel = async dy => {
      await page.mouse.move(mid.x, mid.y);
      await page.mouse.wheel(0, dy);
    };
    await frame.waitForFunction(() => game.surfaceCommand.field?.camera.isPerspectiveCamera);
    // Patrols are intentionally absent in Clean. Exercise their actual Full-mode appearance.
    await frame.evaluate(async () => (await import('/js/game/viewpreferences.js')).setViewOption('galaxyAnnotations', 'full'));
    await frame.waitForFunction(() => game.surfaceCommand.air.scene.children.some(x => x.visible));
    await frame.waitForFunction(() => game.surfaceCommand.field.exposures === 1);
    await frame.waitForFunction(() => {
      const slots = [...document.querySelectorAll('.sc-roster button[data-empty="false"]')];
      return slots.length > 0 && slots.every(b => b.querySelector('.surface-portrait')?.naturalWidth > 0);
    });
    assert(
      await frame.evaluate(() => {
        const imgs = [...document.querySelectorAll('.sc-roster .surface-portrait')],
          cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        return (
          imgs.every(i => {
            const c = cv.getContext('2d');
            c.clearRect(0, 0, 128, 128);
            c.drawImage(i, 0, 0, 128, 128);
            const d = c.getImageData(0, 0, 128, 128).data;
            let lit = 0;
            for (let j = 3; j < d.length; j += 4) if (d[j] > 10) lit++;
            return lit > 100 && lit < 15500;
          }) && new Set(imgs.map(i => i.src)).size < imgs.length
        );
      }),
      'nonblank transparent stills, reused for matching companies'
    );
    if (!process.env.SURFACE_MOTION) {
      await frame.waitForFunction(() => game.surfaceCommand.field.frozen?.isConnected);
      assert(
        await frame.evaluate(
          () => getComputedStyle(game.surfaceCommand.field.frozen).transform === getComputedStyle(game.renderer.domElement).transform
        ),
        'still overview preserves backend presentation orientation'
      );
    } else {
      const start = await frame.evaluate(() => game.surfaceCommand.field.globe.body.rotation.z);
      await frame.waitForFunction(z => game.surfaceCommand.field.globe.body.rotation.z > z + 0.003, start);
    }
    await frame.waitForFunction(() => document.querySelector('.sd-globe')?.naturalWidth > 0);
    assert(
      await root
        .locator('.sd-row')
        .filter({ hasText: /Weather/ })
        .count()
    );
    await shot('desktop');
    await checkPatrol();
    await checkPanelLinks();
    assert(await root.locator('.sc-orbit-leaders [data-source="history"] path').isVisible());
    assert(await root.locator('.sd-section[data-field="buildings"] .sd-para').count()>0);
    await checkLimb();
    const roster = root.getByRole('region', { name: 'Planet slots' }),
      enter = root.getByRole('button', { name: 'Enter ground placement' }),
      dock = root.getByRole('region', { name: 'Planet production' }),
      cardPanel = root.locator('.sc-brief'),
      dismiss = () => root.click({ position: { x: 4, y: Math.round(360) } }),
      options = dock.getByRole('group', { name: 'Build options' }),
      confirm = dock.locator('.sc-confirm');
    const briefBounds = await cardPanel.boundingBox();
    assert(briefBounds.x > 720 && Math.abs(briefBounds.y + briefBounds.height / 2 - 450) < 3, 'floating report stack centered on the right');
    const fleetBoxes = await root.locator('.sc-fleet').evaluateAll(ns => ns.map(n => n.getBoundingClientRect().toJSON()));
    assert(
      fleetBoxes.length === 3 && fleetBoxes.every((r, i) => r.right < 720 && (!i || r.top > fleetBoxes[i - 1].bottom)),
      'three ordered left manifests'
    );
    assert(await root.locator('.sc-owner strong').innerText());
    assert(await root.locator('.sc-title').innerText());assert.equal(await root.locator('.sc-head').innerText().then(x=>x.trim().toLowerCase()),'planet details');
    assert(
      await frame.evaluate(() => {
        const s = game.surfaceCommand,
          f = s.field,
          r = s.cue.getBoundingClientRect(),
          pt = f.globe.portalAnchor.clone().project(f.panorama);
        return (
          Math.abs(((pt.x + 1) * innerWidth) / 2 - Number(s.frameUI.connector.lastElementChild.getAttribute('cx'))) < 2 &&
          Math.abs(((1 - pt.y) * innerHeight) / 2 - Number(s.frameUI.connector.lastElementChild.getAttribute('cy'))) < 2 &&
          r.top >= s.fleets.root.getBoundingClientRect().bottom &&
          r.width < innerHeight * 0.24 &&
          !f.globe.plate.visible &&
          s.frameUI.lens.dataset.ready === 'true' &&
          s.frameUI.source === f.globe.material.map.image
        );
      }),
      'docked optic and chevrons point back to the real map anchor'
    );
    assert(await options.isHidden());
    assert.equal(await root.getByRole('button', { name: /more info/i }).count(), 0);
    assert(
      await frame.evaluate(async () => {
        const s = game.surfaceCommand,
          db = (await import('/js/gamedata.js')).db,
          h = db.text.get(s.planet.type.str('Describe_History').toUpperCase());
        return !!h && s.dossier.root.textContent.includes(h.replace(/\\n|\s+/g, ' ').trim());
      }),
      'full mounted planet history is inline'
    );
    assert(
      await root
        .locator('.sc-fleet')
        .first()
        .evaluate(n => getComputedStyle(n).transform==='none')
    );
    await roster.waitFor();
    await roster.locator('[data-site-key][data-empty="true"]').first().click();
    assert(await dock.getByRole('heading', { name: 'Build structures', exact: true }).isVisible());
    assert(await root.locator('.sc-planet-face').isHidden());
    assert.equal(await dock.locator('select, button[aria-label="Back to planet details"]').count(), 0);
    await root.press('Escape');
    assert(
      await roster
        .locator('[data-site-key][data-empty="true"]')
        .first()
        .evaluate(b => document.activeElement === b),
      'Escape restores focus to the slot'
    );
    assert.equal(await root.getByRole('button', { name: /^(Ground view|Fleet organizer|Galaxy map|Zoom in|Zoom out)$/ }).count(), 0);
    assert.equal(await enter.locator('i').count(), 3);
    assert(await roster.isVisible());
    const unitRects = await roster.locator('[data-unit-slot]').evaluateAll(ns => ns.map(n => n.getBoundingClientRect().toJSON()));
    assert.equal(unitRects[0].y, unitRects[4].y);
    assert(unitRects[5].y > unitRects[0].y);
    assert(
      (await roster.locator('[data-site-key]').first().boundingBox()).y >= unitRects[9].bottom,
      'five by two companies above buildings'
    );
    const center = await roster.boundingBox();
    assert(Math.abs(center.x + center.width / 2 - 720) < 2);
    const emptyStyles = await roster
      .locator('[data-unit-slot][data-empty="true"]')
      .first()
      .evaluate(n => getComputedStyle(n, '::before').transform);
    assert(emptyStyles.startsWith('matrix3d'), 'pad floor has perspective independent of portrait');
    assert.equal(await root.locator('.sc-pin:visible,.sc-callouts span:visible').count(), 0);
    assert.equal(await root.getByRole('button', { name: 'Production', exact: true }).count(), 0);
    assert.equal(
      await roster.locator('[data-unit-slot]').count(),
      await frame.evaluate(async () => (await import('/js/gamedata.js')).db.constants.num('Max_Ground_Forces_On_Planet', 10))
    );
    await wheel(-1);
    await frame.waitForFunction(() => game.surfaceCommand.zoomTarget === 1 && game.surfaceCommand.field.camera.isOrthographicCamera);
    const clear = await frame.evaluate(() => {
      const s = game.surfaceCommand;
      for (let x = innerWidth * 0.4; x < innerWidth * 0.58; x += 8)
        for (let y = innerHeight * 0.27; y < innerHeight * 0.55; y += 9) if (document.elementFromPoint(x, y) === s.root) return { x, y };
    });
    assert(clear, 'exposed terrain for left-drag');
    await page.mouse.move(clear.x, clear.y);
    await page.mouse.down();
    await page.mouse.move(clear.x + 37, clear.y + 18, { steps: 3 });
    await page.mouse.up();
    assert(
      await frame.evaluate(() => game.surfaceCommand.field.panX < 0 && game.surfaceCommand.field.panY > 0 && !game.surfaceCommand.drag),
      'empty terrain pans without taking a unit'
    );
    await wheel(1);
    await roster.waitFor();
    await enter.click();
    await frame.waitForFunction(() => game.surfaceCommand.field.camera.isOrthographicCamera);
    await shot('ground');
    await wheel(-100);
    await frame.waitForFunction(() => game.surfaceCommand.field.plan.zoom > 1.06);
    await root.press('PageDown');
    await roster.waitFor();
    await roster.locator('[data-unit-slot][data-empty="false"]').first().click();
    assert(await frame.evaluate(()=>!game.surfaceCommand.zoomTarget && !!game.surfaceCommand.selection));
    await enter.click();
    await frame.waitForFunction(() => game.surfaceCommand.field.camera.isOrthographicCamera);
    async function labels() {
      const rects = await root
        .locator('.sc-callouts span')
        .evaluateAll(ns => ns.filter(n => getComputedStyle(n).visibility !== 'hidden').map(n => n.getBoundingClientRect().toJSON()));
      assert(rects.length > 0);
      assert(
        rects.every((a, i) =>
          rects.every(
            (b, j) => i === j || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
          )
        ),
        'visible callouts do not overlap'
      );
      assert.equal(
        await root
          .locator('.sc-leaders line')
          .evaluateAll(ls => ls.filter(l => getComputedStyle(l).display !== 'none' && l.getTotalLength() > 0).length),
        rects.length
      );
    }
    await labels();
    const source = await frame.evaluate(() => game.surfaceCommand.rows.find(r => r.kind === 'building' && r.record && !r.site.fixed)?.key);
    assert(source, 'a movable mounted structure');
    const pin = key => root.locator(`[data-key="${key}"]`);
    const displayAs = style => frame.evaluate(async style => (await import('/js/game/viewpreferences.js')).setViewOption('groundDisplay',style),style);
    await frame.waitForFunction(()=>game.surfaceCommand.field.tablet?.mesh.visible && game.surfaceCommand.brief.hidden);
    assert(await root.locator('.sc-fleets').isVisible());
    assert(await frame.evaluate(()=>{const s=game.surfaceCommand,f=s.field;return !s.insets.right && f.globe.material.map===f.globe.projection && !f.globe.body.visible && document.activeElement?.closest('.sc-brief')==null;}));
    // The legacy surface still has its real linked construction panels; switching
    // the instrument live must not move a building or replace its controls.
    const pinsBefore=await frame.evaluate(()=>game.surfaceCommand.field.pads.map(p=>[p.id,...p.pos]));
    await displayAs('rectangular');
    await frame.waitForFunction(()=>{const f=game.surfaceCommand.field;return f.tablet?.mesh.name==='surface-tablet-housing' && f.tablet.mesh.visible && !f.tablet.margin && f.optics.surface.uniforms.ring.value.z===0;});
    assert.deepEqual(await frame.evaluate(()=>game.surfaceCommand.field.pads.map(p=>[p.id,...p.pos])),pinsBefore);
    await displayAs('terrain'); await dock.waitFor();
    await frame.waitForFunction(()=>!game.surfaceCommand.field.tablet.mesh.visible && game.surfaceCommand.field.globe.body.visible);
    const capacity = await frame.evaluate(() => {
      const s = game.surfaceCommand;
      return Math.min(game.overview.structures.length, s.planet.structureSlots ?? s.planet.type.num('Special_Structures_Land', 3));
    });
    assert.equal(await dock.locator('[data-site-key]').count(), capacity, 'strategic slot count, not total tactical locations');
    const emptyTile = dock.locator('[data-site-key][data-empty="true"]:enabled').first();
    await emptyTile.hover();
    assert(
      await pin(await emptyTile.getAttribute('data-site-key')).evaluate(
        b => b.dataset.empty === 'true' && b.classList.contains('sc-linked')
      )
    );
    const site = dock.locator(`[data-site-key="${source}"]`);
    await site.hover();
    assert(await pin(source).evaluate(b => b.classList.contains('sc-linked')), 'site card highlights the matching TED marker');
    await site.focus();
    assert(await pin(source).evaluate(b => b.classList.contains('sc-linked')));
    await displayAs('tablet'); await cardPanel.waitFor({state:'hidden'});
    await frame.waitForFunction(()=>game.surfaceCommand.field.tablet?.margin?.parent?.visible && game.surfaceCommand.field.tablet.mesh.name==='circular-holotable-drum');
    assert.deepEqual(await frame.evaluate(()=>game.surfaceCommand.field.pads.map(p=>[p.id,...p.pos])),pinsBefore);
    assert.equal(await root.locator('.sc-pin[data-kind="fleet"]').count(), 0);
    assert(await frame.evaluate(() => [...game.surfaceCommand.field.figures.keys()].every(k => !k.startsWith('fleet:'))));
    assert((await root.locator('.sc-pin[data-empty="true"][data-kind="unit"]:visible').count()) > 0);
    assert((await root.locator('.sc-pin[data-empty="true"][data-kind="building"]:visible').count()) > 0);
    assert((await root.locator('.sc-pin[data-kind="capture"]:visible').count()) > 0);
    await pin(source).press('Enter');
    const to = await frame.evaluate(
      () => game.surfaceCommand.rows.find(r => r.kind === 'building' && !r.record && game.surfaceCommand.accepts(r)).key
    );
    await root.getByLabel('Move to destination').selectOption(to);
    assert(
      await frame.evaluate(to => {
        const r = game.surfaceCommand.byKey.get(to);
        return r.record?.markerId === r.marker.id;
      }, to),
      'building marker persisted'
    );
    // Move it back with a real pointer drop at the authored marker.
    const at = await pin(to).boundingBox();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + 10, at.y + at.height / 2, { steps: 3 });
    await pin(source).waitFor({ state: 'visible' });
    await pin(source).hover();
    await page.mouse.up();
    assert(await frame.evaluate(key => !!game.surfaceCommand.byKey.get(key).record, source), 'pointer drop relocated the structure');
    const [unit, squadmate] = await frame.evaluate(() => {
      const rows = game.surfaceCommand.rows.filter(r => r.kind === 'unit' && r.record);
      const first = rows.find(r => rows.some(x => x !== r && x.record.type === r.record.type));
      return [first.key, rows.find(x => x !== first && x.record.type === first.record.type).key];
    });
    for (const key of [unit, squadmate]) {
      await pin(key).press('Enter');
      await root.locator('[data-fleet-target="fleet:2"]').press('Enter');
    }
    assert(await frame.evaluate(() => game.surfaceCommand.byKey.get('fleet:2').units.some(u => u.carries)), 'company embarked');
    const cargo = root.getByRole('region', { name: 'Fleet 03', exact: true }).locator('.sc-card').first();
    // Pick up a company from its always-visible fleet box, not from a ship modal.
    assert((await cargo.getAttribute('aria-label')).includes('2 in Fleet 03'), 'both companies share a stack');
    await root.press('PageDown');
    await roster.waitFor();
    // For a tactical-marker landing, enter the map deliberately before dragging.
    // check-orbit-orders covers the equivalent strategic landing without this step.
    await enter.click();
    await frame.waitForFunction(()=>game.surfaceCommand.ground);
    const card = await cargo.boundingBox();
    await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
    await page.mouse.down();
    await page.mouse.move(card.x + card.width / 2, card.y + card.height + 12, { steps: 4 });
    await pin(unit).waitFor({ state: 'visible' });
    await frame.waitForFunction(() => game.surfaceCommand.field.camera.isOrthographicCamera);
    await shot('deployment');
    await checkRim();
    await pin(unit).hover();
    await page.mouse.up();
    assert(
      await frame.evaluate(k => {
        const r = game.surfaceCommand.byKey.get(k);
        return r.record?.markerId === r.marker.id;
      }, unit),
      'company landed on the selected pad'
    );
    assert((await cargo.getAttribute('aria-label')).includes('1 in Fleet 03'), 'only one member left the fleet');
    await root.getByRole('region', { name: 'Fleet 01', exact: true }).locator('.sc-card').first().press('Enter');
    assert.equal(await root.locator('.sc-pin[data-kind="unit"][data-target="true"]').count(), 0, 'space-only units cannot land');
    await root.getByRole('button', { name: 'Clear selection' }).click();
    await root.press('PageDown');
    await roster.waitFor();
    await roster.locator('[data-unit-slot][data-empty="true"]').first().click();
    assert(await dock.getByRole('heading', { name: 'Build units', exact: true }).isVisible());
    const train = options.locator('[data-build][data-blocked="false"]').last();
    await train.click();
    assert(await frame.evaluate(() => !game.surfaceCommand.planet.production.ground.length), 'browsing does not spend credits');
    assert(await dock.locator('.sc-description').innerText());
    await confirm.click();
    assert(await frame.evaluate(() => game.surfaceCommand.planet.production.ground.length === 1), 'unit queued from the production panel');
    await dock
      .getByRole('button', { name: /^Cancel / })
      .first()
      .click();
    await frame.evaluate(() => {
      const p = game.surfaceCommand.planet;
      p.structureSlots = p.groundStructures.length + 1;
    }); // one remaining slot in this disposable campaign
    await dismiss();
    assert(await root.locator('.sc-planet-face').isVisible());
    await roster.locator('[data-site-key][data-empty="true"]').first().click();
    const shop = dock;
    const choice = options.locator('[data-build][data-blocked="false"]').first(),
      type = await choice.getAttribute('data-build');
    await choice.click();
    await shot('build-preview');
    await confirm.click();
    assert.equal(await options.locator('[data-build][data-blocked="false"]').count(), 0, 'pending construction reserves the last slot');
    await shop
      .getByRole('button', { name: /^Cancel / })
      .last()
      .click();
    assert(await frame.evaluate(() => !game.surfaceCommand.planet.production.ground.length), 'real ground queue cancellation');
    await choice.click();
    await confirm.click();
    await shot('construction');
    const completed = await frame.evaluate(async name => {
      const p = game.surfaceCommand.planet,
        job = p.production.ground[0];
      if (job?.type.name !== name) return false;
      const { stepProduction } = await import('/js/game/galacticproduction.js');
      return stepProduction(game.galaxy, job.left + 1).some(c => c.type === job.type && p.groundStructures.includes(c.record));
    }, type);
    assert(completed, 'queued building completed into the campaign');
    await frame.waitForFunction(n => game.surfaceCommand.rows.some(r => r.kind === 'building' && r.record?.type.name === n), type);
    async function checkGrid() {
      assert(
        await options.evaluate(list => {
          const area = list.closest('.sc-brief'),
            box = area.getBoundingClientRect(),
            preview = area.querySelector('.sc-item-detail').getBoundingClientRect();
          return (
            list.querySelectorAll('button').length > 0 &&
            area.scrollHeight <= area.clientHeight + 1 &&
            list.scrollWidth <= list.clientWidth + 1 &&
            [...list.querySelectorAll('button')].every(b => {
              const r = b.getBoundingClientRect();
              return (
                r.top >= preview.bottom &&
                r.bottom <= box.bottom &&
                r.left >= box.left &&
                r.right <= box.right &&
                /^\$[\d,.]+$/.test(b.textContent) &&
                b.getAttribute('aria-label')?.startsWith('Preview ')
              );
            })
          );
        }),
        'all priced tiles fit below the preview without scrolling'
      );
    }
    await roster.locator('[data-unit-slot][data-empty="true"]').first().click();
    await checkGrid();
    await page.setViewportSize({ width: 390, height: 844 });
    await checkGrid();
    await shot('phone-build');
    await dismiss();
    await frame.waitForFunction(() => game.surfaceCommand.field.blend === 0);
    await shot('phone-overview');
    await checkPatrol();
    await checkPanelLinks();
    await enter.click();
    await frame.waitForFunction(() => game.surfaceCommand.field.camera.isOrthographicCamera);
    await shot('phone');
    assert.equal(await frame.evaluate(() => game.surfaceCommand.field.exposures), 1, 'resize and orders reuse the same exposure');
    await labels();
    await checkRim();
    // Native touch capture transfers from the small card to the scene; the synthetic click after release must not issue another order.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const pinch = async (from, to) => {
      const points = d => [
        { id: 1, x: 165 - d, y: 480 },
        { id: 2, x: 165 + d, y: 480 }
      ];
      for (const [type, d] of [
        ['touchStart', from],
        ['touchMove', to],
        ['touchEnd', 0]
      ])
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? points(d) : [] });
    };
    await pinch(120, 45);
    await frame.waitForFunction(() => game.surfaceCommand.zoomTarget === 0 && !game.surfaceCommand.ground);
    await pinch(45, 120);
    await frame.waitForFunction(() => game.surfaceCommand.ground);
    const box = await cargo.boundingBox(),
      cx = box.x + box.width * 0.5,
      cy = box.y + box.height * 0.5;
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', cx, cy);
    await touch('touchMove', cx, cy + 18);
    await pin(squadmate).waitFor({ state: 'visible' });
    await frame.waitForFunction(() => game.surfaceCommand.drag?.moving);
    const spot = await pin(squadmate).boundingBox();
    await touch('touchMove', spot.x + spot.width / 2, spot.y + spot.height / 2);
    await touch('touchEnd');
    await frame.waitForFunction(k => !!game.surfaceCommand.byKey.get(k)?.record, squadmate);
    await cdp.detach();
    assert(await root.evaluate(n => n.scrollWidth <= innerWidth), 'no horizontal overflow');
    await root.press('PageDown');
    await roster.waitFor();
    await root.press('PageDown');
    await frame.waitForFunction(() => game.view.planet === -1 && !game.surfaceCommand.active);
    await frame.evaluate(() => {
      const p = game.galaxy.planets.find(p => p.owner !== game.me && !p.background && game.galaxy.visibility.planets[p.index].discovered);
      game.zoomIn(p.index);
    });
    await root.waitFor();
    await frame.waitForFunction(() => game.view.zoom === 1 && game.surfaceCommand.active && !game.surfaceCommand.own);
    assert(
      (await roster.isHidden()) && (await dock.isHidden()),
      'foreign planet gets a command view, not private garrison or production controls'
    );
    // A second paint, environment and set of pads, using the actual mounted planet.
    await page.setViewportSize({ width: 1440, height: 900 });
    await frame.evaluate(() => {
      const p = game.galaxy.planets.find(p => p.owner === game.me && /geonosis/i.test(p.name));
      if (!p) throw Error('Expected Geonosis in this campaign');
      game.zoomIn(p.index);
    });
    await frame.waitForFunction(
      () =>
        game.surfaceCommand.active &&
        game.surfaceCommand.planet.name.toLowerCase().includes('geonosis') &&
        !!game.surfaceCommand.field?.relief.mesh
    );
    await frame.waitForFunction(() => game.surfaceCommand.field.exposures === 1);
    await shot('geonosis');
    await checkLimb();
    await enter.click();
    await frame.waitForFunction(() => game.surfaceCommand.field.camera.isOrthographicCamera);
    await checkRim();
    // A mod can supply heights without stock pad types or usable layer images. Keep its
    // terrain, centre on the field itself, and never create a deployment destination.
    assert(
      await frame.evaluate(async () => {
        const { loadMap } = await import('/js/ted.js'),
          { buildSurfaceField } = await import('/js/game/surface-scene.js');
        const map = await loadMap(game.surfaceCommand.planet.type.str('Land_Tactical_Map'));
        const field = await buildSurfaceField({ ...map, objects: [], terrain: { ...map.terrain, layers: [] } }, () => true);
        try {
          field.frame([], null, null);
          return (
            !field.pads.length &&
            !field.captures.length &&
            field.relief.mesh.userData.surfaceRelief.textures === 0 &&
            field.camera.projectionMatrix.elements.every(Number.isFinite)
          );
        } finally {
          field.dispose();
        }
      }),
      'untextured, markerless land TED remains viewable'
    );
    // Exercise an unavailable exact map without touching the installed archives.
    const missing = await frame.evaluate(() =>
      game.galaxy.planets
        .find(p => p.owner === game.me && p !== game.surfaceCommand.planet && !/alzoc/i.test(p.name) && p.type.str('Land_Tactical_Map'))
        .type.str('Land_Tactical_Map')
    );
    await page.route(
      url =>
        decodeURIComponent(url.pathname)
          .toLowerCase()
          .endsWith('/' + missing.toLowerCase()),
      route => route.fulfill({ status: 404, body: '' })
    );
    await frame.evaluate(
      file => game.zoomIn(game.galaxy.planets.find(p => p.owner === game.me && p.type.str('Land_Tactical_Map') === file).index),
      missing
    );
    await frame.waitForFunction(() => game.surfaceCommand.failed && game.surfaceCommand.active && !game.surfaceCommand.build.root.hidden);
    assert.equal(await root.locator('.sc-pin').count(), 0, 'missing map must not invent targets');
    assert.equal(await root.getByRole('button', { name: 'Production', exact: true }).count(), 0);
    assert.equal(await root.locator('.sc-fleet').count(), 3);
    await roster.waitFor();
    await roster.locator('[data-unit-slot][data-empty="true"]').first().click();
    assert(await dock.getByRole('heading', { name: 'Build units', exact: true }).isVisible());
    await dismiss();
    await shot('mapless');
    // Exercise orbital-only campaign data without modifying mounted XML.
    await frame.evaluate(() => {
      const p = game.galaxy.planets.find(p => p.owner === game.me && p !== game.surfaceCommand.planet && !p.background),
        t = Object.create(p.type);
      t.bool = (k, d) => (k === 'Planet_Surface_Accessible' ? false : Object.getPrototypeOf(t).bool(k, d));
      p.type = t;
      game.zoomIn(p.index);
    });
    await frame.waitForFunction(
      () => game.surfaceCommand.active && !game.surfaceCommand.landAccess && !game.surfaceCommand.build.root.hidden
    );
    await roster.getByRole('button', { name: 'Ships', exact: true }).click();
    assert.equal(await frame.evaluate(() => game.surfaceCommand.build.domain), 'space');
    assert.equal(await root.locator('.sc-pin').count(), 0);
    assert(await roster.locator('.sc-garrison').isHidden());
    await roster.getByRole('button', { name: 'Orbital structures', exact: true }).click();
    assert(await dock.getByRole('heading', { name: 'Build structures', exact: true }).isVisible());
    const foreign = await frame.evaluate(() => {
      const p = game.galaxy.planets.find(
        p => p.owner !== game.me && !p.background && p.type.bool('Planet_Surface_Accessible', true) && p.type.str('Land_Tactical_Map')
      );
      Object.assign(game.galaxy.visibility.planets[p.index], { groundContents: true, discovered: true });
      game.zoomIn(p.index);
      return p.index;
    });
    await frame.waitForFunction(
      () => game.surfaceCommand.active && game.view.zoom === 1 && !game.surfaceCommand.own && !!game.surfaceCommand.field
    );
    assert(await dock.isHidden());
    assert.equal(await root.locator('.sc-fleets button:enabled').count(), 0);
    assert.equal(await root.locator('.sc-pin').count(), 0);
    assert(
      await frame.evaluate(() => !game.surfaceCommand.canOrder() && !game.surfaceCommand.field.figures.size),
      'survey must not expose ground forces or grant orders'
    );
    await frame.evaluate(i => (game.galaxy.visibility.planets[i].groundContents = false), foreign);
    await frame.waitForFunction(() => game.surfaceCommand.active && !game.surfaceCommand.field && game.surfaceCommand.cue.hidden);
    assert(await root.isVisible(), 'losing ground intel withdraws terrain, not the whole planet view');
    assert.deepEqual(errors, []);
    console.log(
      'PASS: mounted deployment, production, narrow controls, missing-map and orbital operations, organizer and intelligence-limited survey.'
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
