// Dantooine habitat adapter. Painted terrain grass and the retained scenery
// never register with the AI, obstacle grid, units, or saves.
import * as T from 'three';
import { textureFromBytes, whiteTexture } from '../dds.js';
import { groveMaterial, randomAt } from './endor-grove.js';
import { foliageFileReader, foliageGeometry } from './jungle-canopy.js';
import { planHabitat } from './habitat-scatter.js';
import { TERRAIN } from './landtables.js';
import { preparePaintedGrass } from './painted-grass-render.js';

const blankPick = () => {};
const clamp = x => Math.max(0, Math.min(1, x));

function reeds(near) {
  const positions=[], uvs=[], indices=[];
  for(let i=0;i<(near?27:12);i++){
    const rand=n=>randomAt(i,n,42), a=i*2.39996+rand(1), r=7*Math.sqrt(rand(2)), dx=Math.cos(a),dy=Math.sin(a), x=dx*r,y=dy*r,
      height=16*(.42+.69*rand(3)), width=(near?.42:.82)*(.64+.65*rand(5)), lean=3.8*(.3+rand(4)),
      base=positions.length/3, stops=near?[0,.37,.73]:[0,.51];
    for(const z of stops){
      const spread=width*(1-.61*z), reach=lean*z*z;
      positions.push(x+dx*reach-dy*spread,y+dy*reach+dx*spread,z*height-.62,x+dx*reach+dy*spread,y+dy*reach-dx*spread,z*height-.62);
      uvs.push(0,z,1,z);
    }
    for(let j=0;j+1<stops.length;j++){const q=base+2*j;indices.push(q,q+1,q+2,q+1,q+3,q+2);}
    const q=base+2*stops.length-2;
    positions.push(x+dx*lean,y+dy*lean,height*(1-.12*rand(4)));uvs.push(.5,1);indices.push(q,q+1,q+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

function pointSegment(x, y, ax, ay, bx, by) {
  const dx=bx-ax,dy=by-ay,u=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1));
  return Math.hypot(x-ax-u*dx,y-ay-u*dy);
}

export function habitatSampler(t, floor, playMin, playMax, props, sites, policy) {
  const n=t.size, water=t.water.level, weights=new Float64Array(8), circles=[
    ...sites.map(p=>[p.x,p.y,80]),
    ...props.map(p=>{
      // Preserve stock silhouettes and keep new roots outside the real draw
      // footprint of each retained boulder/ruin, including rotated clusters.
      const b=p.inst?.drawBox;
      if (/rockclstr|ruins/i.test(p.modelFile)&&b&&!b.isEmpty()) {
        const world=b.clone().applyMatrix4(p.grp.matrixWorld), x=(world.min.x+world.max.x)*.5, y=(world.min.y+world.max.y)*.5;
        return [x,y,Math.max(14,.5*Math.hypot(world.max.x-world.min.x,world.max.y-world.min.y)+2.5)];
      }
      return [p.x,p.y,/piratebase|bunker|tree/i.test(p.modelFile)?36:14];
    })
  ], footprints=new Map(), cell=100;
  for(const p of circles){
    const [x,y,r]=p;
    for(let j=Math.floor((y-r)/cell);j<=Math.floor((y+r)/cell);j++)for(let i=Math.floor((x-r)/cell);i<=Math.floor((x+r)/cell);i++){
      const key=`${i}:${j}`, bin=footprints.get(key);
      if(bin)bin.push(p);else footprints.set(key,[p]);
    }
  }
  return (x,y,kind)=>{
    if(x<playMin[0]+22||x>playMax[0]-22||y<playMin[1]+22||y>playMax[1]-22||
       policy.clearings.some(([cx,cy,r])=>Math.hypot(x-cx,y-cy)<r)||
       policy.lanes.some(([ax,ay,bx,by,r])=>pointSegment(x,y,ax,ay,bx,by)<r)||
       footprints.get(`${Math.floor(x/cell)}:${Math.floor(y/cell)}`)?.some(([cx,cy,r])=>(x-cx)**2+(y-cy)**2<r*r))return null;
    const X=x/20,Y=y/20,i=X|0,j=Y|0,u=X-i,v=Y-j;
    if(i<0||j<0||i>=t.width-1||j>=t.height-1)return null;
    const k=j*n+i, ix=[k,k+1,k+n,k+n+1];
    if(ix.some(p=>t.layers[t.layerIndex[p]]?.hole||t.paint.construction?.[p]||floor.authorized(p,t.paint.slot.get(t.layerIndex[p]))))return null;
    const closed=TERRAIN.IMPASSABLE|TERRAIN.WATER|TERRAIN.OBSTACLE;
    if(kind!=='reeds'&&ix.every(p=>t.passability?.[p]&closed))return null;
    const [a,b,c,d]=ix.map(p=>t.heights[p]),[dx,dy]=u>=v?[b-a,d-b]:[d-c,c-a],z=a+u*dx+v*dy;
    if(z<water+.4)return null;
    floor.sample(x,y,weights);
    const stone=weights[4]+weights[5]+weights[6], grade=Math.hypot(dx,dy)/20;
    if(weights[2]>.46||stone>.24)return null;
    if(kind==='tree'&&(stone>.115||grade>.25||weights[2]>.22||z<water+22))return null;
    const soil=weights[0]+weights[1]+(weights[7]||0);
    const fit=kind==='reeds'?clamp(1-(z-water)/27)*.9+.10:clamp((soil-.27)*1.85);
    return {z,grade,fit,stone};
  };
}

async function plantAnchors(sample,policy,group,own,signal){
  if(!policy)return null;
  const read=foliageFileReader(policy.pack,policy.files,signal),
    map=own(await textureFromBytes(await read(policy.atlas))), m=own(groveMaterial(map,whiteTexture(),true)),
    dummy=new T.Object3D(), forms=[];
  m.defines={ALPHA:1,NATURAL_PLANT:1};
  m.uniforms.diffuse.value.setRGB(.92,.98,.74);
  m.uniforms.emissive.value.setRGB(.14,.15,.096);
  m.uniforms.alphaRef.value=.30;
  const roots=policy.roots.map(([x,y,scale,angle,spread])=>{
    const support=sample(x,y,'tree');
    if(!support||support.fit<.62)throw Error(`Skyline anchor is not on plantable soil: ${x},${y}`);
    return {x,y,z:support.z,scale,angle,spread};
  });
  for(const row of policy.models){
    const g=await foliageGeometry(read,row,own,false), im=own(new T.InstancedMesh(g,m,roots.length)), tint=new Float32Array(4*roots.length);
    roots.forEach(({x,y,z,scale,angle,spread},i)=>{
      tint.set([.88+.12*randomAt(i,1,832),.95+.1*randomAt(i,2,832),.9,-1],4*i);
      dummy.position.set(x,y,z-1.8);dummy.scale.set(scale*spread,scale*spread,scale);dummy.rotation.z=angle;
      dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);
    });
    g.setAttribute('instanceTint',new T.InstancedBufferAttribute(tint,4));
    im.instanceMatrix.needsUpdate=true;im.computeBoundingSphere();im.raycast=blankPick;
    im.name='Dantooine broadleaf anchors';im.userData.skylineAnchors=roots.length;
    group.add(im);forms.push(im);
  }
  return {forms,roots:roots.map(({x,y})=>[x,y]),asset:'jacaranda_tree'};
}

function plantReeds(group,roots,own){
  const mat=own(groveMaterial(whiteTexture(),whiteTexture(),false)), dummy=new T.Object3D();
  delete mat.defines.BUMP;mat.side=T.DoubleSide;
  mat.uniforms.emissive.value.setRGB(.021,.022,.008);mat.uniforms.diffuse.value.setRGB(.18,.23,.09);
  mat.uniforms.specular.value.setRGB(.011,.012,.01);
  return [true,false].map(near=>{
    const geo=own(reeds(near)), mesh=own(new T.InstancedMesh(geo,mat,roots.length)), tint=new Float32Array(4*roots.length);
    roots.forEach((p,i)=>{
      tint.set([.72+.48*p.tint,.95-.17*p.tint,.70+.28*p.tint,-1],4*i);
      dummy.position.set(p.x,p.y,p.z-.12);dummy.rotation.z=p.angle;dummy.scale.set(p.scale,p.scale,p.scale*.92);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    });
    geo.setAttribute('instanceTint',new T.InstancedBufferAttribute(tint,4));
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.raycast=blankPick;
    mesh.userData.habitatKind='reeds';mesh.userData.habitatRoots=roots.map(p=>p.id);mesh.userData.habitatTier=near?'detail':'silhouette';
    group.add(mesh);return mesh;
  });
}

export async function prepareHabitatDetail(game,t,floor,policy,signal){
  if(t.water?.mode!==1||!game.map.playMin||!game.map.playMax||!floor?.sample)throw Error('Missing river habitat inputs');
  const sample=habitatSampler(t,floor,game.map.playMin,game.map.playMax,game.props,[...(game.world.sites||[]),...(game.world.points||[])],policy),
    roots=planHabitat(policy,sample), group=new T.Group(), owned=[], own=o=>(owned.push(o),o);
  if(roots.length>512||policy.zones.some(z=>z.kind!=='reeds')||!roots.length)throw Error('Invalid shoreline reed detail');
  group.name='Reviewed habitat detail';group.visible=false;
  const dispose=()=>{group.removeFromParent();for(const o of owned)o.dispose();owned.length=0;};
  try{
    const anchors=await plantAnchors(sample,policy.anchors,group,own,signal);
    if(signal.aborted)throw Error('Habitat preparation cancelled');
    const grass=preparePaintedGrass(game,t,group,policy.grassPaint,(x,y)=>sample(x,y,'grass'),own),
      reedMeshes=plantReeds(group,roots,own);
    game.scene.add(group);
    return {dispose,grassRoots:grass.roots,update(on,view){
      group.visible=on;if(!on)return;
      if(anchors){anchors.forms[0].visible=view.dist<440;anchors.forms[1].visible=view.dist>=440;}
      reedMeshes[0].visible=view.dist<295;reedMeshes[1].visible=view.dist>=295;
      grass.update(view);
    },receipt:{counts:{grass:grass.blades,reeds:roots.length},roots:grass.blades+roots.length,chunks:grass.chunks+1,
      grassPaint:{blades:grass.blades,chunks:grass.chunks},anchors:anchors&&{asset:anchors.asset,roots:anchors.roots}}};
  }catch(e){dispose();throw e;}
}
