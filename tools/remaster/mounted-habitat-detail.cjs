const path = require('node:path');
const assert = require('node:assert/strict');

// Observe the actual submitted static detail/proxy pairs at one pinned root window
// per class. Neither geometry, camera nor simulation state is changed by the mask.
module.exports = async function mountedDetail(body, page, out, PNG) {
  const setup = await body.evaluate(async () => {
    const group = game.scene.getObjectByName('Reviewed habitat detail'),
      receipt = game.ground.userData.reviewedLandscape.detail, T = await import('three');
    if (!group?.visible || !receipt?.roots) throw Error('Missing habitat detail');
    const goals = { grass: [2320,2195], stones:[2360,2250], reeds:[4840,2185] };
    const centres = {}, seen = new Map(), cleanup = [], pos = new T.Vector3(), matrix = new T.Matrix4();
    const originals = new Map();
    for (const mesh of group.children) {
      const {habitatKind:kind,habitatRoots:ids,habitatTier:tier}=mesh.userData;
      if (!kind) continue; // Hand-placed skyline anchors have their own near/far pair.
      if (mesh.count!==ids.length || mesh.count!==mesh.instanceMatrix.count || mesh.count!==mesh.geometry.attributes.instanceTint.count)
        throw Error('Unexpected habitat upload capacity');
      if (!originals.has(kind)) originals.set(kind,new Set());
      originals.get(kind).add(mesh.material);
      if (tier==='detail') for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix); pos.setFromMatrixPosition(matrix);
        const score = Math.hypot(pos.x-goals[kind][0],pos.y-goals[kind][1])-Math.min(30,mesh.count*2);
        if (!centres[kind] || score<centres[kind].score) centres[kind]={xy:[pos.x,pos.y],root:ids[i],score};
      }
      const prev = mesh.onBeforeRender;
      mesh.onBeforeRender = function(R,scene,camera,...args) {
        if (scene===game.scene && camera===game.camera) for (const id of ids) seen.set(id,tier);
        return prev.call(this,R,scene,camera,...args);
      };
      cleanup.push(() => mesh.onBeforeRender=prev);
    }
    window.habitatCheck = {
      clear:()=>seen.clear(), tier:id=>seen.get(id),
      show:(k,on)=>{for(const m of originals.get(k))m.visible=on;},
      done:()=>{cleanup.forEach(f=>f());for(const materials of originals.values())for(const m of materials)m.visible=true;}
    };
    return {centres,receipt,max:game.cam.steps.at(-1)[0]};
  });
  const audit = { roles:Object.keys(setup.centres), maximum:setup.max, roots:setup.receipt.roots, samples:[], controls:[], exactCapacity:true };
  try {
    for (const [kind,{xy,root}] of Object.entries(setup.centres)) {
      for (const d of [140,380,681,setup.max,140]) {
        const pitch=await body.evaluate((_,x)=>game.viewTilt(x),d);
        const c=[...xy,d,pitch,-1.45];
        await body.evaluate((_,c)=>{habitatCheck.clear();return yavinDraw({c,on:true,warmFrames:4});},c);
        const tier=await body.evaluate((_,id)=>habitatCheck.tier(id),root);
        assert.equal(tier,d===140?'detail':'silhouette',`Missing ${kind} root ${root} at ${d}`);
        audit.samples.push({kind,d,tier,root});
        if ((d===140||d===setup.max) && !audit.controls.some(q=>q.kind===kind&&q.d===d)) {
          const stem=`detail-${kind}-${d}`, on=PNG.sync.read(await page.screenshot({path:path.join(out,stem+'.png')}));
          await body.evaluate((_,kind)=>habitatCheck.show(kind,false),kind);
          try {
            await body.evaluate((_,c)=>yavinDraw({c,on:true,warmFrames:4}),c);
            const off=PNG.sync.read(await page.screenshot({path:path.join(out,stem+'-off.png')}));
            let pixels=0;
            for(let y=175;y<515;y++)for(let x=350;x<1090;x++){
              const i=4*(on.width*y+x);
              if([0,1,2].reduce((s,k)=>s+Math.abs(on.data[i+k]-off.data[i+k]),0)>12)pixels++;
            }
            assert(pixels>=10, `No visible ${kind} at ${d}: ${pixels}`);
            audit.controls.push({kind,d,stem,pixels});
          } finally { await body.evaluate((_,kind)=>habitatCheck.show(kind,true),kind); }
        }
      }
    }
    return audit;
  } finally { await body.evaluate(()=>{habitatCheck.done();delete window.habitatCheck;}); }
};
