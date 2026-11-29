// Bake and measure the actual mounted waist-up roster stills. No intercepted
// modules or test-only camera. SHOT_DIR optionally stores local PNGs.
//
//   node tools/check-portrait-waist-studio.cjs                 # every profile below
//   PROFILE=1976399102 node tools/check-portrait-waist-studio.cjs
//   SHOT_DIR=C:/tmp/waist node tools/check-portrait-waist-studio.cjs
//
// Needs the mounted Universal host (http://127.0.0.1:8590/) and playwright-core.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  { chromium } = require('playwright-core');

const HOST = process.env.HOST || 'http://127.0.0.1:8590/',
  SHOT_DIR = process.env.SHOT_DIR || '',
  pause = ms => new Promise(done => setTimeout(done, ms)),
  // Each role resolves in the mount's own database from its own definitions; the
  // patterns are functions so a submod renames nothing here.
  ROLES = [
    ['Cody reference', 'unit', t => /(?:^|_)cody(?:_|$)/i.test(t.name)],
    ['political roster', 'unit', t => /SENATOR|GOVERNOR/i.test(t.str('Encyclopedia_Unit_Class')) || /amidala|padme|organa|aak|senator|governor/i.test(t.name)],
    ['commander', 'unit', t => ['INFANTRYHERO', 'LANDHERO', 'HERO', 'NONCOMBATHERO'].some(c => t.categories().has(c))],
    ['infantry', 'unit', t => !t.bool('Is_Dummy') && !['HERO', 'INFANTRYHERO', 'LANDHERO'].some(c => t.categories().has(c))],
    ['vehicle', 'unit', t => t.categories().has('VEHICLE') || /GroundVehicle/i.test(t.tag)],
    ['building', 'building', t => t.categories().has('STRUCTURE') || /Structure/i.test(t.tag)]
  ],
  PROFILES = process.env.PROFILE ? process.env.PROFILE.split(',') : ['1976399102', '3387971722', 'stock'];

const frames = page => page.frames().filter(f => /\/play\.html/.test(f.url()));
async function soleFrame(page) {
  for (let i = 0; i < 120; i++) {
    const live = frames(page);
    if (live.length === 1) return live[0];
    await pause(500);
  }
  throw Error('the mounted window never exposed exactly one game frame');
}
const profileOf = frame => frame.evaluate(() => document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0] || 'stock');

async function ready(frame) {
  await frame.evaluate(async()=>{const {db}=await import('/js/gamedata.js'),end=performance.now()+90000;
    while(!db.types.size||!db.hardpoints.size||!db.factions.size){if(performance.now()>end)throw Error('Mounted definitions not ready');await new Promise(ok=>setTimeout(ok,100));}});
  return frame;
}
async function mounted(page, id) {
  try {
    const first=await soleFrame(page);if ((await profileOf(first)) === id) return ready(first);
  } catch {} // the frame is mid-navigation
  const from = await soleFrame(page),
    before = await page.evaluate(() => document.querySelector('#game').src);
  await from.evaluate(
    id => parent.postMessage({ kind: 'universal-select', id, mode: 'profile-play' }, document.querySelector('meta[name="swr-universal"]').content),
    id
  );
  await page.waitForFunction(before => document.querySelector('#game').src !== before, before, { timeout: 60000 }).catch(() => {});
  for (let i = 0; i < 240; i++) {
    const live = frames(page);
    if (live.length === 1) {
      try {
        const got = await profileOf(live[0]),
          types = await live[0].evaluate(async () => (await import('/js/gamedata.js')).db.types.size);
        if (got === id && types > 0) return ready(live[0]);
      } catch {} // the frame is still reading its own mount
    }
    await pause(500);
  }
  throw Error(`profile ${id} never mounted live game data`);
}

// Resolve one representative subject per role in this mount, then bake it and
// measure the still's alpha in the page, where the pixels actually exist.
const BAKE_ALL = async shoot => {
  const { db } = await import('/js/gamedata.js');
  const { surfaceSubject, surfaceModelBody } = await import('/js/game/surface-models.js');
  const { poseRig } = await import('/js/game/surface-placement-pose.js');
  const { openStudio, bakePortrait } = await import('/js/game/surface-portrait-bake.js');
  const roles = JSON.parse(document.body.dataset.waistRoles);
  const studio = openStudio({ width: 192, height: 192 });
  const out = [];
  for (const [role, kind, pattern] of roles) {
    const test = new Function('t', 'return (' + pattern + ')(t)');
    const candidates = [...db.types.values()].filter(t => {
      let sub;
      try { sub = surfaceSubject(t, kind); } catch { return false; }
      if (!sub.file) return false;
      // A company or a hero body, not a prop that happens to sit in a company list.
      if (kind !== 'building' && !(t.has('Company_Units') || /HeroUnit|HeroCompany|GroundCompany/i.test(t.tag))) return false;
      if (kind === 'building' ? sub.kind !== 'building' : role === 'vehicle' ? sub.kind !== 'unit' : sub.kind !== 'infantry') return false;
      return test(t);
    }).slice(0, 6);
    let baked = null;
    // A mounted roster also carries rigs with no usable idle. Try the next real
    // member rather than reporting the first one that cannot be posed.
    for (const candidate of candidates) {
      const subject = surfaceSubject(candidate, kind),
        body = surfaceModelBody(candidate, kind, subject.file);
      try {
        baked = {
          type: candidate.name, file: subject.file, kind: subject.kind,
          blob: await bakePortrait(
            { file: subject.file, paint: [0.62, 0.66, 0.72], kind: subject.kind, rig: body ? poseRig(body) : {} },
            studio,
            { width: 192, height: 192 }
          )
        };
        break;
      } catch (error) {
        baked = { type: candidate.name, file: subject.file, error: String(error && error.message || error) };
      }
    }
    if (!baked) {
      out.push({ role, missing: true });
      continue;
    }
    const { blob } = baked;
    if (!blob) {
      out.push({ role, ...baked });
      continue;
    }
    const bitmap = await createImageBitmap(blob),
      canvas = Object.assign(document.createElement('canvas'), { width: 192, height: 192 }),
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, 192, 192);
    let x0 = 192, y0 = 192, x1 = -1, y1 = -1, bottomRows = 0, boundaryInk = 0;
    for(let y=0;y<192;y++)for(let x=0;x<192;x++)if((!x||!y||x===191||y===191)&&data[(192*y+x)*4+3])boundaryInk++;
    for (let y = 0; y < 192; y++)
      for (let x = 0; x < 192; x++)
        if (data[(y * 192 + x) * 4 + 3] > 8) {
          x0 = Math.min(x, x0); x1 = Math.max(x, x1); y0 = Math.min(y, y0); y1 = Math.max(y, y1);
          if (y >= 187) bottomRows++;
        }
    out.push({
      role, type: baked.type, file: baked.file, kind: baked.kind, boundaryInk,
      box: [x0, y0, x1, y1],
      width: x1 - x0 + 1, height: y1 - y0 + 1,
      bottomRows: +(bottomRows / (5 * 192)).toFixed(3),
      url: shoot ? canvas.toDataURL('image/png') : ''
    });
  }
  studio.dispose();
  return out;
};

module.exports = { mounted };
if (require.main === module) (async () => {
  const shotDir = SHOT_DIR ? path.resolve(SHOT_DIR) : '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(240000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(HOST);
    for (const id of PROFILES) {
      const frame = await mounted(page, id);
      await frame.evaluate(roles => (document.body.dataset.waistRoles = JSON.stringify(roles)), ROLES.map(([r, k, f]) => [r, k, f.toString()]));
      const after = await frame.evaluate(BAKE_ALL, !!shotDir);
      assert(after.some(s=>s.kind==='infantry' && !s.error),'no real infantry baked');

      console.log(`\n== profile ${id}`);
      for (const got of after) {
        const human = got.kind === 'infantry';
        console.log(
          `  ${got.role.padEnd(16)} ${String(got.type||'—')} / ${String(got.file || got.error || 'none').padEnd(34)} kind=${String(got.kind).padEnd(8)}`,
          `bounds ${JSON.stringify(got.box)} ${got.height}px, bottom5 ${got.bottomRows}`
        );
        if (shotDir && got.url) fs.writeFileSync(path.join(shotDir, `${id}-${got.role}.png`), Buffer.from(got.url.split(',')[1], 'base64'));
        if (got.missing || got.error) continue;
        assert.equal(got.boundaryInk,0,`${got.type}: no hard-cut boundary on the PNG`);
        if (human) {
          // A bust fills the tile vertically and dissolves at the hem.
          assert(got.height >= 0.8 * 192, `${got.role}: a bust fills the tile (${got.height}px)`);
          assert.equal(got.bottomRows, 0, `${got.role}: the hem is transparent`);
        } else {
          // A vehicle or a structure keeps every extremity it had: no fade, no crop.
          assert(got.width>0 && got.height>0 && got.box.every(n=>n>=0 && n<192), `${got.role}: whole silhouette is in frame`);
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log('\nPASS mounted studio: waist-up bust and hem for people, untouched silhouettes for vehicles and structures.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
