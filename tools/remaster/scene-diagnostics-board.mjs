// Offline board for mounted readbacks. Warnings are inspection leads, not approvals.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hashBytes, readJson } from './release-review.mjs';
import { diagnoseScene } from './scene-diagnostic-warnings.mjs';

const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const link = (file, text) => `<a href="${esc(pathToFileURL(file).href)}">${esc(text)}</a>`;
const key = /^[a-z][a-z0-9-]{1,47}$/;
const palette = ['#64995b','#c0d36a','#df954b','#5cbaca','#a885c6','#d16292','#878bde','#a78058'];
const layers = { materials:'Dominant bound channel', blend:'Blend complexity', habitat:'Grass mask and mounted roots', slopes:'Terrain grade', edges:'Geometry and camera coverage' };
const shotStates = ['original','remaster','ground','silhouette','atmosphere','pan','restored'];
const gallery = [
  ['Grass pattern','Compare turf in the ground-only shot against the composed frame. A pattern present in both is not explained by planted blades alone.'],
  ['Blunt summit','Compare the neutral silhouette with the reference ledge and the slope overlay before choosing a rock or surface fix.'],
  ['Muddy blends / stray paving','Compare dominant and mixed channels against real scene pixels. An authorized, intentionally aligned apron is a useful clean control.'],
  ['Card-like shrubs / floating props','Inspect normal and planting-hidden frames; the root panel tests generated grass only. It is not evidence for every stock prop.'],
  ['Flat haze','Compare authored and shipping atmosphere at matched time; read the near and far surfaces separately.']
];

export const diagnosticViews = (scene, dependency) => {
  const signature = scene.areas.find(a=>a.id==='signature'), open = scene.areas.find(a=>a.id==='open-control');
  if (!dependency || ['materials', 'atmosphere'].includes(dependency)) return [signature.low,signature.command,open.low,open.command];
  if (dependency === 'landform') return [signature.low,signature.command];
  if (dependency === 'foliage') return [signature.low,signature.command,open.command];
  throw Error('Use --layer materials|foliage|landform|atmosphere');
};

export function overlay(sample, layer) {
  const { width, height, cells, channels } = sample;
  const paths=new Map(), dots=[];
  for (let k=0;k<cells.length;k++) {
    const c=cells[k], x=k%width, y=height-1-Math.floor(k/width);
    let fill='#19222b';
    if(c) {
      const max=Math.max(...c.weights), dominant=c.weights.indexOf(max);
      if(layer==='materials') fill=c.builtSlot!=null?'#e1d5c4':palette[dominant];
      if(layer==='blend') fill=c.builtSlot!=null?'#e1d5c4':c.weights.filter(n=>n>=51&&n>=max*.5).length>=3?'#e4ae56':max<230?'#506ea4':'#223742';
      if(layer==='habitat') {
        fill=c.eligible===null?'#334252':c.eligible?'#296550':'#42313f';
        if(c.roots) dots.push(`<circle cx="${x+.5}" cy="${y+.5}" r="${Math.min(.39,.12+Math.log1p(c.roots)*.045)}" fill="${!c.eligible||c.floatingRoots?'#ff676f':'#e6ff98'}"/>`);
      }
      if(layer==='slopes') fill=c.grade>=.7?'#e9aa56':c.grade>=.32?'#8490ad':'#324b58';
      if(layer==='edges') fill=!c.surface?'#f35b64':c.framed?'#519594':'#293748';
    }
    paths.set(fill,(paths.get(fill)||'')+`M${x} ${y}h1v1h-1Z`);
  }
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(layers[layer])}">${[...paths].map(([fill,d])=>`<path fill="${fill}" d="${d}"/>`).join('')}${dots.join('')}</svg>` + (layer==='materials'
    ? `<ul class="legend">${channels.map((c,i)=>`<li><span style="background:${palette[i]}"></span>Slot ${esc(c.id)} · ${esc(c.name)}${c.aligned?' · aligned':''}</li>`).join('')}<li><span style="background:#e1d5c4"></span>Authorized built ground</li></ul>`
    : `<p class="muted">${({blend:'Gold: three or more contributors. Blue: transition. Dark: near-single channel.',habitat:'Green: eligible. Purple: excluded. Yellow: active LOD grass roots. Red: inspect exclusion or height. Gray: unavailable.',slopes:'Gold: steep. Slate: moderate. Dark blue: gentle.',edges:'Teal: cell centre projects inside camera frustum (not an occlusion test). Red: expected ground has no mesh cell. Dark: out of frame or authored hole.'})[layer]}</p>`);
}

export function diagnosticBoard(dir, report, names, auditionBoard) {
  if (report.kind!=='scene-diagnostics') throw Error('Need a mounted diagnostics receipt');
  const result=[], pins={};
  for(const view of names) {
    const row=report.views[view]?.diagnostics;
    if(!key.test(view)||row?.file!==`${view}-diagnostics.json`||!Number.isFinite(row.rollback)||row.rollback>40) throw Error('Missing restored diagnostic: '+view);
    const file=path.join(dir,row.file), sample=readJson(file), m=sample.meta;
    if(m.job!==report.job||m.stamp!==report.terrainSources.stamp||m.backend!==report.backend||m.tier!==report.stats.width||m.sky!==report.sky ||
      shotStates.some(state => {
        const f = row.frames?.[state];
        return f?.state!==state || ['time','sky','phase',...(state==='pan'?[]:['camera'])].some(k=>JSON.stringify(f[k])!==JSON.stringify(m[k]));
      })) throw Error('Diagnostic source or frame mismatch: '+view);
    pins[view]=hashBytes(fs.readFileSync(file));
    const warnings = diagnoseScene(view,{...sample,cells:sample.cells.map(c=>c?.aligned?null:c)});
    if(sample.cells.some(c=>c?.aligned)) warnings.push(...diagnoseScene(view,{...sample,cells:sample.cells.map(c=>c?.aligned?c:null)},{chart:'paving'}));
    const floating=sample.cells.reduce((n,c)=>n+(c?.floatingRoots||0),0);
    if(floating) warnings.push({view,layer:'habitat',code:'root-height',message:`${floating} roots differ from the TED surface. Check boots/plant contact against the rendered relief before calling it a defect.`});
    result.push({view,sample,warnings});
  }
  report.diagnostics={readback:pins,warnings:result.flatMap(r=>r.warnings)};
  const frames = (view, states) => states.map(state=>{
    const name=`${view}-${state}.png`, file=path.join(dir,name);
    if(!report.look.imageHashes[name])return '';
    const m=report.views[view].diagnostics.frames[state];
    return `<figure><a href="${esc(pathToFileURL(file).href)}"><img loading="lazy" src="${esc(pathToFileURL(file).href)}" alt="${esc(view+' · '+state)}"></a><figcaption>${link(file, `Open ${state} at native resolution`)}<br><small>${esc(m.sky)} · ${esc(m.phase[0])} · ${esc(m.weatherMode??'authored sky')}</small></figcaption></figure>`;
  }).join('');
  const panels=result.map(({view,sample,warnings})=>`<section id="${esc(view)}"><h2>${esc(view)}</h2><p class="muted">${esc(sample.meta.state)} · ${esc(sample.meta.backend)} ${esc(sample.meta.tier)}px · ${esc(sample.meta.sky)} / ${esc(sample.meta.phase[0])} · time ${esc(sample.meta.time)} · camera ${esc(sample.meta.camera.join(', '))} · origin ${esc(sample.origin.join(', '))}, +Y up</p><p>${link(path.join(dir,`${view}-diagnostics.json`),'Readback and frame metadata')}</p>
  <div class="panels">${frames(view,['remaster','ground','silhouette'])}</div>
  ${sample.habitat?'':'<p>Grass placement mask not available for this binding; inspect the planting-hidden view separately.</p>'}
  <div class="panels">${Object.entries(layers).map(([id,label])=>`<details ${id==='materials'?'open':''}><summary>${esc(label)}</summary>${overlay(sample,id)}</details>`).join('')}</div>
  <h3>Inspect next</h3>${warnings.length?`<ul>${warnings.map(w=>`<li><b>${esc(w.view)} / ${esc(w.layer)}</b> — ${esc(w.message)}</li>`).join('')}</ul>`:'<p>No configured warnings in this sample. This does not establish quality.</p>'}</section>`).join('');
  const isDantooine=report.map?.toUpperCase()==='_MP_LAND_DANTOOINE.TED';
  const primary=names[0], control=isDantooine&&names.includes('command')?'command':null;
  // Curated, private Dantooine examples. Every paired crop comes from the
  // identical view and time; the full scene remains one click from the crop.
  const crop = (view, states, [x,y,w,h]) => `<div class="panels">${states.map(state=>{
    const file=path.join(dir,`${view}-${state}.png`), src=esc(pathToFileURL(file).href);
    const bytes=fs.readFileSync(file), aspect=(w*bytes.readUInt32BE(16))/(h*bytes.readUInt32BE(20));
    return `<figure><a href="${src}"><svg style="aspect-ratio:${aspect}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(view+' · '+state+' crop')}"><image href="${src}" width="1" height="1" preserveAspectRatio="none"/></svg></a><figcaption>${link(file,`${state} · full frame`)}</figcaption></figure>`;
  }).join('')}</div>`;
  const grassPair = isDantooine && names.includes('ruin-crossing')
    ? `<h3>Grass edge · ruin crossing</h3><p>Use the same pasture shoulder with and without planting. Neither crop is a certified clean example.</p>${crop('ruin-crossing',['ground','remaster'],[.58,.33,.36,.40])}` : '';
  const paired=primary?`<h3>First-pass isolation pairs</h3><p>At ${esc(primary)}, compare material-only and planted frames before diagnosing a repeat; the neutral frame exposes form independently. No panel is labeled a fix.</p><div class="panels">${frames(primary,['ground','remaster','silhouette'])}</div>${grassPair}${control&&control!==primary?`<p>${esc(control)}: an intentionally open control. Compare stock and the bound candidate; visual quiet is not a defect.</p><div class="panels">${frames(control,['original','remaster'])}</div>`:''}`:'';
  const file=path.join(dir,'scene-diagnostics.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Scene diagnostics · ${esc(report.map)}</title><style>body{background:#171c24;color:#eef4fb;font:16px system-ui;max-width:1480px;margin:auto;padding:20px}a{color:#9ad7ff}.muted{color:#b8c6d7}.panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}figure,details{margin:0;padding:10px;background:#202a36}img,svg{width:100%;height:auto;display:block}svg{max-height:340px}.legend{list-style:none;padding:0}.legend span{display:inline-block;width:.85em;height:.85em;margin-right:.4em}summary{cursor:pointer}section{margin:24px 0}</style>
  <h1>Scene diagnostics · ${esc(report.map)}</h1><p>Mounted readback, no gameplay or release changes. World-space overlays, not screen-space masks. A warning points to a layer and a view; it neither proves a cause nor grades a scene.</p><p>${link(auditionBoard,'Reference board and full matched frames')} · ${link(path.join(dir,'report.json'),'Private report and hashes')}</p><p>Use <code>--diagnostics --layer landform</code> for the two signature angles, or <code>--layer foliage</code> to include an open command control. Materials and atmosphere keep both areas.</p>
  ${panels}<h2>Private defect gallery</h2>${paired}<p>These prompts are not annotated pass/fail images. Do not call an unverified frame a clean example.</p><dl>${gallery.map(([n,note])=>`<dt><b>${esc(n)}</b></dt><dd>${esc(note)}</dd>`).join('')}</dl>`);
  return file;
}
