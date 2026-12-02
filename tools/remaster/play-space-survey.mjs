// Private prep evidence, never a gameplay map or a release decision.
import fs from 'node:fs';
import path from 'node:path';

const tags = ['grass','landform','woodland','built','liquid','ice/lava','horizon','weather','mission','workshop','perf'];
const kinds = ['route','landmark','keep-clear','material','transition','weakest-view','camera'];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const number = n => Number.isFinite(n);
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const note = value => typeof value === 'string' && value.trim().length >= 8 && value.length <= 400;

export function surveyDraft(job) {
  const file = new URL(`./surveys/${job.id}.json`, import.meta.url);
  return /^[a-f0-9]{64}$/.test(job.id) && fs.existsSync(file) ? read(file) : { job: job.id, annotations: [], risks: [] };
}

export function buildPlaySurvey(job, report, review = surveyDraft(job)) {
  if (report.job !== job.id || review.job !== job.id) throw Error('Survey or review belongs to another job');
  if (report.state !== 'baseline-only' || report.trial) throw Error('Survey needs a mounted original stock receipt');
  const grid = report.inventory?.playSpace;
  const axis = (values, end) => Array.isArray(values) && values.length >= 2 && values.length <= 114 && values[0] === 0 &&
    values.at(-1) === end && values.every((v, i) => number(v) && (i === 0 || v > values[i-1]));
  if (!Array.isArray(grid?.extent) || grid.extent.length !== 2 || !grid.extent.every(n => number(n) && n > 0) ||
      !axis(grid.xs, grid.extent[0]) || !axis(grid.ys, grid.extent[1]) || !Array.isArray(grid.cells) ||
      grid.cells.length !== grid.xs.length * grid.ys.length || grid.cells.some(c => !Array.isArray(c) || c.length !== 3 ||
        !Number.isInteger(c[0]) || c[0] < 0 || c[0] > 255 || !number(c[1]) || !Number.isInteger(c[2]) || c[2] < 0 || c[2] > 7))
    throw Error('No valid sampled play space; run fresh prep');
  const within = p => Array.isArray(p) && p.length === 2 && p.every((v,i) => number(v) && v >= 0 && v <= grid.extent[i]);
  const slots = report.inventory.slots.map(row => ({ slot: row.slot, texture: row.texture, vertices: row.vertices,
    use: row.vertices ? 'authored' : 'live-unpainted' }));
  const annotations = (review.annotations || []).map(a => {
    const loc = a.rect ? a.rect.length === 4 && within(a.rect.slice(0,2)) && within(a.rect.slice(2)) &&
      a.rect[0] < a.rect[2] && a.rect[1] < a.rect[3] : a.points ? a.points.length >= 2 && a.points.every(within) : within(a.at);
    if (!kinds.includes(a.kind) || !note(a.label) || !note(a.evidence) || !loc ||
        (a.kind === 'material' && !slots.some(s => s.slot === a.slot && s.use === 'authored')))
      throw Error('Survey annotation needs visible evidence, known painted slot if applicable, and an in-bounds location');
    return { ...a, status: 'inspected' };
  });
  const mode = grid.water.mode;
  const water = { ...grid.water, kind: mode === 0 && !grid.water.sheet ? 'dry' : mode === 1 ? 'water' : mode === 2 ? 'lava' : mode > 2 ? 'ice' : 'surface-type-unconfirmed' };
  const risks = new Map(), add = (tag, evidence) => risks.set(tag, { tag, state: 'suggested', status: 'measured', evidence });
  add('horizon', 'Sample ends at the authored terrain rim. Check joins at the mounted camera stops.');
  if (report.inventory.slots.some(s => s.grade?.[2] >= .6)) add('landform', 'Measured upper grade reaches 0.6 rise/run in a painted layer. Inspect the exposed faces.');
  if (water.kind === 'water' && water.sheet) add('liquid', 'The mounted map draws a water sheet. Check the bed, shore and reflection where visible.');
  if (/ice|lava/i.test(water.kind)) add('ice/lava', `Mounted surface: ${water.kind}. Review that surface, not a generic water reflection.`);
  if (report.inventory.sites.length) add('built', 'Mounted sites exist. Check the visible built edge; a site is not proof of an active apron.');
  const phases = (job.environments || []).filter(e=>e.weather).map(e=>e.name);
  if (phases.length) add('weather', 'Authored environment slots name a weather scenario: ' + phases.join(', '));
  if (job.scope?.order?.length) add('workshop', 'Review this exact mounted order before applying a stock treatment.');
  if (job.headerEligible === false) add('mission', 'Not flagged as a picker map; check the real mission route separately.');
  const reviewed = new Set();
  for (const row of review.risks || []) {
    if (!tags.includes(row.tag) || reviewed.has(row.tag) || !['retain','add','clear'].includes(row.action) || !note(row.evidence) ||
        (water.kind === 'dry' && ['liquid','ice/lava'].includes(row.tag) && row.action !== 'clear'))
      throw Error('Invalid survey risk review; do not schedule a liquid branch on a measured dry map');
    if (row.action === 'retain' && !risks.has(row.tag)) throw Error(`No ${row.tag} suggestion to retain; use add with evidence`);
    reviewed.add(row.tag);
    risks.set(row.tag, { tag: row.tag, state: row.action, status: 'inspected', evidence: row.evidence, suggestion: risks.get(row.tag)?.evidence });
  }
  return { kind:'play-space-survey', job:job.id, file:job.file, edition:job.scope?.edition || null, status:'needs-inspection',
    grid, water, slots, annotations, risks:[...risks.values()], sites:report.inventory.sites,
    cameras:Object.entries(report.cameras || {}).filter(([,v])=>within([v.x,v.y])).map(([id,v])=>({id,at:[v.x,v.y],yaw:v.yaw,frequency:'unknown'})) };
}

export function renderPlaySurvey(s) {
  const g = s.grid, [w,h] = g.extent, y = v => h - v, mark = Math.max(w,h) * .004,
    colors = slot => `hsl(${(slot*137.508+22)%360} 52% 54%)`;
  const groups = new Map(), pathFor = (key,x0,y0,x1,y1) => {
    const part = `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
    groups.set(key,(groups.get(key)||'')+part);
  };
  const edge = (arr, n, off) => n+off < 0 || n+off >= arr.length ? arr[n] : (arr[n]+arr[n+off])/2;
  for (let j=0;j<g.ys.length;j++) for (let i=0;i<g.xs.length;i++) {
    const [slot,,flags] = g.cells[j*g.xs.length+i], x0=edge(g.xs,i,-1), x1=edge(g.xs,i,1), y0=y(edge(g.ys,j,1)), y1=y(edge(g.ys,j,-1));
    pathFor(flags&4?'hole':flags&2?'water':slot===255?'unassigned':slot,x0,y0,x1,y1);
    if (flags&1) pathFor('blocked',x0,y0,x1,y1);
  }
  const paths = [...groups].sort(([a],[b])=>Number(a==='blocked')-Number(b==='blocked')).map(([key,d]) =>
    `<path class="${key==='blocked'?'blocked':'sample'}" fill="${typeof key==='number'?colors(key):({water:'#327d9f',hole:'#24232e',unassigned:'#4e5358',blocked:'#11151f88'})[key]}" d="${d}"/>`).join('');
  const rect = ([a,b,c,d], color) => [a,b,c,d].every(number) && c > a && d > b
    ? `<rect x="${a}" y="${y(d)}" width="${c-a}" height="${d-b}" fill="none" stroke="${color}" stroke-width="${mark*.23}"/>` : '';
  const dot = (p,color,title,size=1) => p.slice(0,2).every(number)
    ? `<circle cx="${p[0]}" cy="${y(p[1])}" r="${mark*size}" fill="${color}"><title>${esc(title)}</title></circle>` : '';
  const poly = (points,color) => `<polyline points="${points.map(p=>`${p[0]},${y(p[1])}`).join(' ')}" stroke="${color}" stroke-width="${mark*.36}" stroke-linecap="round" fill="none"/>`;
  const placed = [];
  const labels = s.annotations.map((a,i) => {
    const p=a.at || a.points?.[0] || a.rect.slice(0,2), c=a.kind==='keep-clear'?'#c4ffbd':'#fff07c';
    let label=p;
    if (placed.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1]) < mark*3)) {
      const candidates = [4, 8, 12].flatMap(r => [[1,0],[0,1],[-1,0],[0,-1]].map(([dx,dy])=>[p[0]+dx*r*mark,p[1]+dy*r*mark]));
      label = candidates.find(([x,y0])=>x>=0 && x<=w && y0>=0 && y0<=h && placed.every(q=>Math.hypot(q[0]-x,q[1]-y0)>=mark*3)) || p;
    }
    placed.push(label);
    return `${a.rect?rect(a.rect,c):a.points?poly(a.points,c):''}${label!==p?poly([p,label],c):''}${dot(label,'#182030',a.label,1.4)}<text x="${label[0]}" y="${y(label[1])}" dominant-baseline="central" text-anchor="middle" font-size="${2*mark}" fill="${c}">${i+1}</text>`;
  });
  const map = `<svg viewBox="${-mark*3} ${-mark*3} ${w+mark*6} ${h+mark*6}" role="img" aria-label="Sampled stock terrain and survey marks">
    ${paths}${g.play?rect(g.play,'#f9f9fc'):''}
    <g class="props">${g.props.map(p=>dot(p,'#424651',p[2],.42)).join('')}</g>
    <g class="sites">${g.zones.map(p=>dot(p,'#d797ff',`Authored zone anchor: ${p[2]}`,.5)).join('')}${s.sites.map(p=>dot(p,'#ffd785','Mounted strategic site',.7)).join('')}
    ${g.deployment.map(([side, ...p])=>dot(p,side?'#fda5b3':'#b4fffa',`Observed side ${side} infantry, not an authored spawn`,1)).join('')}
    ${(g.spawns || []).map(p=>dot(p,'#f5f1ff',`Authored marker: ${p[2]}`,.65)).join('')}</g>
    <g class="cameras">${s.cameras.map(c=>{
      const [x,y0]=c.at, angle=number(c.yaw)?c.yaw:0;
      return poly([c.at,[x+Math.cos(angle)*mark*3,y0+Math.sin(angle)*mark*3]],'#fff')+dot(c.at,'#fff',`${c.id} scout camera; frequency unknown`,.48);
    }).join('')}</g><g class="annotations">${labels.join('')}</g></svg>`;
  const badge = (text,color) => `<b style="color:${color}">●</b> ${text}`;
  return `<!doctype html><meta charset="utf-8"><title>Play-space survey · ${esc(s.file)}</title><style>
    body{background:#151920;color:#eef3fa;font:16px system-ui;margin:24px auto;max-width:1250px;padding:0 18px}h1{margin-bottom:4px}p,li{line-height:1.45}small{color:#bfcadc}svg{width:100%;height:auto;background:#252b36;max-height:75vh}#props:not(:checked)~svg .props,#obstacles:not(:checked)~svg .blocked,#notes:not(:checked)~svg .annotations{display:none}.layout{display:grid;grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:18px}@media(max-width:850px){.layout{display:block}} .muted{color:#bac7d7} table{border-collapse:collapse}td,th{padding:5px 9px;border-bottom:1px solid #384252;text-align:left}
  </style><h1>Play-space survey · ${esc(s.file)}</h1><p class="muted"><a href="prep.html">Back to the stock shots and diffuse sheet</a> · Private stock evidence, not a re-paint or approval. Coordinates are world units (+Y up, not a compass). Samples show authored slot IDs, not the visible RGB or a precise contour. No render-only skirt is included.</p>
  <div class="layout"><div class="map"><input id="props" type="checkbox" checked><label for="props">Props</label> <input id="obstacles" type="checkbox"><label for="obstacles">Sampled impassable</label> <input id="notes" type="checkbox" checked><label for="notes">Review marks</label>${map}</div>
  <aside><h2>Read the overlay</h2><p>${badge('Mounted site','#ffd785')} · ${badge('Authored zone anchor','#d797ff')} · ${badge('Visible prop','#687484')} · ${badge('Observed infantry','#b4fffa')} · ${badge('Authored spawn marker','#f5f1ff')} · ${badge('Scouting camera','#fff')} · ${badge('Below liquid level','#327d9f')} · ${badge('Sampled hole','#77778c')}</p>
  <p><b>Simulation-owned:</b> ${g.play?'white playable bounds':'playable bounds unknown'}, ${g.passability?'sampled TED impassability (not live paths or collision)':'passability unknown'}, deployed units and authored sites. Deployment markers are observed, not inferred spawn locations or authorizations.</p>
  <p><b>Unknown:</b> route popularity, spawn intent where no marker was found, and camera use frequency. Suggested approach/reverse path marks are inspected review choices, not engine pathfinding. A painted slot is not evidence of its intended role.</p>
  <p><b>Measured water:</b> ${esc(s.water.kind)}${number(s.water.level)?` · elevation ${esc(s.water.level)}`:''}. Below-level samples do not prove a visible sheet or shore.</p>
  <h2>Inspected marks</h2>${labels.length?`<ol>${s.annotations.map(a=>`<li><b>${esc(a.label)}</b> · ${esc(a.kind)}${a.slot!==undefined?` · slot ${esc(a.slot)}`:''}<br>${esc(a.evidence)}</li>`).join('')}</ol>`:'<p>No inspected marks yet. Annotate an approach, its reverse, keep-clear, weakest view and transitions.</p>'}</aside></div>
  <h2>Review branches, not scores</h2><ul>${s.risks.map(r=>`<li><b>${esc(r.tag)}</b> · ${esc(r.state)} (${esc(r.status)}): ${esc(r.evidence)}${r.suggestion?` <small>Measured suggestion: ${esc(r.suggestion)}</small>`:''}</li>`).join('')}</ul>
  <h2>Material footprint legend</h2><p>live-unpainted means registered in the live paint table with zero sampled stock occurrences in the full inventory. It may support dynamic build paint; it is not a drawn apron. Open the prep diffuse sheet and matched stock shots before assigning a role.</p>
  <table><thead><tr><th>TED slot</th><th>Source</th><th>Stock vertices</th><th>Use</th></tr></thead><tbody>${s.slots.map(r=>`<tr><td>${badge(esc(r.slot),colors(r.slot))}</td><td>${esc(r.texture||'unknown')}</td><td>${esc(r.vertices)}</td><td>${esc(r.use)}</td></tr>`).join('')}</tbody></table><p class="muted">Job ${esc(s.job)}</p>`;
}

export function writePlaySurvey(dir, job, report, review = surveyDraft(job)) {
  const result = buildPlaySurvey(job, report, review), board = path.join(dir, 'play-space.html');
  fs.writeFileSync(board,renderPlaySurvey(result));
  return board;
}

export function updatePlaySurvey(packetFile, job, reviewFile) {
  const packet = read(packetFile), dir = path.dirname(path.resolve(packetFile));
  if (packet.kind !== 'scouting-only' || packet.state !== 'needs-inspection' || packet.job !== job.id || !packet.stock)
    throw Error('Need a matching prep packet with a mounted stock receipt');
  const report = read(path.join(packet.stock, 'report.json'));
  const review = read(reviewFile || path.join(dir, 'play-space-review.json'));
  return writePlaySurvey(dir, job, report, review);
}

export function prepPlaySurvey(dir, job, report) {
  const review = surveyDraft(job), reviewPath = path.join(dir, 'play-space-review.json');
  const board = writePlaySurvey(dir, job, report, review);
  write(reviewPath, review);
  return { board, review: reviewPath };
}
