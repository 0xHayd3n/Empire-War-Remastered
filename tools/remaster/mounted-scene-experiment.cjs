// This runs only inside an isolated checker page. Swap a private copy of the
// already bound cover texture; never write the original weights, TED or recipe.
const path = require('node:path');
const { PNG } = require('pngjs');

async function install(_, plan) {
  const g = game, t = g.terrain, w = g.world;
  const uniforms = g.ground.material.uniforms;
  const field = uniforms.canopyMap, source = field?.value;
  const { width, height, data } = source?.image || {};
  const slots = [...t.paint.slot.keys()];
  const compact = [...uniforms.groundMixA.value.toArray(), ...uniforms.groundMixB.value.toArray().slice(0, 3)];
  const extra = uniforms.groundMixB.value.w;
  if (extra >= 64 && extra < 128) compact.push(extra - 64);
  const channels = compact.map(n => slots[n]);
  const { from, to, rect, share } = plan.alternative;
  const goal = channels.indexOf(to), donors = from.map(n => channels.indexOf(n));
  if (width !== t.width * 2 || height !== t.height || data?.length !== width * height * 4 ||
      goal < 0 || donors.some(n => n < 0 || n === goal)) throw Error('Experiment does not match the mounted weight texture');
  const altered = data.slice();
  let protectedShoulder = null;
  if (plan.alternative.profile === 'rooted-shoulder') {
    const group=g.scene.getObjectByName('Reviewed habitat detail'), policy=reviewRecipe.composition.approach;
    if(!group?.visible||!policy?.trail?.length)throw Error('Need mounted pasture roots and worn trail');
    const {TERRAIN}=await import('/js/game/landtables.js'), closed=TERRAIN.IMPASSABLE|TERRAIN.OBSTACLE|TERRAIN.WATER;
    const {heightAt}=await import('/js/game/terrain.js'), roots=new Uint16Array(t.width*t.height);
    group.traverse(m=>{
      if(!m.isInstancedMesh||!m.visible||m.userData.habitatKind!=='grass')return;
      const a=m.instanceMatrix.array;
      for(let i=0;i<m.count;i++){
        const x=Math.round(a[16*i+12]/20),y=Math.round(a[16*i+13]/20);
        if(x>=0&&y>=0&&x<t.width&&y<t.height)roots[y*t.width+x]++;
      }
    });
    protectedShoulder=(x,y)=>{
      const xx=20*x,yy=20*y,z=heightAt(t,xx,yy,true);
      if(t.passability[y*t.size+x]&closed||z<t.water.level+18)return 0;
      const grade=Math.hypot(heightAt(t,xx+10,yy,true)-heightAt(t,xx-10,yy,true),heightAt(t,xx,yy+10,true)-heightAt(t,xx,yy-10,true))/20;
      if(grade>=.48)return 0;
      let d=Infinity;
      for(let j=1;j<policy.trail.length;j++){
        const [a,b]=policy.trail[j-1], [c,e]=policy.trail[j],dx=c-a,dy=e-b,
          u=Math.max(0,Math.min(1,((xx-a)*dx+(yy-b)*dy)/(dx*dx+dy*dy||1)));
        d=Math.min(d,Math.hypot(xx-a-u*dx,yy-b-u*dy));
      }
      const count=roots[y*t.width+x], feather=Math.max(0,Math.min(1,(d-policy.halfWidth-32)/42));
      // Boost thatch only under a real dense blade stream. The existing worn
      // tread, shore, stone and blocked-slope weights are not candidates.
      return count>=25?feather*Math.min(1,count/48):0;
    };
  }
  let changed = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < t.width; x++) {
    const edge = Math.min(x*20-rect[0], y*20-rect[1], rect[2]-x*20, rect[3]-y*20);
    if (edge <= 0 || t.paint.floorLayout.authorized(y*t.size+x,t.paint.slot.get(t.layerIndex[y*t.size+x]))) continue;
    const f = Math.min(1, edge/100), fraction = f*f*(3-2*f)*share*(protectedShoulder ? protectedShoulder(x,y) : 1);
    const i = 4*(y*width+x), at = c => i+(c<4?c:4*t.width+c-4);
    let total = 0;
    for (const c of donors) { const j = at(c), delta = Math.round(altered[j]*fraction); altered[j] -= delta; total += delta; }
    altered[at(goal)] += total;
    if (total) changed++;
  }
  if (!changed) throw Error('No affected natural material weights in the alternative rectangle');
  const T = await import('three');
  const texture = new T.DataTexture(altered, width, height, source.format, source.type);
  texture.minFilter = source.minFilter; texture.magFilter = source.magFilter; texture.colorSpace = source.colorSpace;
  texture.needsUpdate = true;
  const { edition } = await import('/js/edition.js');
  const { digest } = await import('/js/texture-showcase/recipes.js');
  window.sceneExperiment = {
    set(on) { field.value = on ? texture : source; },
    dispose() { field.value = source; texture.dispose(); delete window.sceneExperiment; },
    async metadata() {
      const units = w.units.map(u => [u.x,u.y,u.z,u.h,u.dead,u.side,u.holder?.position?.x,u.holder?.position?.y,u.holder?.position?.z,
        u.holder?.quaternion?.toArray(),u.holder?.visible]);
      return {mount:[g.map.sourcePath,edition(),reviewRecipe.job,reviewRecipe.stamp],backend:g.gpuOn?'webgpu':'webgl',
        tier:g.ground.userData.reviewedLandscape.width, sky:g.map.environment.name, phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left],
        time:w.time, units:await digest(new TextEncoder().encode(JSON.stringify(units)).buffer),
        camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k])};
    }
  };
  return changed;
}

async function compareScene(body, page, out, view, c, plan, diff, baseline) {
  const draw = () => body.evaluate((_, c) => yavinDraw({ c, on: true, warmFrames: 4 }), c);
  await draw();
  const changedWeights = await body.evaluate(install, plan);
  try {
    const before = await body.evaluate(() => sceneExperiment.metadata());
    const bound = PNG.sync.read(await page.screenshot());
    await body.evaluate(() => sceneExperiment.set(true));
    await draw();
    const alternative = await body.evaluate(() => sceneExperiment.metadata());
    const shot = PNG.sync.read(await page.screenshot({ path: path.join(out, `${view}-alternative.png`) }));
    await body.evaluate(() => sceneExperiment.set(false));
    await draw();
    const restored = PNG.sync.read(await page.screenshot());
    return { before, alternative, changedWeights, boundDrift:diff(baseline,bound), changed:diff(bound,shot), restored:diff(bound,restored) };
  } finally { await body.evaluate(() => sceneExperiment.dispose()); }
}

module.exports = compareScene;
