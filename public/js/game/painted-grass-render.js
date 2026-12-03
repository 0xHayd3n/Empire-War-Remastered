import * as T from 'three';
import { whiteTexture } from '../dds.js';
import { groveMaterial } from './endor-grove.js';
import { planPaintedGrass, grassWind } from './painted-grass.js';

function blade(near){
  const p=[],uv=[],ix=[], levels=near?[0,.25,.54,.77]:[0,.52];
  for(const z of levels){
    const w=.5*(.45+.55*Math.sin(z*2.8+.28))*(1-.74*z)*(near?1:1.38),
      bend=.16*z+.68*z*z*z;
    p.push(-w,bend,z,w,bend,z); uv.push(0,z,1,z);
  }
  for(let j=0;j<levels.length-1;j++){const q=j*2;ix.push(q,q+1,q+2,q+1,q+3,q+2);}
  const q=2*levels.length-2;
  p.push(0,.94,.93);uv.push(.5,1);ix.push(q,q+1,q+2);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(ix); geo.computeVertexNormals(); return geo;
}

export function preparePaintedGrass(game,t,group,policy,sample,own){
  const plot=planPaintedGrass(policy,sample), dummy=new T.Object3D(),
    mat=own(groveMaterial(whiteTexture(),whiteTexture(),false)), shapes=[own(blade(true)),own(blade(false))],
    bins=[];
  if(!plot.count)throw Error('Grass paint has no supported terrain');
  mat.name='Painted terrain grass'; mat.defines={NATURAL_PLANT:1,TERRAIN_GRASS:1}; mat.side=T.DoubleSide;
  mat.uniforms.diffuse.value.setRGB(...policy.color);
  mat.uniforms.emissive.value.setRGB(.050,.062,.034);
  mat.uniforms.specular.value.setRGB(.021,.025,.015);
  const updateRows=(bin,rows)=>{
    for(const im of bin.forms){
      const tint=im.geometry.attributes.instanceTint;
      for(let i=0;i<rows.length;i++){
        const p=rows[i]; dummy.position.set(p.x,p.y,p.z-.10);
        dummy.scale.set(p.w,p.lean,p.h);dummy.rotation.z=p.angle;dummy.updateMatrix(); im.setMatrixAt(i,dummy.matrix);
        const s=p.shade;tint.setXYZW(i,.80+.39*s,.99-.23*s,.81-.18*s,-1);
      }
      im.count=rows.length;im.instanceMatrix.needsUpdate=true;tint.needsUpdate=true;
      im.userData.habitatRoots=rows.map(p=>p.id);
      im.computeBoundingSphere();im.boundingSphere.radius+=5;
    }
  };
  for(const tile of plot.tiles){
    const forms=shapes.map((template,i)=>{
      const geo=own(new T.BufferGeometry());
      for(const [name,attribute] of Object.entries(template.attributes))geo.setAttribute(name,attribute);
      geo.setIndex(template.index);
      geo.setAttribute('instanceTint',new T.InstancedBufferAttribute(new Float32Array(tile.rows.length*4),4));
      const im=own(new T.InstancedMesh(geo,mat,tile.rows.length));
      im.raycast=()=>{};
      im.name='Painted grass · '+(i?'silhouette':'detail');
      im.userData.habitatTier=i?'silhouette':'detail';im.userData.habitatKind='grass';
      group.add(im);
      return im;
    });
    const b={...tile,forms};updateRows(b,b.rows); bins.push(b);
  }
  let revision=t.paint.paintRevision||0;
  return {
    blades:plot.count,
    roots:plot.tiles.flatMap(tile=>tile.rows),
    chunks:bins.length,
    update(view){
      grassWind(mat.uniforms.colorization.value,t.clouds,game.world.time,game.world.weather,policy.wind);
      if((t.paint.paintRevision||0)!==revision){
        revision=t.paint.paintRevision||0;
        for(const b of bins)updateRows(b,b.rows.filter(p=>sample(p.x,p.y)));
      }
      for(const b of bins){
        const near=view.dist<295&&Math.hypot(view.x-b.x,view.y-b.y)<235;
        b.forms[0].visible=near&&b.forms[0].count>0;
        b.forms[1].visible=!near&&b.forms[1].count>0;
      }
    }
  };
}
