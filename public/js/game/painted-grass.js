// Draw-only density paint. World-space polygons are the editable mask; every
// accepted sample grows one blade, not a placed or imported plant/clump model.
const TURN=2*Math.PI, TILE=160, MAX_CELLS=780000, MAX_BLADES=90000;
const clamp=x=>Math.max(0,Math.min(1,x));
function hash(x,y,seed,lane) {
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,1597334677)^Math.imul(lane,1013904223);
  h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967296;
}
function dist2(x,y,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1));
  return (x-a[0]-dx*t)**2+(y-a[1]-dy*t)**2;
}
function inside(x,y,poly,edge){
  let yes=false,d=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
    if(edge)d=Math.min(d,dist2(x,y,a,b));
  }
  if(!yes)return 0;
  if(!edge)return 1;
  const t=clamp(Math.sqrt(d)/edge);
  return t*t*(3-2*t);
}
function range(v,lo,hi){return Number.isFinite(v)&&v>=lo&&v<=hi;}
export function validateGrassPaint(p) {
  if (!p||!Number.isInteger(p.seed)||!range(p.spacing,1.4,18)||!range(p.grade,.1,1)||
      !p.height||p.height.length!==2||!range(p.height[0],.3,8)||!range(p.height[1],p.height[0],10)||
      !p.color||p.color.length!==3||!p.color.every(v=>range(v,.005,1))||!range(p.wind,0,3)||
      !range(p.p90ToUnit,.01,1)||!range(p.maxToUnit,p.p90ToUnit,1)||!p.zones?.length||p.zones.length>40||
      (p.keepClear?.length||0)>40) throw Error('Invalid grass paint palette, spacing or infantry scale');
  const names=new Set();
  for(const poly of [...p.zones.map(z=>z.points), ...(p.keepClear||[])])
    if(!Array.isArray(poly)||poly.length<3||poly.length>48||poly.some(v=>v.length!==2||!v.every(x=>range(x,0,40000))))
      throw Error('Invalid grass paint polygon');
  for(const z of p.zones){
    if(!/^[a-z][a-z0-9-]{0,35}$/.test(z.id)||names.has(z.id)||!range(z.density,.005,1)||!range(z.feather,1,160)||
       (z.stride!==undefined&&(!Number.isInteger(z.stride)||z.stride<1||z.stride>4)))
      throw Error('Invalid grass paint zone');
    names.add(z.id);
  }
  return p;
}
export function planPaintedGrass(p, sample) {
  validateGrassPaint(p);
  const grid=new Map(), zones=[...p.zones].sort((a,b)=>a.id.localeCompare(b.id)), s=p.spacing;
  let trials=0, count=0;
  for(const z of zones){
    const x=z.points.map(v=>v[0]),y=z.points.map(v=>v[1]),stride=z.stride||1;
    // Open grazing beyond the dense pastures can use a coarser subset of the
    // same lattice. The winning zone still owns overlap, whatever visit order.
    for(let j=Math.ceil(Math.min(...y)/s/stride)*stride;j<Math.ceil(Math.max(...y)/s);j+=stride)
      for(let i=Math.ceil(Math.min(...x)/s/stride)*stride;i<Math.ceil(Math.max(...x)/s);i+=stride){
        if(++trials>MAX_CELLS)throw Error('Grass paint exceeds sampled-cell budget');
        const key=`${i}:${j}`;
        if(grid.has(key))continue;
        const px=(i+.09+.82*hash(i,j,p.seed,1))*s,py=(j+.09+.82*hash(i,j,p.seed,2))*s;
        let best=null, density=0;
        for(const zone of zones){
          const v=zone.density*inside(px,py,zone.points,zone.feather);
          if(v>density){density=v;best=zone;}
        }
        if(!best||i%(best.stride||1)!==0||j%(best.stride||1)!==0||(p.keepClear||[]).some(poly=>inside(px,py,poly,0)))continue;
        const noise=.82+.13*Math.sin(px*.027+py*.015)+.09*Math.sin(py*.062-px*.013);
        if(hash(i,j,p.seed,3)>density*noise)continue;
        const support=sample(px,py);
        if(!support||support.grade>p.grade||hash(i,j,p.seed,4)>support.fit)continue;
        const r=hash(i,j,p.seed,5), h=p.height[0]+(p.height[1]-p.height[0])*r;
        grid.set(key,{id:`${best.id}:${key}`,x:px,y:py,z:support.z,h,w:(.58+.64*hash(i,j,p.seed,6))*(.31+h*.10),
          angle:TURN*hash(i,j,p.seed,7),shade:hash(i,j,p.seed,8), lean:.65+.65*hash(i,j,p.seed,9)});
        if(++count>MAX_BLADES)throw Error('Grass paint exceeds static blade budget');
      }
  }
  const tiles=new Map();
  for(const p of grid.values()){
    const i=Math.floor(p.x/TILE),j=Math.floor(p.y/TILE),key=`${i}:${j}`;
    if(!tiles.has(key))tiles.set(key,{x:(i+.5)*TILE,y:(j+.5)*TILE,rows:[]});
    tiles.get(key).rows.push(p);
  }
  return {tiles:[...tiles.values()], count};
}

// One shared expression for GLSL and WGSL. Local blade Z is 0 at the root and
// 1 at the tip. Translation never alters the instance/root or the stock wind.
export function grassBendShader(wg){
  const w=wg?'D.colorization':'colorization', p=wg?'i.position':'position', f=wg?'let':'float';
  return `
    ${f} bladeTip=clamp(${p}.z,0.0,1.0);
    ${f} grassGust=.54+.33*sin(wp.x*.014+wp.y*.017-${w}.z*2.4)+.13*sin(wp.x*-.022+wp.y*.011-${w}.z*.95);
    ${f} grassFlex=bladeTip*bladeTip*grassGust*${w}.w;
    wp.x+=${w}.x*grassFlex; wp.y+=${w}.y*grassFlex;`;
}

// Root shadow and lighter, drier tips, without printing a plant on the soil.
export function grassBladeColor(wg) {
  const uv=wg?'v.vUv':'vUv', V=wg?'vec3f':'vec3';
  return `albedo *= mix(${V}(.45,.52,.43),${V}(1.,.94,.78),smoothstep(0.,.87,${uv}.y));`;
}

export function grassWind(out, clouds, time, weather, strength) {
  const x=-Number(clouds?.drift?.[0]||0), y=-Number(clouds?.drift?.[1]||0), n=Math.hypot(x,y),
    wet=clamp(weather?.level||0), power=n>0&&clouds?.texture?Math.min(1.25,.32+.09*n):0;
  // Map-authored drift drives the direction. Rain adds flex, not new phases.
  out.set(n?x/n:0,n?y/n:0,time,power*strength*(1+.6*wet));
}
