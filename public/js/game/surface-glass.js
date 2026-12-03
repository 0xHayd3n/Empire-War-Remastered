// Orbit UI and its transformed buttons form isolated compositing groups. A
// backdrop filter inside a button only sees transparent pixels, not the globe.
// Keep the sampling ellipses in viewport space, *behind* the actual controls.
import {viewOptions} from './viewpreferences.js';

export class SurfaceGlass {
  constructor(s) {
    this.surface=s;
    this.layer=document.createElement('div');
    this.layer.className='sc-liquid-floor'; this.layer.hidden=true;
    this.layer.setAttribute('aria-hidden','true');
    s.root.before(this.layer);
    this.schedule=()=>{if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;this.fit();});};
    this.resize=new ResizeObserver(this.schedule); this.resize.observe(s.build.roster);
    this.state=new MutationObserver(this.schedule);
    this.state.observe(s.root,{attributes:true,attributeFilter:['hidden','data-flight','data-camera','class']});
    this.state.observe(s.build.roster,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
    s.build.roster.addEventListener('scroll', this.schedule, { passive: true });
    window.addEventListener('resize',this.schedule);
    document.addEventListener('roster-glass-change',this.schedule);
  }
  fit() {
    const s=this.surface,l=this.layer;
    l.dataset.finish=viewOptions.rosterGlass;
    l.hidden=viewOptions.rosterGlass==='static' || !s.active || s.root.hidden || s.root.dataset.flight!=='false' || s.ground || s.build.roster.hidden || !!s.decisionMode;
    if(l.hidden)return;
    const clip=s.build.roster.getBoundingClientRect();
    const targets=[...s.build.roster.querySelectorAll('.sc-glass-probe')].map(n=>n.getBoundingClientRect()).filter(b=>b.width&&b.height&&b.top>=clip.top&&b.bottom<=clip.bottom);
    while(l.children.length>targets.length)l.lastElementChild.remove();
    targets.forEach((b,i)=>{const lens=l.children[i]||l.appendChild(document.createElement('i'));
      lens.style.cssText=`left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px`;
    });
  }
  dispose(){cancelAnimationFrame(this.raf);this.resize.disconnect();this.state.disconnect();this.surface.build.roster.removeEventListener('scroll',this.schedule);window.removeEventListener('resize',this.schedule);document.removeEventListener('roster-glass-change',this.schedule);this.layer.remove();}
}
