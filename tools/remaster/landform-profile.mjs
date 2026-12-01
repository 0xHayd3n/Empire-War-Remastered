// Geometry leads, not an art grade. Profile distances are in battlefield units.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const xyKey=p=>p.join(',');
const finite=(...a)=>a.every(Number.isFinite);

export function diagnoseLandform({profiles,joins,limits}) {
  const rows=[], signatures=[];
  for(const {id,points} of profiles){
    if(points.length<8||points.some(p=>!Number.isFinite(p.drawn)))continue;
    const z=points.map(p=>p.drawn),min=Math.min(...z),max=Math.max(...z),rise=max-min;
    if(rise<8)continue;
    const normal=z.map(v=>(v-min)/rise), peak=normal.indexOf(1);
    let lo=peak,hi=peak;
    while(lo>0&&normal[lo-1]>=.95)lo--;
    while(hi+1<normal.length&&normal[hi+1]>=.95)hi++;
    if((hi-lo)/(z.length-1)>=limits.flatFraction&&normal[0]<.8&&normal.at(-1)<.8)
      rows.push({code:'flat-cap',profile:id,share:(hi-lo)/(z.length-1)});
    // Do not call two transects through the same ridge a repeated landform.
    const a=points[0].xy,b=points.at(-1).xy;
    signatures.push({id,normal,center:[(a[0]+b[0])/2,(a[1]+b[1])/2],span:Math.hypot(a[0]-b[0],a[1]-b[1])});
  }
  const at=(a,s)=>{const x=s*(a.length-1),i=Math.floor(x);return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(x-i);};
  for(let i=0;i<signatures.length;i++)for(let j=0;j<i;j++){
    const a=signatures[i],b=signatures[j];
    if(Math.hypot(a.center[0]-b.center[0],a.center[1]-b.center[1])<.65*Math.min(a.span,b.span))continue;
    const rmse=Math.sqrt(Array.from({length:17},(_,k)=>(at(a.normal,k/16)-at(b.normal,k/16))**2).reduce((s,v)=>s+v,0)/17);
    if(rmse<=limits.repeatError)rows.push({code:'repeated-profile',profiles:[a.id,b.id],rmse});
  }
  for(const join of joins){
    const f=join.gaps.filter(Number.isFinite).sort((a,b)=>a-b);
    if(f.length>=3&&f[Math.floor(f.length*.25)]>limits.joinGap)rows.push({code:'rock-gap',model:join.model,xy:join.xy,min:f[0],span:join.span});
  }
  return rows;
}

export function requireLandformIntegrity(stock,candidate,{looksOpen=[],tolerance=1}={}){
  if(!stock.guard||stock.guard!==candidate.guard||stock.points.length!==candidate.points.length||
    !stock.points.every((p,i)=>{const q=candidate.points[i];return same(p.xy,q.xy)&&p.base===q.base&&p.open===q.open;}))
    throw Error('Landform changed the play surface or sampled pathing');
  const open=new Map(candidate.points.map(p=>[xyKey(p.xy),p.open]));
  for(const p of looksOpen)if(open.get(xyKey(p))!==true)throw Error('Proposed landform suggests a false shortcut or unverified route');
  if(!stock.units.length||stock.units.length!==candidate.units.length||stock.units.some((p,i)=>{
    const q=candidate.units[i];return p.id!==q.id||!same(p.xy,q.xy)||p.base!==q.base||p.foot!==q.foot||
      !finite(p.foot,p.drawn,q.drawn)||Math.abs((p.foot-p.drawn)-(q.foot-q.drawn))>tolerance;
  }))throw Error('Landform lost or moved troop contact');
}
