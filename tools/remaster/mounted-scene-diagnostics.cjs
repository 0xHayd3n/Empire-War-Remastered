// Read-only inspection of the frozen, already bound battle. Serialized by Playwright.
// The board is world-space, not a shader override or a pixel-for-pixel screen overlay.
module.exports = async function readDiagnostics(_, c) {
  const g = game, recipe = reviewRecipe, t = g.terrain, p = t.paint, floor = p.floorLayout;
  const u = g.ground.material.uniforms, image = u.canopyMap?.value?.image;
  if (!floor?.authorized || !image?.data || image.width !== t.width*2 || image.height !== t.height || image.data.length !== t.width*t.height*8)
    throw Error('This mounted binding has no readable composed material weights');
  const raw = [...p.slot.keys()];
  const compact = [...u.groundMixA.value.toArray(), ...u.groundMixB.value.toArray().slice(0,3)];
  const code = u.groundMixB.value.w;
  if (code >= 64 && code < 128) compact.push(code - 64);
  else if (code !== 1) throw Error('Unknown bound material channel layout');
  const channels = compact.map(slot => {
    const id = raw[slot], donor = recipe.donors[Math.round(u.texU.value[slot].w-2)];
    if (!donor || !recipe.slots[id]) throw Error('Unpinned material channel');
    return { id, name: donor.id, use: recipe.slots[id].use, aligned: u.texV.value[slot].w < 0 };
  });
  const { width: w, height: h, size: stride } = t;
  // Camera-sized region, bounded to 48x48 source cells. Higher zoom samples a
  // wider area; retain the actual TED spacing so narrow transitions stay visible.
  const span = Math.max(10, Math.min(48, Math.ceil(c[2]/17)));
  const min = (v,n) => Math.max(0,Math.min(n-1-span, Math.floor(v/20-span/2)));
  const x0=min(c[0],w), y0=min(c[1],h), width=Math.min(w-1,span), height=Math.min(h-1,span);
  const { Vector3, Matrix4 } = await import('three');
  const { heightAt } = await import('/js/game/terrain.js');
  const pos=new Vector3(), matrix=new Matrix4();
  const plant = recipe.detail?.grassPaint;
  const habitat = plant ? (await import('/js/game/habitat-detail.js')).habitatSampler(t,floor,g.map.playMin,g.map.playMax,g.props,
    [...(g.world.sites||[]),...(g.world.points||[])],recipe.detail) : null;
  // Placement has both a substrate and a painted-zone rule. Use actual roots
  // for occupancy and recheck eligibility at each root, not just its cell centre.
  const inside = (x,y,poly) => {
    let yes=false;
    for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
      const a=poly[i],b=poly[j];
      if ((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) yes=!yes;
    }
    return yes;
  };
  const mask = (x,y) => plant && plant.zones.some(z=>inside(x,y,z.points)) && !(plant.keepClear||[]).some(poly=>inside(x,y,poly));
  const eligible = (x,y) => {
    const soil = mask(x,y) && habitat(x,y,'grass');
    return Boolean(soil && soil.grade <= plant.grade && soil.fit > 0);
  };
  const plants = new Map();
  g.scene.getObjectByName('Reviewed habitat detail')?.traverse(m => {
    if (!m.isInstancedMesh || !m.visible || m.userData.habitatKind!=='grass') return;
    for (let i=0;i<m.count;i++) {
      m.getMatrixAt(i,matrix);pos.setFromMatrixPosition(matrix).applyMatrix4(m.matrixWorld);
      const x=Math.floor(pos.x/20), y=Math.floor(pos.y/20);
      if (x<x0 || y<y0 || x>=x0+width || y>=y0+height) continue;
      const key=y*stride+x, r=plants.get(key)||{roots:0,invalidRoots:0,floatingRoots:0};
      r.roots++;
      if (!eligible(pos.x,pos.y)) r.invalidRoots++;
      if (Math.abs(pos.z-heightAt(t,pos.x,pos.y,true)) > .7) r.floatingRoots++;
      plants.set(key,r);
    }
  });
  const camera=g.camera;
  const axes=compact.map(s=>[u.texU.value[s],u.texV.value[s]]);
  const cells=[];
  for(let y=y0;y<y0+height;y++) for(let x=x0;x<x0+width;x++) {
    const i=y*stride+x, corners=[i,i+1,i+stride,i+stride+1];
    if (corners.every(j=>!p.slot.has(t.layerIndex[j]) || t.layers[t.layerIndex[j]]?.hole)) { cells.push(null); continue; }
    const o=4*(y*image.width+x), weights=compact.map((_,k)=>image.data[o+(k<4?k:4*w+k-4)]);
    const [a,b,d,e]=corners.map(j=>t.heights[j]), dx=(b-a+e-d)/40, dy=(d-a+e-b)/40;
    const dominant=weights.indexOf(Math.max(...weights)), channel=channels[dominant], [U,V]=axes[dominant];
    const n=pos.set(-dx,-dy,1).normalize();
    // Ratio of singular values of the authored two-axis projection on the
    // local slope; only meaningful as a hint, not a rendered texel measurement.
    const pp=U.x**2+U.y**2+U.z**2-(U.x*n.x+U.y*n.y+U.z*n.z)**2;
    const qq=V.x**2+V.y**2+V.z**2-(V.x*n.x+V.y*n.y+V.z*n.z)**2;
    const pq=U.x*V.x+U.y*V.y+U.z*V.z-(U.x*n.x+U.y*n.y+U.z*n.z)*(V.x*n.x+V.y*n.y+V.z*n.z);
    const discriminant=Math.hypot(pp-qq,2*pq), trace=pp+qq;
    const projection=channel.aligned || weights[dominant]<153 || trace<=0 ? null : Math.min(99,Math.sqrt((trace+discriminant)/Math.max(1e-7,trace-discriminant)));
    const xx=x*20+10, yy=y*20+10;
    pos.set(xx,yy,heightAt(t,xx,yy)).project(camera);
    const root=plants.get(i), built=floor.authorized(i,p.slot.get(t.layerIndex[i]));
    cells.push({weights,grade:Math.hypot(dx,dy),surface:p.triAt[2*(y*(w-1)+x)]>=0,roots:root?.roots||0,
      aligned:channel.aligned||built,builtSlot:built?t.layerIndex[i]:null,
      eligible:plant?(root ? root.invalidRoots === 0 : eligible(xx,yy)):null, floatingRoots:root?.floatingRoots||0,
      projection,color:null, framed:Math.abs(pos.x)<=1&&Math.abs(pos.y)<=1&&Math.abs(pos.z)<=1});
  }
  return { width,height,origin:[x0*20,y0*20],step:20,channels,cells,habitat:!!plant,
    meta:{job:recipe.job,stamp:recipe.stamp,map:g.map.file,backend:g.gpuOn?'webgpu':'webgl',tier:g.ground.userData.reviewedLandscape.width,
      sky:g.map.environment.name,phase:[g.world.weather.name,g.world.weather.i,g.world.weather.level,g.world.weather.left],
      time:g.world.time,camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]), state:'mounted-candidate · authored sky'} };
};
