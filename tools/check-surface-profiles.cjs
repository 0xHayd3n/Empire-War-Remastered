// Read every ready installed profile through the mounted parent window, inventory its planet
// surface definitions against that mount's own map list, then build, render and dispose one real
// surface field. Counts only: no private XML, artwork or saved games leave the browser.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8590/',
  pause = ms => new Promise(done => setTimeout(done, ms)),
  gameFrames = page => page.frames().filter(f => /\/play\.html/.test(f.url())),
  profileOf = frame => frame.evaluate(() => document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0] || 'stock');

async function soleFrame(page) {
  for (let i = 0; i < 120; i++) {
    const frames = gameFrames(page);
    if (frames.length === 1) return frames[0];
    await pause(500);
  }
  throw Error('the mounted window never exposed exactly one game frame');
}

// Switch inside the mounted window through the same postMessage the library uses, then wait for
// that profile's frame to finish loading live game data.
async function mounted(page, profile, current) {
  if (profile.id !== current) {
    const from = await soleFrame(page),
      before = await page.evaluate(() => document.querySelector('#game').src);
    await from.evaluate(
      id =>
        parent.postMessage(
          { kind: 'universal-select', id, mode: 'profile-play' },
          document.querySelector('meta[name="swr-universal"]').content
        ),
      profile.id
    );
    await page.waitForFunction(before => document.querySelector('#game').src !== before, before);
  }
  for (let i = 0; i < 240; i++) {
    const live = gameFrames(page);
    if (live.length === 1) {
      try {
        const id = await profileOf(live[0]),
          types = await live[0].evaluate(async () => (await import('/js/gamedata.js')).db.types.size);
        if (id === profile.id && types > 0) return live[0];
      } catch {} // Still navigating to the selected profile.
    }
    await pause(500);
  }
  throw Error(`profile ${profile.name} never mounted its live game data`);
}

// Planet definitions: every catalog row resolved through this mount's live db, then its declared
// land map checked against the maps this mount actually serves.
const inventory = async (body, id) => {
  const { db } = await import('/js/gamedata.js');
  const atlas = await (await fetch('/api/universal/atlas?language=0')).json();
  const own = atlas.profiles.find(p => String(p.id) === String(id));
  if (!own) return { error: 'profile missing from the mounted catalog' };
  const headers = await (await fetch('/api/universal/map-headers')).json();
  const { mapPaths } = await import('/js/mapreference.js'),
    norm = f => f.replaceAll('\\', '/').toUpperCase();
  const maps = new Set(headers.map(([custom, file]) => norm((custom ? 'Data/CustomMaps/' : 'Data/Art/Maps/') + file))),
    served = file => mapPaths(file).some(path => maps.has(norm(path)));
  const counts = {
      planets: own.planets.length,
      declared: 0,
      present: 0,
      missing: 0,
      inaccessible: 0,
      noMap: 0,
      notPlanet: 0
    },
    gaps = [];
  let pick = null,
    gapTotal = 0;
  for (const row of own.planets) {
    const type = db.type(row[0]);
    if (!type) {
      counts.notPlanet++;
      continue;
    }
    const file = type.str('Land_Tactical_Map').trim(),
      open = type.bool('Planet_Surface_Accessible', true);
    if (!file) {
      counts.noMap++;
      continue;
    }
    counts.declared++;
    if (!served(file)) {
      counts.missing++;
      gapTotal++;
      if (gaps.length < 8) gaps.push(`missing map ${row[0]} -> ${norm(file)}`);
    } else if (!open) {
      counts.inaccessible++;
      gapTotal++;
      if (gaps.length < 8) gaps.push(`surface inaccessible ${row[0]}`);
    } else {
      counts.present++;
      pick ||= { id: row[0], file };
    }
  }
  return { counts, gaps, gapTotal, pick, mountedMaps: maps.size, dbTypes: db.types.size };
};

// One representative real battlefield: relief geometry and bake, layout marker keys, a rendered
// frame of the mounted terrain alone, then disposal of every resource the field owns.
const battlefield = async (body, want) => {
  const THREE = await import('three');
  const { loadSurfaceField } = await import('/js/game/surface-scene.js');
  const field = await loadSurfaceField(want.file, () => true);
  if (!field) return { built: false, file: want.file };
  const geo = field.relief?.mesh?.geometry,
    mat = field.relief?.mesh?.material,
    freed = [];
  for (const [name, owned] of [
    ['relief geometry', geo],
    ['relief material', mat],
    ['relief texture', mat?.map],
    ['shadow geometry', field.shadowGeo],
    ['shadow material', field.shadowMat],
    ['shadow texture', field.shadowMap]
  ])
    owned?.addEventListener?.('dispose', () => freed.push(name));
  const { isMarkerRole } = await import('/js/game/markerrole.js');
  const groupOf = marker => {
    if (isMarkerRole(marker.type, 'IN BASE SPECIAL STRUCTURE POSITION')) return 'inside';
    if (isMarkerRole(marker.type, 'OUT BASE SPECIAL STRUCTURE POSITION')) return 'outside';
    if (isMarkerRole(marker.type, 'DEFENDING FORCES POSITION')) return 'units';
    return marker.type?.list?.('Marker_For_Specific_Object_Type')?.length ? 'specific' : null;
  };
  const groups = { inside: 0, outside: 0, specific: 0, units: 0, unkeyed: 0 },
    ids = new Set();
  let badMarkers = 0;
  for (const marker of field.pads) {
    groups[groupOf(marker) || 'unkeyed']++;
    ids.add(marker.id);
    const pos = marker.pos;
    if (!Number.isInteger(marker.id) || !marker.type?.name || !Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite))
      badMarkers++;
  }
  const pads = field.pads.length,
    captures = field.captures.length,
    frameMarkers = field.frameMarkers.length,
    extent = field.extent,
    kinds = [...new Set(field.captures.map(c => c.purpose))];
  let pixels = null, miniature = null,
    renderError = null;
  try {
    const canvas = document.createElement('canvas'),
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(240, 160, false);
    field.frame([], null, { top: 60, bottom: 90 }, true);
    field.render(renderer);
    const shot = document.createElement('canvas');
    shot.width = 240;
    shot.height = 160;
    const ctx = shot.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, 240, 160).data,
      lum = [];
    // Space around the fitted instrument is intentionally black. Measure the
    // projection and the machined housing independently, not the whole window.
    const {mesh} = field.tablet, plate = field.globe.plate;
    for (const [name,resource] of Object.entries({housing:mesh.geometry,finish:mesh.material,steel:mesh.material.map,projection:field.globe.projection}))
      resource.addEventListener('dispose',()=>freed.push(name));
    plate.visible=false; field.render(renderer); ctx.drawImage(canvas,0,0);
    const metal=ctx.getImageData(0,0,240,160).data;
    mesh.visible=false; field.render(renderer); ctx.drawImage(canvas,0,0);
    const empty=ctx.getImageData(0,0,240,160).data;
    plate.visible=mesh.visible=true;
    let lit=0, rim=0;
    const delta=(a,b,i)=>Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
    for (let i = 0; i < data.length; i += 4) {
      if (delta(data,metal,i)<=8) { if(delta(metal,empty,i)>8)rim++; continue; }
      const l=data[i]+data[i+1]+data[i+2]; lum.push(l); if(l>6)lit++;
    }
    const mean = lum.reduce((a, v) => a + v, 0) / lum.length,
      variance = lum.reduce((a, v) => a + (v - mean) ** 2, 0) / lum.length;
    pixels = { projected:lum.length,rim,lit: +(lit / lum.length).toFixed(3), sd: +Math.sqrt(variance).toFixed(2), mean: +mean.toFixed(1) };
    // Submit a real company miniature, including the hero-body and wrapper-art
    // cases. Presence in the scene graph alone doesn't prove that it draws.
    const { db } = await import('/js/gamedata.js');
    const { surfaceModelFiles } = await import('/js/game/surface-models.js');
    const example = ({stock:'General_Veers_Team', '1770851727':'General_Veers_Team', '1397421866':'Sith_Warriors', '1976399102':'CIS_STAP_Company'})[want.profile];
    const unit = example ? db.type(example) : [...db.types.values()].find(t => t.tag.toLowerCase()==='groundcompany' && t.list('Company_Units').some(n => db.type(n)?.has('Land_Model_Name')));
    const marker = field.pads.find(p => groupOf(p)==='units');
    if (!marker || !unit) throw Error('No real defender marker or example company');
    const files=surfaceModelFiles(unit,'unit'), row={key:'unit:'+marker.id,kind:'unit',marker,record:{type:unit},file:files[0],files};
    field.sync([row],[.7,.7,.9]);
    const fig=field.figures.get(row.key), deadline=performance.now()+20000;
    while(fig && !fig.measure && performance.now()<deadline) await new Promise(ok=>setTimeout(ok,30));
    if (!fig?.measure) throw Error('No drawable '+unit.name+' miniature');
    renderer.setSize(640,400,false);shot.width=640;shot.height=400;
    field.frame([row],null,{top:60,bottom:90},true);
    const read=()=>{field.render(renderer);ctx.drawImage(canvas,0,0);return ctx.getImageData(0,0,640,400).data;};
    const on=read();fig.root.visible=false;const off=read();let difference=0;
    for(let i=0;i<on.length;i+=4) if(Math.abs(on[i]-off[i])+Math.abs(on[i+1]-off[i+1])+Math.abs(on[i+2]-off[i+2])>15)difference++;
    miniature={unit:unit.name,file:fig.resolvedFile,pixels:difference,landmarks:[]};
    // Render one example of each authored point kind, then the same location
    // without model art. The neutral survey marker must also contribute pixels.
    const sample=[...new Map(field.captures.map(c=>[c.purpose,c])).values()];
    if(sample.length && want.profile==='stock') sample.push({...sample[0],missing:true});
    for(const {marker,type,purpose,missing} of sample){
      const point={kind:'capture',key:'capture:'+marker.id,marker,pointType:type,file:missing?'':type.str('Land_Model_Name')};
      field.sync([point],[1,0,0]);
      const f=field.figures.get(point.key),limit=performance.now()+12000;
      while(!f?.measure && performance.now()<limit)await new Promise(ok=>setTimeout(ok,25));
      if(!f?.measure)throw Error('Missing '+purpose);
      field.frame([point],null,{top:60,bottom:90},true);
      const withPoint=read();f.root.visible=false;const without=read();let painted=0;
      for(let i=0;i<withPoint.length;i+=4) if(Math.abs(withPoint[i]-without[i])+Math.abs(withPoint[i+1]-without[i+1])+Math.abs(withPoint[i+2]-without[i+2])>15)painted++;
      if(painted<3 || (missing && !f.survey))throw Error('Blank '+purpose+': '+point.file);
      miniature.landmarks.push([purpose,f.resolvedFile||'survey beacon',painted]);
    }
    renderer.dispose();
    renderer.forceContextLoss();
  } catch (error) {
    renderError = String(error.message || error);
  }
  field.dispose();
  const dead = field.dead === true,
    after = field.scene.children.length;
  let twice = true;
  try {
    field.dispose();
  } catch {
    twice = false;
  }
  return {
    built: true,
    file: want.file,
    triangles: geo?.userData?.triangles || Math.round((geo?.index?.count || 0) / 3),
    verts: geo?.attributes?.position?.count || 0,
    baked: mat?.map?.image?.width || 0,
    texture: !!mat?.map?.image,
    extent,
    pads,
    captures,
    frameMarkers,
    groups,
    ids: ids.size,
    kinds,
    badMarkers,
    pixels,
    renderError, miniature,
    freed: [...new Set(freed)],
    dead,
    after,
    twice
  };
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(240000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(BASE); // The mounted parent only; never play.html directly.
    const first = await soleFrame(page);
    let current = 'stock';
    for (let i = 0; i < 120; i++) {
      try {
        current = await profileOf(first);
        break;
      } catch {
        await pause(500); // The frame is still parsing its head.
      }
    }
    const eras = await (await soleFrame(page)).evaluate(async () => await (await fetch('/api/universal/eras')).json());
    assert(eras.length, 'no installed profiles reported');
    const totals = {
        profiles: 0,
        ready: 0,
        planets: 0,
        declared: 0,
        present: 0,
        missing: 0,
        inaccessible: 0,
        noMap: 0,
        notPlanet: 0,
        pads: 0,
        captures: 0,
        triangles: 0
      },
      exceptions = [];
    for (const profile of eras) {
      if (!profile.ready) {
        exceptions.push(`${profile.name}: not installed`);
        continue;
      }
      totals.ready++;
      const started = Date.now(),
        frame = await mounted(page, profile, current),
        body = frame.locator('body');
      current = profile.id;
      const scan = await body.evaluate(inventory, profile.id);
      assert(!scan.error, `${profile.name}: ${scan.error}`);
      const field = scan.pick ? await body.evaluate(battlefield, {...scan.pick,profile:profile.id}) : { built: false };
      for (const gap of scan.gaps) exceptions.push(`${profile.name}: ${gap}`);
      if (scan.gapTotal > scan.gaps.length)
        exceptions.push(`${profile.name}: ${scan.gapTotal - scan.gaps.length} more planet surface gaps`);
      assert(scan.counts.declared > 0, `${profile.name}: no declared land maps`);
      assert.equal(scan.counts.notPlanet, 0, `${profile.name}: planet rows outside the mounted db`);
      assert.equal(scan.counts.missing, 0, `${profile.name}: ${scan.counts.missing} declared maps not served by this mount`);
      assert.equal(scan.counts.inaccessible, 0, `${profile.name}: ${scan.counts.inaccessible} declared surfaces closed`);
      assert(field.built, `${profile.name}: no surface field built for ${scan.pick?.id || 'any land planet'}`);
      assert(field.texture && field.baked >= 256 && field.baked <= 1024, `${profile.name}: relief bake missing`);
      assert(field.triangles > 0 && field.verts > 0, `${profile.name}: relief mesh empty`);
      assert.equal(field.groups.unkeyed, 0, `${profile.name}: layout markers outside every authored position`);
      assert.equal(field.ids, field.pads, `${profile.name}: repeated layout marker identity`);
      assert.equal(field.badMarkers, 0, `${profile.name}: malformed layout marker`);
      assert.equal(field.frameMarkers, field.pads + field.captures, `${profile.name}: frame markers missing a pin`);
      assert.equal(field.renderError, null, `${profile.name}: relief did not render (${field.renderError})`);
      assert(field.pixels?.projected>800 && field.pixels.rim>35 && field.pixels.lit > .9 && field.pixels.sd > 4, `${profile.name}: missing frame or blank relief ${JSON.stringify(field.pixels)}`);
      assert(field.miniature?.pixels > 4, `${profile.name}: invisible garrison miniature: ${JSON.stringify(field.miniature)}`);
      assert.equal(field.freed.length, 10, `${profile.name}: disposed ${field.freed.length}/10 surface resources`);
      assert(field.dead && field.after === 0 && field.twice, `${profile.name}: surface field did not dispose cleanly`);
      if (!field.captures) exceptions.push(`${profile.name}: ${scan.pick.id} has no capture markers`);
      totals.profiles++;
      totals.planets += scan.counts.planets;
      totals.declared += scan.counts.declared;
      totals.present += scan.counts.present;
      totals.missing += scan.counts.missing;
      totals.inaccessible += scan.counts.inaccessible;
      totals.noMap += scan.counts.noMap;
      totals.notPlanet += scan.counts.notPlanet;
      totals.pads += field.pads;
      totals.captures += field.captures;
      totals.triangles += field.triangles;
      console.log(
        'PASS',
        profile.name,
        JSON.stringify({
          ...scan.counts,
          dbTypes: scan.dbTypes,
          mountedMaps: scan.mountedMaps,
          field: scan.pick.id,
          pads: field.pads,
          captures: field.captures,
          groups: field.groups,
          triangles: field.triangles,
          bake: field.baked,
          painted: field.pixels,
          miniature: field.miniature,
          ms: Date.now() - started
        })
      );
    }
    console.log('TOTALS', JSON.stringify(totals));
    console.log('EXCEPTIONS', exceptions.length ? JSON.stringify(exceptions) : 'none');
    assert.equal(totals.profiles, totals.ready, 'a ready profile was not checked');
    assert.deepEqual(errors, []);
    console.log('PASS mounted surface profiles:', totals.profiles, 'profiles,', totals.present, 'served planet-to-map references');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
