import { Vector3 } from 'three';
import { db } from '../gamedata.js';
import { iconCanvasRect, iconStencilUrl } from '../icons.js';
import { intelligence } from './galacticfog.js';
import { orbitRadius } from './surface-orbit.js';

import { SurfaceLeaders } from './surface-leaders.js';

// The frame owns identification and decorative sight lines, never orders.
const NS = 'http://www.w3.org/2000/svg';

// db.text holds the mounted language's shipped strings. Reading it directly
// keeps an unresolved key off the title, exactly as the dossier does.
const localise = id =>
  db.text.get(
    String(id || '')
      .trim()
      .toUpperCase()
  ) || '';
const planetName = p => (p && (localise(p.type && p.type.str('Text_ID')) || p.name)) || '';

// The mounted emblem is the faction's own atlas art, in the order
// faction-badges.js looks for it. Only the resident command-bar atlas is
// consulted: the frame must not start a texture decode on its first paint.
const emblemArt = f =>
  (f &&
    [f.str('Multiplayer_Map_Preview_Icon'), f.str('Icon_Name'), `I_ENCYCLOPEDIA_${f.name}_SYMBOL.TGA`,
      `I_BUTTON_COMMAND_BAR_${f.name}_SYMBOL.TGA`].find(name => iconCanvasRect(name))) ||
  '';

export class SurfaceFrame {
  constructor(surface) {
    this.surface = surface;
    this.leaders = new SurfaceLeaders(surface);
    // A neutral centre keeps the map legible; the R/G rim normals bend the
    // real backdrop into the edge, leaving portraits and insignia untouched.
    this.leaders.root.innerHTML = `<defs><filter id="sc-liquid-rim" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB"><feImage href="${new URL('../../art/surface-glass-normal.png',import.meta.url).href}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="rim"/><feDisplacementMap in="SourceGraphic" in2="rim" scale=".18" xChannelSelector="R" yChannelSelector="G"/></filter></defs>`;

    // Top centre: the localised place name, then the faction that actually
    // holds it and that faction's own emblem. No control label, no monogram.
    this.owner = document.createElement('div');
    this.owner.className = 'sc-owner';
    this.scriptName = document.createElement('span');
    this.scriptName.className = 'sc-script-name';
    this.scriptName.setAttribute('aria-hidden', 'true');
    this.title = document.createElement('h1');
    this.title.className = 'sc-title';
    this.title.tabIndex = -1;
    this.ownerLine = document.createElement('div');
    this.ownerLine.className = 'sc-owner-line';
    this.emblem = document.createElement('span');
    this.emblem.className = 'sc-owner-emblem';
    this.emblem.hidden = true;
    this.ownerName = document.createElement('strong');
    this.ownerName.className = 'sc-owner-name';
    this.ownerLine.append(this.emblem, this.ownerName);
    this.owner.append(this.scriptName, this.title, this.ownerLine);
    this.titleName = '';
    this.factionName = '';
    this.crestKey = '';
    this.v = new Vector3();
    this.lens = document.createElement('span');
    this.lens.className = 'sc-lens';
    this.lens.setAttribute('aria-hidden', 'true');
    this.print = document.createElement('canvas');
    this.print.width = this.print.height = 384;
    const scale = document.createElement('small');
    scale.textContent = '1.6×';
    this.lens.append(this.print, scale);
    this.reticle = document.createElementNS(NS, 'svg');
    this.reticle.setAttribute('viewBox', '0 0 100 100');
    this.reticle.classList.add('sc-lens-reticle');
    this.reticle.setAttribute('aria-hidden', 'true');
    this.reticle.innerHTML = `<circle cx="50" cy="50" r="49"/><path d="M50 -4v7 M50 97v7 M-4 50h7 M97 50h7"/>`;
    this.connector = document.createElementNS(NS, 'svg');
    this.connector.classList.add('sc-survey-line');
    this.connector.setAttribute('aria-hidden','true');
    this.connector.innerHTML = '<path/><circle r="3"/>';
  }
  fit(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.surface.root.style.setProperty('--sc-limb', orbitRadius(w, h) + 9 + 'px');
    this.leaders.schedule();
  }
  setLanding(on) {
    if (on === this.landing) return;
    this.landing = on;
    this.surface.root.classList.toggle('sc-invasion', on);
    this.leaders.schedule();
  }
  identify(p) {
    const g = this.surface.game,
      v = intelligence(g.galaxy, p),
      id = p.owner === g.me || (v?.discovered && v.ownerKnown) ? p.owner : null;

    const name = planetName(p);
    if (name !== this.titleName) {
      this.titleName = name;
      this.title.textContent = name;
      this.scriptName.textContent = name;
      this.title.hidden = !name;
    }

    const f = id && db.faction(id),
      faction = (f && (localise(f.str('Text_ID')) || f.name)) || id || 'Unknown';
    if (faction !== this.factionName) {
      this.factionName = faction;
      this.ownerName.textContent = faction;
    }
    if (this.lastOwner !== id) {
      this.lastOwner = id;
      this.crestInk = id ? g.factionColor(id).slice(0, 3).map(c => Math.round(c * 255)) : null;
      this.owner.style.setProperty('--sc-owner-color', this.crestInk ? `rgb(${this.crestInk.join(' ')})` : '#aeb7be');
    }
    const known = String(!!id);
    if (this.owner.dataset.known !== known) this.owner.dataset.known = known;
    // Only known, mounted art is printed. An unreported owner, a faction with no
    // emblem in the mount, or an atlas that has not loaded yet leaves the name
    // alone rather than inventing a mark.
    const art = id ? emblemArt(f) : '',
      key = `${id}|${art}`;
    if (key === this.crestKey) return;
    this.crestKey = key;
    this.emblem.replaceChildren();
    this.emblem.hidden = !art;
    if (!art) return;
    const crest = document.createElement('span');
    crest.className = 'sc-owner-crest';
    crest.setAttribute('aria-hidden', 'true');
    crest.style.setProperty('--sc-crest-art', `url("${iconStencilUrl(art, this.crestInk)}")`);
    this.emblem.append(crest);
  }
  dockLens(rail, wide) {
    if (!rail.width) return;
    const size = wide ? Math.max(48,Math.min(84, innerHeight*.089)) : 48;
    this.dock = {size, x:Math.round(rail.left+Math.min(rail.width*.5,80)),
      y:Math.round(Math.min(innerHeight-size/2-32,rail.bottom+size/2+(wide?14:6)))};
  }
  aimLens(field) {
    const image = field?.globe.material.map.image;
    if (image !== this.source) {
      this.source = image;
      this.lens.dataset.ready = String(!!image);
      if (image) {
        const side = Math.min(image.width, image.height) / 1.6;
        this.print
          .getContext('2d')
          .drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, this.print.width, this.print.height);
      }
    }
    // Dissolve the instrument as its full-size tactical terrain comes into view.
    const opacity = Math.max(0, 1 - (field?.blend || 0) * 2.5),
      cue = this.surface.cue;
    if (this.opacity !== opacity) {
      this.opacity = opacity;
      cue.style.opacity = String(opacity);
    }

    const w = innerWidth,
      h = innerHeight,
      r = orbitRadius(w, h);
    this.fit(w, h);
    let x = w * 0.5,
      y = h * 0.5 - r * 0.54;
    if (field?.globe.source) {
      const g = field.globe,
        c = field.panorama;
      this.v.copy(g.portalAnchor).project(c);
      x = (this.v.x + 1) * w * 0.5;
      y = (1 - this.v.y) * h * 0.5;
    }
    const tx=Math.round(x), ty=Math.round(y), dock=this.dock;
    if (!dock) return;
    const {size}=dock; x=dock.x; y=dock.y;
    const key = `${x},${y},${size},${tx},${ty}`;
    if (key === this.targetKey) return;
    this.targetKey = key;
    const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy)||1;
    this.connector.firstElementChild.setAttribute('d',`M${x+dx/len*size*.5},${y+dy/len*size*.5} L${tx},${ty}`);
    this.connector.lastElementChild.setAttribute('cx',tx);
    this.connector.lastElementChild.setAttribute('cy',ty);
    const style = this.surface.cue.style;
    style.setProperty('--patch-x', Math.round(x) + 'px');
    style.setProperty('--patch-y', Math.round(y) + 'px');
    style.setProperty('--patch-size', size + 'px');
  }
}
