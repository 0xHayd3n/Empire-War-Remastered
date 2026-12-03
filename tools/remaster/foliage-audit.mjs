// Private spatial witnesses: cells count roots, not projected canopy or leaf area.
export function foliagePatch({width,height,cells}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width*height!==cells.length||
     cells.some(c=>!['edge','interior','exclude'].includes(c.zone)||!Number.isInteger(c.roots)||c.roots<0))throw Error('Invalid foliage patch');
  const bands={edge:{cells:0,roots:0,occupied:0},interior:{cells:0,roots:0,occupied:0},exclude:{cells:0,roots:0,occupied:0}};
  for(const c of cells){const b=bands[c.zone];b.cells++;b.roots+=c.roots;b.occupied+=Number(c.roots>0);}
  const visited=new Set();let groups=0,largestGap=0;
  for(let i=0;i<cells.length;i++){
    if(visited.has(i)||cells[i].zone==='exclude')continue;
    const living=cells[i].roots>0,queue=[i];visited.add(i);
    for(let k=0;k<queue.length;k++){
      const j=queue[k];
      for(const q of [j%width?j-1:-1,j%width===width-1?-1:j+1,j-width,j+width]){
        const c=cells[q];if(!c||c.zone==='exclude'||(c.roots>0)!==living||visited.has(q))continue;
        visited.add(q);queue.push(q);
      }
    }
    if(living)groups++;else largestGap=Math.max(largestGap,queue.length);
  }
  return {occupied:bands.edge.occupied+bands.interior.occupied,excludedRoots:bands.exclude.roots,largestGap,groups,bands};
}

// Orthographic geometric envelope (or a segmented shadow fixture), not alpha
// coverage. Minimum width catches an oblique card without relying on screen axes.
export function foliageFootprint(points){
  if(!Array.isArray(points)||points.length<3||points.some(p=>p.length!==2||!p.every(Number.isFinite)))return null;
  const v=points.slice().sort(([x,y],[a,b])=>x-a||y-b), cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const half=rows=>{const h=[];for(const p of rows){while(h.length>=2&&cross(...h.slice(-2),p)<=0)h.pop();h.push(p);}return h.slice(0,-1);};
  const poly=half(v).concat(half(v.slice().reverse()));if(poly.length<3)return {area:0,ratio:0};
  let area=0,min=Infinity,diameter=0;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),along=poly.map(p=>(dx*p[1]-dy*p[0])/l);
    min=Math.min(min,Math.max(...along)-Math.min(...along));
    for(const p of poly)diameter=Math.max(diameter,Math.hypot(p[0]-a[0],p[1]-a[1]));
    area+=a[0]*b[1]-a[1]*b[0];
  }
  return {area:Math.abs(area)/2,ratio:diameter?min/diameter:0};
}

export function foliageContinuity({root,near,far}){
  if(!Array.isArray(root)||root.length!==2||!root.every(Number.isFinite))throw Error('Need a pinned foliage root');
  const a=foliageFootprint(near),b=foliageFootprint(far);
  if(!a?.area||!b)return ['footprint-unmeasured'];
  return [...(b.ratio<.30?['angular-footprint']:[]), ...(b.area/a.area<.50?['crown-collapse']:[])];
}

// Enforce measured continuity, not a rule that every planet must have several plant types.
export function checkFoliageAudit(direction, report) {
  const review = direction.foliage?.review,
    a = report.foliageAudit;
  if (!review || review.status === 'unreviewed' || !a) throw Error('Need reference-reviewed foliage and mounted foliage evidence');
  const living = review.forms.filter(f => f.disposition !== 'absent').map(f => f.id);
  if (review.disposition === 'absent') {
    if (living.length || a.drawn !== 0 || a.allocated !== 0 || !a.clearView || !report.views[a.clearView])
      throw Error('An absent class must allocate and draw no foliage');
    return a;
  }
  if (
    !Number.isFinite(a.maximum) ||
    a.maximum <= 0 ||
    !Array.isArray(a.roles) ||
    !a.roles.length ||
    new Set(a.roles).size !== a.roles.length ||
    a.roles.some(k => !living.includes(k)) ||
    living.some(k => !a.roles.includes(k))
  )
    throw Error('Audit every evidenced foliage class');
  if(a.mode==='retained-draws'){
    if(review.forms.some(f=>f.disposition==='replace'))throw Error('Retained-mesh evidence cannot release a replacement stream');
    for(const role of living){const s=a.samples.filter(x=>x.role===role),first=s[0],last=s.at(-1);if(!first||first.d>=a.maximum||last.d!==first.d||new Set(s.map(x=>x.d)).size<4||!s.some(x=>x.d===a.maximum)||s.some(x=>!x.same||!Number.isInteger(x.roots)||x.roots<=0||x.roots!==first.roots))throw Error('No same-root retained draw at every height: '+role);
      for(const d of [first.d,a.maximum])if(!a.controls.some(c=>c.role===role&&c.d===d&&Number.isFinite(c.pixels)&&c.pixels>=25&&/^[a-z0-9-]+$/.test(c.stem)))throw Error('Missing retained-class visibility control: '+role);}
    return a;
  }
  if (a.uploads?.unused !== 0 || !(a.uploads.written > 0)) throw Error('Check real foliage upload ranges during pan and zoom');
  for (const role of living) {
    const samples = a.samples.filter(s => s.role === role),
      controls = a.controls.filter(c => c.role === role);
    const first = samples[0],
      last = samples.at(-1);
    if (
      !first ||
      new Set(samples.map(s => s.d)).size < 4 ||
      first.d >= a.maximum ||
      last.d !== first.d ||
      !samples.some(s => s.d === a.maximum) ||
      samples.some(
        s =>
          s.same !== true ||
          s.roots !== first.roots ||
          !(s.roots > 0 && s.live >= s.roots && s.capacity >= s.live && s.triangles > 0) ||
          s.plans !== first.plans ||
          !s.streams?.length ||
          s.streams.some(x => !(x.peak >= x.active && x.peak <= x.capacity && x.capacity <= Math.ceil(x.peak * 1.25)))
      )
    )
      throw Error('Missing foliage or placement rebuilt during fixed-root zoom: ' + role);
    for (const d of [first.d, a.maximum])
      if (!controls.some(c => c.d === d && Number.isFinite(c.pixels) && c.pixels >= 25 && /^[a-z0-9-]+$/.test(c.stem)))
        throw Error('Need visible foliage-on/off controls at both ends: ' + role);
  }
  return a;
}
