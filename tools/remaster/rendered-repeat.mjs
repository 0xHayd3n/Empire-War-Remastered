// Rendered samples only. The independent offline donor probe is scan-repeat.mjs.
// Offsets are on a regular projected world grid; compare only the same sample.
export function renderedRepeat(values, width, chart) {
  if (!['turf','aligned'].includes(chart) || !Number.isInteger(width) || width < 48 || width > 160 ||
    values.length !== width*width || values.some(v=>v!==null&&!Number.isFinite(v))) throw Error('Invalid rendered field');
  if (chart==='aligned') return {state:'aligned-control'};
  const n=width, d=3, filtered=Array(values.length).fill(null), luminance=[];
  // Remove a local lighting slope. Do not interpolate across gaps or props.
  for(let y=d;y<n-d;y++)for(let x=d;x<n-d;x++){
    const i=y*n+x,q=[values[i-d],values[i+d],values[i-d*n],values[i+d*n]];
    if(values[i]===null||q.includes(null))continue;
    filtered[i]=values[i]-q.reduce((a,b)=>a+b,0)/4;
    luminance.push(filtered[i]);
  }
  const coverage=luminance.length/(n-2*d)**2;
  if(coverage<.70)return {state:'insufficient-coverage',coverage};
  const rms=Math.sqrt(luminance.reduce((a,b)=>a+b*b,0)/luminance.length);
  if(rms<1.4)return {state:'insufficient-signal',coverage,rms};
  const cache=new Map();
  function correlation(dx,dy){
    const key=dx+','+dy;
    if(cache.has(key))return cache.get(key);
    let aa=0,bb=0,ab=0,count=0;
    for(let y=Math.max(d,d-dy);y<Math.min(n-d,n-d-dy);y+=2)
      for(let x=Math.max(d,d-dx);x<Math.min(n-d,n-d-dx);x+=2){
        const i=y*n+x,a=filtered[i],b=filtered[i+dy*n+dx];
        if(a===null||b===null)continue;
        aa+=a*a;bb+=b*b;ab+=a*b;count++;
      }
    const r=count>=n*n*.07 && aa>0 && bb>0 ? ab/Math.sqrt(aa*bb) : -1;
    cache.set(key,r);return r;
  }
  let best=null;
  for(const [family,angles] of [['six-direction',[0,60,120]],['orthogonal',[0,90]]])
    for(let angle=0;angle<(family==='six-direction'?60:90);angle+=3)
      for(let lag=4;lag<=Math.floor(n*.245);lag++){
        const offsets=angles.map(a=>{
          const rad=(angle+a)*Math.PI/180, from=k=>[Math.round(k*Math.cos(rad)),Math.round(k*Math.sin(rad))];
          const xy=from(lag),r=correlation(...xy), twice=correlation(...from(lag*2));
          return {xy,correlation:r,harmonic:twice,peak:r-Math.max(correlation(...from(lag-2)),correlation(...from(lag+2)))};
        });
        const strength=Math.min(...offsets.map(o=>Math.min(o.correlation,o.harmonic+.08)));
        if(strength>=.44 && offsets.every(o=>o.peak>.015) && (!best||strength>best.strength))best={family,offsets,strength};
      }
  return best?{state:'repeat-warning',coverage,rms,...best}:{state:'no-repeat-warning',coverage,rms};
}
