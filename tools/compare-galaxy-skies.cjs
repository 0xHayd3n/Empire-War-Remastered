// Read-only optical comparison on the mounted Universal installation. No textures,
// model bytes or game state are exported. Optional local same-camera contact sheets.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
async function compare() {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await b.newPage();
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    await page.frameLocator('#game').locator('[data-id="TITLE_PLAY"]').waitFor({ timeout: 90000 });
    const f = page.frames().find(fr => fr.parentFrame() === page.mainFrame());
    const profiles = await f.evaluate(async () => (await (await fetch('/api/universal/atlas?language=0')).json()).profiles);
    for (const p of profiles) {
      const result = await f.evaluate(async p => {
        const root = location.origin,
          { renderPass } = await import('/js/game/universalopeningframe.js'),
          { overviewView } = await import('/js/game/universalviewcamera.js'),
          field = await import('/js/game/spiral-field.js');
        const m = p.maps.reduce((a, b) => (a.worlds.length > b.worlds.length ? a : b)),
          worlds = m.worlds.map(([i]) => p.planets[i]),
          layer = m.scenery.map(i => p.planets[i]).find(w => /^w_galaxy00\.alo$/i.test(w[5]));
        if (!layer) return { skip: 'No native galaxy layer' };
        const [cx, cy, cz] = layer.slice(2, 5),
          scale = layer[6],
          wide = 960,
          tall = 640;
        const local = { eye: [cx, cy - 0.01, cz + 2600 * scale], target: [cx, cy, cz], fov: (2 * Math.atan(600 / 2600) * 180) / Math.PI };
        const view = overviewView(
          [],
          p.camera,
          wide,
          tall,
          worlds.filter(w => w[0] !== 'Tutorial_Planet')
        );
        const frame =
          (await import('/js/game/spiral-registration.js')).registeredSpiral(p.id, layer) ||
          field.spiralFrame(
            worlds.map(w => w.slice(2, 5)),
            p.camera.plane
          );
        const inputs = {
          pass: 'backdrop',
          w: wide,
          h: tall,
          profile: p.id,
          revision: p.revision,
          camera: p.camera,
          worlds: [],
          scenery: [layer],
          view
        };
        // Isolated art namespace, production material/placement/clip paths. The
        // native comparison intentionally includes grids. The optical pass isolates
        // the disk, without confusing a bright grid annotation with a stellar core.
        const script = `self.onmessage=async({data:q})=>{try{globalThis.SWR_BASE=q.base;globalThis.SWR_OVERLAY={read:async()=>undefined};
          const T=await import('${root}/vendor/three/build/three.module.js'), {loadModel,lighting}=await import('${root}/js/model.js'),{texturesReady}=await import('${root}/js/dds.js'),
          {placeGalacticModel,renderGalacticScenes}=await import('${root}/js/game/galacticscenes.js'),{GalacticModelFade}=await import('${root}/js/game/galacticfade.js');
          const w=q.layer, inst=await loadModel(w[5],{alts:false}), type={num:()=>w[6],bool:()=>w[8]},scene=new T.Scene(),blank=new T.Scene();
          new GalacticModelFade(inst,type,true);placeGalacticModel(inst.root,{pos:w.slice(2,5),type});scene.add(inst.root);
          const ready=[];inst.root.traverse(o=>{if(o.material?.userData.ready)ready.push(o.material.userData.ready)});await Promise.all(ready);await texturesReady();
          const cv=new OffscreenCanvas(q.w,q.h), r=new T.WebGLRenderer({canvas:cv,antialias:true});r.outputColorSpace=T.LinearSRGBColorSpace;
          function draw(view){const c=new T.PerspectiveCamera(view.fov,q.w/q.h,1,20000);c.up.set(0,0,1);c.position.set(...view.eye);c.lookAt(...view.target);c.updateMatrixWorld();renderGalacticScenes(r,c,blank,scene);return cv.transferToImageBitmap()}
          const original=draw(q.view);for(const g of inst.meshByName.values())if(!/^(galaxy_top(01)?|core)$/i.test(g.name))g.visible=false;const projected=draw(q.view),disk=draw(q.local), zs=[];inst.root.traverseVisible(o=>{const pos=o.geometry?.getAttribute('position');if(pos){const b=new T.Box3().setFromBufferAttribute(pos).applyMatrix4(o.matrixWorld);zs.push([b.min.z,b.max.z].map(z=>Math.round((z-w[4])/w[6])))}});postMessage({original,projected,disk,zs},[original,projected,disk]);r.dispose();r.forceContextLoss();}catch(e){postMessage({error:e.stack})}}`;
        const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' })),
          worker = new Worker(url, { type: 'module' });
        let native;
        try {
          native = await new Promise((res, rej) => {
            worker.onerror = e => rej(Error(e.message));
            worker.onmessage = e => (e.data.error ? rej(Error(e.data.error)) : res(e.data));
            worker.postMessage({ base: `${root}/api/universal/art/${p.id}/${p.revision}/`, w: wide, h: tall, layer, view, local });
          });
        } finally {
          worker.terminate();
          URL.revokeObjectURL(url);
        }
        const draw = async v => (await renderPass({ ...inputs, spiral: frame, scenery: [], view: v }, new AbortController().signal)).bitmap,
          hd = await draw(view),
          face = await draw(local);
        const cv = document.createElement('canvas');
        cv.width = wide;
        cv.height = tall;
        const ctx = cv.getContext('2d');
        // Median-filter small stellar sources before measuring the disk, not the star shell.
        const optical = bmp => {
          ctx.drawImage(bmp, 0, 0);
          const pix = ctx.getImageData(0, 0, wide, tall).data,
            samples = [],
            ys = [],
            xs = [],
            weights = [];
          let sx = 0,
            sy = 0,
            total = 0;
          for (let y = 2; y < tall - 2; y += 3)
            for (let x = 2; x < wide - 2; x += 3) {
              samples.length = 0;
              for (const dy of [-2, 0, 2])
                for (const dx of [-2, 0, 2]) {
                  const i = 4 * ((y + dy) * wide + x + dx);
                  samples.push(0.2126 * pix[i] + 0.7152 * pix[i + 1] + 0.0722 * pix[i + 2]);
                }
              const w = samples.sort((a, b) => a - b)[4];
              if (!w) continue;
              xs.push(x);
              ys.push(y);
              weights.push(w);
              total += w;
              sx += x * w;
              sy += y * w;
            }
          const x = sx / total,
            y = sy / total,
            hist = new Float64Array(wide + tall);
          weights.forEach((w, i) => {
            hist[Math.round(Math.hypot(xs[i] - x, ys[i] - y))] += w;
          });
          let flux = 0,
            r = 0;
          while (r < hist.length && (flux += hist[r]) < total * 0.9) ++r;
          return { x, y, r, flux: total };
        };
        const pitched = optical(native.projected),
          actual = optical(hd);
        native.projected.close();
        // Measure winding from the rendered light at successive annuli. Don't infer
        // a match just because the parameters say there should be two or four arms.
        const winding = bmp => {
          ctx.drawImage(bmp, 0, 0);
          const pixels = ctx.getImageData(0, 0, wide, tall).data,
            n = frame.arms || 2,
            phases = [];
          let prev;
          for (let i = 0; i < 36; i++) {
            const r = ((((0.23 + (0.5 * i) / 35) * frame.radius) / layer[6]) * tall) / 1200;
            let re = 0,
              im = 0;
            for (let j = 0; j < 180; j++) {
              const t = (2 * Math.PI * j) / 180,
                u = r * Math.cos(t),
                v = r * frame.aspect * Math.sin(t),
                a = frame.yaw;
              const x = Math.round((wide - 1) / 2 + u * Math.cos(a) - v * Math.sin(a)),
                y = Math.round((tall - 1) / 2 - u * Math.sin(a) - v * Math.cos(a)),
                at = 4 * (y * wide + x),
                L = 0.2126 * pixels[at] + 0.7152 * pixels[at + 1] + 0.0722 * pixels[at + 2];
              re += L * Math.cos(n * t);
              im += L * Math.sin(n * t);
            }
            let phase = Math.atan2(im, re);
            if (prev !== undefined) phase = prev + Math.atan2(Math.sin(phase - prev), Math.cos(phase - prev));
            phases.push(phase);
            prev = phase;
          }
          return Math.sign(phases.reduce((s, v, i) => s + (i - 17.5) * v, 0));
        };
        const src = optical(native.disk),
          dst = optical(face),
          delta = {
            overviewCentre: +Math.hypot(pitched.x - actual.x, pitched.y - actual.y).toFixed(1),
            centre: +Math.hypot(src.x - dst.x, src.y - dst.y).toFixed(2),
            radius: +(100 * (dst.r / src.r - 1)).toFixed(1),
            light: +(dst.flux / src.flux).toFixed(2),
            winding: [winding(native.disk), winding(face)]
          };
        const png = bmp => {
          ctx.drawImage(bmp, 0, 0);
          bmp.close();
          return cv.toDataURL('image/png').split(',')[1];
        };
        return {
          original: png(native.original),
          hd: png(hd),
          face: png(native.disk),
          faceHD: png(face),
          delta,
          frame,
          layer,
          geometry: native.zs,
          overviewOffset: [actual.x - pitched.x, actual.y - pitched.y].map(Math.round),
          map: p.maps.indexOf(m)
        };
      }, p);
      if (result.skip) {
        console.log(p.name, result.skip);
        continue;
      }
      if (process.env.GALAXY_SHOTS) {
        fs.mkdirSync(process.env.GALAXY_SHOTS, { recursive: true });
        for (const key of ['original', 'hd', 'face', 'faceHD'])
          fs.writeFileSync(path.join(process.env.GALAXY_SHOTS, `${p.id}-${key}.png`), Buffer.from(result[key], 'base64'));
      }
      console.log(p.name, 'map', result.map, result.delta, 'overview offset', result.overviewOffset, 'native z bounds', result.geometry);
      assert.equal(result.delta.winding[0], result.delta.winding[1], `${p.name}: reversed spiral`);
      assert(
        result.delta.centre < 9.6 && Math.abs(result.delta.radius) <= 5,
        `${p.name}: disk registration exceeds 1% of frame width or 5% of R90`
      );
    }
  } finally {
    await b.close();
  }
}
compare().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
