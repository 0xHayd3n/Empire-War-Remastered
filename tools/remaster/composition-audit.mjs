import { patchMetrics } from './patch-metrics.mjs';
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
// Separate placement (a hard rule) from local visual leads. Readback is the
// 20-world-unit control grid, not a pixel-aligned segmentation or shader mip probe.
export function auditMaterialUse({role, use, sample, region, contrast}) {
  if (!['natural-edge','built-edge','open-control'].includes(role)) throw Error('Unknown material review role');
  if (!use || ![use.checked,use.natural,use.built,use.oldIllegal,use.rerouted].every(n=>Number.isInteger(n)&&n>=0) ||
      !use.natural || use.checked!==use.natural+use.built || use.illegal!==0 || use.oldIllegal!==use.rerouted)
    throw Error('Ground use failed: unauthorized paving or missing drawn terrain evidence');
  const {width,height,origin,step,cells,channels}=sample;
  const visible=cells.filter(c=>c?.framed && c.surface);
  if(!visible.length || !Number.isInteger(width) || !Number.isInteger(height) || cells.length!==width*height ||
    !visible.every(c=>c.weights.length===channels.length && c.weights.every(n=>Number.isInteger(n)&&n>=0&&n<=255)))
    throw Error('Missing mounted material coverage');
  const built=visible.filter(c=>c.builtSlot!==null);
  if(built.some(c=>!c.aligned) || (role==='built-edge' && (!built.length || !use.built)) || (role!=='built-edge' && built.length))
    throw Error('Need an aligned, authorized built edge or a separate natural control');
  const natural=visible.filter(c=>c.builtSlot===null && c.weights.reduce((a,b)=>a+b,0)===255);
  if(!natural.length)throw Error('Missing normalized natural coverage');
  const weight=(c,slots)=>channels.reduce((n,s,i)=>n+(slots.includes(s.id)?c.weights[i]:0),0)/255;
  const findings=[], coverage=(region.area||[]).map(a=>{
    if(!a.slots.every(s=>channels.some(c=>c.id===s)) || !a.share?.every(unit) || a.share.length!==2 || a.share[0]>a.share[1])throw Error('Invalid material area budget');
    const share=natural.reduce((n,c)=>n+weight(c,a.slots),0)/natural.length;
    if(share<a.share[0]||share>a.share[1])findings.push({code:'area-share',message:'Mounted natural weight outside the planned area range for slots '+a.slots.join(', ')});
    return {...a,actual:share};
  });
  let mixed=null;
  const e=region.edge;
  if(role==='natural-edge' && e) {
    if(e.transect){
      const pair=e.slots;
      if(pair?.length!==2 || !pair.every(group=>group.length&&group.every(s=>channels.some(c=>c.id===s))) || pair[0].some(s=>pair[1].includes(s)) ||
        !Number.isFinite(e.maxMixed)||e.maxMixed<=0)throw Error('Invalid material transition budget');
      const [[x0,y0],[x1,y1]]=e.transect.map(p=>p.map((n,i)=>(n-origin[i])/step));
      const dx=x1-x0,dy=y1-y0,count=Math.max(Math.abs(dx),Math.abs(dy));
      if (![x0,y0,x1,y1].every(Number.isInteger) || count<2 || count>Math.max(width,height)) throw Error('Transect must follow the mounted sample grid');
      const line=Array.from({length:count+1},(_,i)=>{
        const x=Math.round(x0+i*dx/count),y=Math.round(y0+i*dy/count),c=cells[y*width+x];
        return x>=0&&x<width&&y>=0&&y<height&&c?.framed&&c.surface&&c.builtSlot===null?pair.map(s=>weight(c,s)):null;
      });
      if(line.every(p=>p&&p[0]+p[1]>=.75) && line[0][0]>=.8 && line.at(-1)[1]>=.8){
        let run=0,maxRun=0;
        for(const [a,b] of line){run=a>=.2&&b>=.2?run+1:0;maxRun=Math.max(maxRun,run);}
        mixed=maxRun*step*Math.hypot(dx,dy)/count;
        if(mixed>e.maxMixed)findings.push({code:'wide-blend',message:'Blend exceeds the planned grid budget; compare grain in the albedo and composed frames.'});
      }else findings.push({code:'transect-unresolved',message:'No continuous visible two-family transect with anchored ends. Do not infer blend width.'});
    }
    if(contrast){
      if(![contrast.original,contrast.ground,contrast.albedo,contrast.atmosphere,e.minContrast,e.keepStock].every(unit))throw Error('Invalid local palette comparison');
      const limit=Math.max(e.minContrast,e.keepStock*contrast.original);
      if(contrast.ground<limit||contrast.atmosphere<limit) findings.push({code:'palette-collapse',message:'One matched lit view falls below the local separation budget. Check lighting, haze and material assignments; this does not establish a cause.'});
    }
  }
  return {visible:visible.length,built:built.length,natural:natural.length,coverage,mixed,contrast:contrast||null,findings};
}

export function validatePatchReview(c, brief) {
  if (
    !c?.design?.trim() ||
    !Array.isArray(c.evidence) ||
    new Set(c.evidence).size < 2 ||
    c.evidence.some(h => !brief.views.some(v => v.sha256 === h)) ||
    !Array.isArray(c.regions) ||
    c.regions.length < 2
  )
    throw Error('Need referenced multi-region composition');
  const views = new Set(),
    names = new Set();
  for (const r of c.regions) {
    if (
      !r.name?.trim() ||
      names.has(r.name) ||
      !/^[-a-z0-9]+$/.test(r.view) ||
      views.has(r.view) ||
      r.grid?.length !== 4 ||
      !r.grid.every(Number.isInteger) ||
      r.grid.some((k, i) => k < (i < 2 ? 0 : 2)) ||
      ![r.maxBoundary, r.maxSmallShare, r.maxJump].every(unit)
    )
      throw Error('Invalid patch control or thresholds');
    views.add(r.view);
    names.add(r.name);
  }
}
// The two entries are raw TED slots that route to different natural donors belonging
// to the same substrate. Mixing a road with a hillside is not material variation.
export function validateVariation(c,slots,brief){
  const v=c.variation;
  if(!v?.process?.trim()||!v.preserve?.trim())throw Error('Describe the local process and the boundary it must preserve');
  if(v.uniformReason?.trim()&&!v.pair && c.evidence.includes(v.evidence) && brief.views.some(f=>f.sha256===v.evidence))return;
  if(!Array.isArray(v.pair)||v.pair.length!==2||v.pair.some(i=>!Number.isInteger(i)||!c.channels.includes(i)||slots[i]?.use!=='natural')||slots[v.pair[0]].family===slots[v.pair[1]].family||!unit(v.minSpan)||v.minSpan<=0)throw Error('Review two distinct natural materials in the mantle, or cite a genuinely uniform surface');
}
// Low-frequency scan-color difference across neighboring vertices, not final shaded pixel contrast.
function jump(rgb, w, mask) {
  let total = 0,
    edges = 0,
    peak = 0;
  for (let i = 0; i < rgb.length; i++) {
    if (!mask[i]) continue;
    for (const j of [i % w ? i - 1 : -1, i - w])
      if (j >= 0 && mask[j]) {
        const d = Math.hypot(...rgb[i].map((x, k) => x - rgb[j][k])) / Math.sqrt(3);
        total += d;
        peak = Math.max(d, peak);
        edges++;
      }
  }
  return { mean: edges ? total / edges : null, peak, edges };
}
// Ratio in the uploaded, quantized cover texture, after excluding built corners, holes
// and vertices outside this substrate. Range alone would reward salt-and-pepper noise.
function rejectWallpaper(field,w,span){
  const h=field.length/w;
  // A slope or a single parallel ridge isn't wallpaper. Require a substantial
  // excursion at half a period AND a return to the starting mix twice in a row.
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]])for(let half=1;half<=12;half++){
    let excursion=0,returns=0,count=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const end=x+4*half*dx;if(end<0||end>=w||y+4*half*dy>=h)continue;
      const i=y*w+x,k=half*(dx+dy*w),a=field[i],b=field[i+k],c=field[i+2*k],d=field[i+4*k];
      if(Math.max(a,b,c,d)===255)continue;
      excursion+=(a-b)**2;returns+=((a-c)**2+(c-d)**2)*.5;count++;
    }
    if(count>=48 && excursion>count*(.25*254*span)**2 && returns<.045*excursion)throw Error(`Repeated ground-mix stripes at lag ${2*half} along ${dx},${dy}`);
  }
}
export function measureVariation(values,w){
  if(!Number.isInteger(w)||w<2||values.length%w||values.some(v=>v!==null&&!unit(v)))throw Error('Invalid substrate sample');
  const field=Buffer.alloc(values.length); // 255 is reserved for the exclusion mask
  for(let i=0;i<field.length;i++)field[i]=values[i]===null?255:Math.round(254*values[i]);
  const eligible=values.filter(Number.isFinite).sort((a,b)=>a-b),steps=[];
  const q=(a,p)=>a[Math.floor((a.length-1)*p)];
  for(let i=0;i<values.length;i++)if(Number.isFinite(values[i]))for(const j of [i%w?i-1:-1,i-w])if(j>=0 && Number.isFinite(values[j]))steps.push(Math.abs(values[i]-values[j]));
  if(eligible.length<32||steps.length<32)throw Error('Not enough connected natural ground for the variation check');
  steps.sort((a,b)=>a-b);return {eligible:eligible.length,pairs:steps.length,span:q(eligible,.9)-q(eligible,.1),step:q(steps,.9),field:field.toString('base64')};
}
export function summarizeField(r) {
  const [, , w, h] = r.grid,
    opts = { palette: r.palette, mask: r.mask };
  return {
    name: r.name,
    grid: r.grid,
    ...(r.substrate?.length?{variation:measureVariation(r.substrate,w)}:{}),
    prior: patchMetrics(r.prior, w, h, opts),
    modern: patchMetrics(r.modern, w, h, opts),
    jump: { prior: jump(r.oldRGB, w, r.mask), modern: jump(r.rgb, w, r.mask) }
  };
}
export function checkComposition(review, report) {
  const audits = report.patchAudit;
  if (!Array.isArray(audits) || audits.length !== review.regions.length) throw Error('Need mounted patch and blend audit');
  for (const region of review.regions) {
    const a = audits.find(a => a.name === region.name);
    if(review.variation?.pair){const v=a?.variation;if(!v||!Number.isInteger(v.eligible)||v.eligible<32||v.eligible>region.grid[2]*region.grid[3]||!Number.isInteger(v.pairs)||v.pairs<32||!unit(v.span)||v.span<review.variation.minSpan||!unit(v.step)||v.step>v.span*.6)throw Error('Uniform or speckled natural substrate in '+region.name);
      const raw=Buffer.from(v.field||'','base64');if(raw.length!==region.grid[2]*region.grid[3]||raw.filter(b=>b!==255).length!==v.eligible)throw Error('Missing or mismatched within-substrate samples');
      const replay=measureVariation(Array.from(raw,b=>b===255?null:b/254),region.grid[2]);if(replay.pairs!==v.pairs||Math.abs(replay.span-v.span)>1/254+.00001||Math.abs(replay.step-v.step)>1/254+.00001)throw Error('Within-substrate spread does not match the mounted rows');rejectWallpaper(raw,region.grid[2],v.span);
    }
    const
      m = a?.modern,
      p = a?.prior;
    if (
      !m ||
      !p ||
      String(a.grid) !== String(region.grid) ||
      !report.views[region.view] ||
      !(p.adjacency.edges > 0) ||
      m.adjacency.edges !== p.adjacency.edges ||
      m.included !== p.included ||
      !(m.materials.distinct >= (region.uniformReason?.trim() ? 1 : 2)) ||
      ![p.adjacency.fraction, m.adjacency.fraction, m.patches.smallVertexFraction, a.jump?.prior?.mean, a.jump?.modern?.mean].every(unit) ||
      m.adjacency.fraction > region.maxBoundary ||
      m.patches.smallVertexFraction > region.maxSmallShare ||
      a.jump.modern.mean > region.maxJump ||
      a.replay?.match !== true ||
      !Number.isInteger(a.replay.changed) ||
      a.replay.changed < (region.retainReason?.trim() ? 0 : 1)
    )
      throw Error('Missing layout replay, flattened palette or abrupt ground transitions: ' + region.name);
  }
  return audits;
}
