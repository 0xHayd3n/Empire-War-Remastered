const path = require('node:path');

// Compare actual instance Z scales with a deployed humanoid model. The same
// model is drawn beside the grass for the capture, in its standing idle pose;
// this scene-only witness never enters world.units, controls, saves or pathing.
module.exports = async function mountedPlantScale(body, page, out, cameras) {
  const audit = await body.evaluate(async () => {
    const g = game, T = await import('three'), { buildModel } = await import('/js/model.js'),
      { AnimState } = await import('/js/ala.js'), { heightAt } = await import('/js/game/terrain.js');
    const u = g.world.units.find(u => u.foot && u.side === g.me && !u.dead && u.anims?.idle && u.inst?.drawBox && u.holder?.visible);
    if (!u) throw Error('No live standing infantry scale anchor');
    const unitHeight = (u.inst.drawBox.max.z - u.inst.drawBox.min.z) * Math.abs(u.holder.scale.z);
    if (!Number.isFinite(unitHeight) || unitHeight <= 0) throw Error('Missing infantry draw height');
    const grass = g.scene.getObjectByName('Reviewed habitat detail').children.filter(o => o.userData.habitatKind==='grass');
    const heights = [], referenceRoots = [], m = new T.Matrix4();
    for (const mesh of grass) {
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i,m);
        // The shear seats roots on the slope. Measure blade height above
        // that local plane rather than counting the rise of the terrain.
        const e=m.elements, h=mesh.geometry.boundingBox.max.z*Math.abs(e[10]);
        heights.push(h);
        if (mesh.userData.habitatTier==='detail' && mesh.userData.habitatRoots[i].startsWith('ruin-bench:')) referenceRoots.push([e[12],e[13]]);
      }
    }
    if (!heights.length || !referenceRoots.length) throw Error('No measured grass beside the ruin approach');
    heights.sort((a,b)=>a-b);
    const p90=heights[Math.ceil(.9*heights.length)-1], max=heights.at(-1),
      limits=reviewRecipe.detail.grassPaint;
    if (p90/unitHeight>limits.p90ToUnit || max/unitHeight>limits.maxToUnit)
      throw Error(`Grass above infantry scale envelope: P90 ${p90/unitHeight}, max ${max/unitHeight}, ${u.type.name} ${unitHeight}`);
    const [x,y]=referenceRoots.reduce((a,b)=>Math.hypot(a[0]-2331,a[1]-2180)<Math.hypot(b[0]-2331,b[1]-2180)?a:b);
    const inst=buildModel(u.inst.model,{teamColor:g.world.teamColorFor(u.side,u.type),fresh:true}), witness=new T.Group();
    const neutral=(await import('/js/dds.js')).whiteTexture(), materials=new Map();
    inst.root.traverse(o=>{
      if(!o.isMesh)return;
      const old=o.material;
      if(!materials.has(old)){
        // Keep the actual infantry geometry and idle pose but render it as a
        // neutral scale witness. Do not reawaken evicted stock texture mips.
        const mat=new T.ShaderMaterial({vertexShader:old.vertexShader,fragmentShader:old.fragmentShader,side:old.side,
          defines:{...(old.defines.SKINNED?{SKINNED:1}:{}),UNLIT:1},
          uniforms:{...old.uniforms,map:{value:neutral},diffuse:{value:new T.Color(.86,.86,.81)}}});
        materials.set(old,mat);
      }
      o.material=materials.get(old);
    });
    witness.userData.dispose=()=>{for(const m of materials.values())m.dispose();};
    witness.add(inst.root);
    witness.name='Plant scale witness';
    // Offset along the same camera-depth band, not into foreground perspective.
    const sx=x+36, sy=y-8;
    witness.position.set(sx,sy,heightAt(g.terrain,sx,sy,true));
    witness.scale.copy(u.holder.scale);
    witness.rotation.z=-1.45;
    witness.traverse(o=>{if(o.isMesh)o.raycast=()=>{};});
    g.scene.add(witness);
    witness.updateMatrixWorld(true);
    new AnimState(inst,u.anims.idle,{loop:true}).seek(.16);
    return { model:u.type.name, unitHeight, p90, max, measurements:heights.length, camera:[x+17,y-4,110,.49,-1.45], restored:false };
  });
  const draw = c => body.evaluate((_,c)=>yavinDraw({c,on:true,warmFrames:12}),c);
  try {
    await draw(audit.camera);
    await page.screenshot({path:path.join(out,'plant-scale.png')});
    audit.shot='plant-scale.png';
  } finally {
    await body.evaluate(()=>{
      const witness=game.scene.getObjectByName('Plant scale witness');
      witness?.removeFromParent();witness?.userData.dispose();
    });
    await draw(cameras.squad);
    audit.restored=true;
  }
  return audit;
};
