import { productionFloorWarning } from './galacticproduction.js';
import { db } from '../gamedata.js';
import { slotIcon } from './surface-markers.js';
import { iconUrl } from '../icons.js';
import { typeIcon } from './nativepanel.js';
import { stableSlots } from './planetoverview.js';
import { heroProfile, rosterSubject } from './surface-roster-subject.js';
import { viewOptions } from './viewpreferences.js';
import { markPortrait } from './portraitbadge.js';
import { SurfacePortraits } from './surface-portraits.js';
import { placeOfficialPortrait } from './surface-official-portrait.js';
import { referenceForTile, warmCharacterPortraits } from './surface-reference-art.js';
import { afterSurfacePaint } from './surface-artqueue.js';
import { forceKind } from './galaxy.js';
import { availableUnits, productionContext, productionBlock, productionCost, productionTime } from './galacticproduction.js';

const nameOf = t => db.t(t.str('Text_ID')) || t.name;
const reason = why => (why?.startsWith('TEXT_') ? db.t(why) : why);
const descriptionOf = type => {
  for (const t of [type, ...['Company_Units', 'Squadron_Units'].map(key => db.type(type.list(key)[0]))].filter(Boolean)) {
    const lines = t
      .list('Encyclopedia_Text')
      .map(id => db.text.get(id.toUpperCase()))
      .filter(Boolean);
    if (lines.length) return [...new Set(lines)].join(' ').replace(/\\n/g, ' ').trim();
  }
  const id = type.str('Encyclopedia_Unit_Class');
  return db.text.get(id.toUpperCase()) || 'No description supplied.';
};
const structures = new Set(['ground structure', 'orbital structure', 'station']);
const units = new Set(['company', 'starship', 'squadron']);
function node(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(text, act) {
  const b = node('button', text);
  b.type = 'button';
  b.onclick = act;
  return b;
}
function art(type) {
  const url = type && iconUrl(typeIcon(type));
  if (!url) return null;
  const img = node('img');
  img.alt = '';
  img.draggable = false;
  img.src = url;
  return img;
}

// Turn the floor across the globe, not the upright portrait or tactical pick target.
function wrapPad(tile, column, total) {
  const side = (column - (total - 1) / 2) / Math.max(1, (total - 1) / 2);
  tile.style.setProperty('--pad-turn', side * 19 + 'deg');
  tile.style.setProperty('--pad-arc', Math.abs(side) ** 1.7 * 9 + 'px');
}

// This dock reads the mounted production lists and issues the ordinary campaign orders.
// Site cards use TED object keys, never a building type or an index in the production list.
export class SurfaceConstruction {
  constructor(surface) {
    this.surface = surface;
    this.domain = 'ground';
    this.siteButtons = new Map();
    // Shared by every planet; decode one small lens while the campaign opens,
    // never block startup or predict which world's private roster will be seen.
    const pad = new Image();
    pad.src = new URL('../../art/surface-glass-pad.png', import.meta.url).href;
    pad.decode().catch(() => {});
    warmCharacterPortraits();
    this.portraits = new SurfacePortraits({ library: surface.game.mapPortraits?.library, bakeMissing: viewOptions.rosterPortraits === 'live' });
    this.portraits.openLibrary(); // look up the mount's capture index before the first planet focus
    const inferred = new WeakMap();
    this.indices = { get: u => u?.guiIndex ?? inferred.get(u), set: (u, i) => inferred.set(u, i) };
    this.root = node('section', null, 'sc-dock');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Planet production');
    this.mode = null;
    this.catalog = node('section', null, 'sc-catalog');
    this.catalog.hidden = true;
    this.heading = node('h2', null, 'sc-catalog-title');
    this.heading.tabIndex = -1;
    this.list = node('div', null, 'sc-build-cards');
    this.list.setAttribute('role', 'group');
    this.list.setAttribute('aria-label', 'Build options');

    this.picture = node('div', null, 'sc-item-picture');
    this.itemName = node('h3');
    this.description = node('p', null, 'sc-description');
    this.price = node('div', null, 'sc-price');
    this.confirm = button('Build', () => this.order());
    this.confirm.className = 'sc-confirm';
    const buy = node('div', null, 'sc-buy');
    buy.append(this.price, this.confirm);
    this.detail = node('div', null, 'sc-item-detail');
    this.detail.append(this.picture, this.itemName, this.description, buy);
    this.catalog.append(this.heading, this.detail, this.list);
    const sites = node('div', null, 'sc-site-area');
    this.summary = node('h2', 'Building sites');
    this.sites = node('div', null, 'sc-sites');
    sites.append(this.summary, this.sites);
    const jobs = node('div', null, 'sc-work');
    this.queueTitle = node('h2');
    this.queue = node('div', null, 'sc-queue');
    this.notice = node('span', null, 'sc-build-status');
    this.notice.setAttribute('role', 'status');
    jobs.append(this.queueTitle, this.queue, this.notice);
    this.root.append(this.catalog, sites, jobs);
    this.work = jobs;
    this.roster = node('section', null, 'sc-roster');
    this.roster.hidden = true;
    this.roster.setAttribute('aria-label', 'Planet slots');
    this.siteArea = sites;
    this.garrison = node('div', null, 'sc-site-area');
    this.unitTitle = node('h2', 'Garrison');
    this.unitTiles = node('div', null, 'sc-sites sc-garrison');
    this.garrison.append(this.unitTitle, this.unitTiles);
    // No fictitious ground capacity on an orbital-only world. These shortcuts open
    // the appropriate space catalog without adding a domain switch to every card.
    this.orbit = node('div', null, 'sc-orbital-slots');
    for (const [kind, label] of [
      ['units', 'Ships'],
      ['structures', 'Orbital structures']
    ]) {
      const b = button(label, () => this.open(kind, b));
      this.orbit.append(b);
    }
    this.roster.append(this.garrison, this.orbit);
  }
  present() {
    const s = this.surface,
      overview = s.active && s.own && !s.ground;
    this.orbit.hidden = s.landAccess;
    // Some script-only maps have no defender markers at all. Keep the real
    // garrison roster visible in placement rather than inventing map positions.
    const noSites = s.ground && s.own && !!s.field && !s.layout?.units.length && !!s.planet?.garrison.length;
    this.roster.hidden = !overview && !(s.tablet && noSites);
    const unitHost = noSites && !s.tablet ? this.root : this.roster;
    if (this.garrison.parentElement !== unitHost) unitHost.prepend(this.garrison);
    this.garrison.hidden = !s.landAccess || (noSites && !!this.mode);
    this.root.hidden = !s.active || !s.own;
    this.catalog.hidden = !this.mode;
    s.planetFace.hidden = !!this.mode;
    s.brief.dataset.page = this.mode || 'planet';
    const host = this.roster.hidden ? this.root : this.roster;
    if (this.siteArea.parentElement !== host) host.insertBefore(this.siteArea, host === this.roster ? null : this.work);
    this.siteArea.hidden = !s.landAccess || s.tablet || (host === this.root && !!this.mode);
  }
  open(kind, trigger) {
    const s = this.surface;
    if (!s.canOrder() || !['units', 'structures'].includes(kind)) return;
    // The fallback garrison can still offer production on a markerless map.
    // Open the actual orbital panel rather than focusing its hidden catalog.
    if (s.tablet) { s.setGround(false, false); s.showDepth(true); }
    if (trigger) this.opener = trigger;
    this.mode = kind;
    this.domain = s.landAccess ? 'ground' : 'space';
    this.selected = null;
    this.notice.textContent = '';
    this.choiceStamp = null;
    this.heading.textContent = kind === 'units' ? 'Build units' : 'Build structures';
    this.present();
    this.refresh(true);
    s.brief.scrollTop = 0;
    (this.list.querySelector('[aria-pressed="true"]') || this.heading).focus({ preventScroll: true });
  }
  close(restoreFocus = false) {
    const opener = this.opener;
    this.mode = this.selected = this.opener = null;
    this.portraits.release(this.picture);
    this.portraits.reset(this.list);
    this.detailKey = null;
    this.notice.textContent = '';
    this.present();
    this.refresh(true);
    this.surface.brief.scrollTop = 0;
    if (restoreFocus) (opener?.isConnected && opener.getClientRects().length ? opener : this.surface.name).focus({ preventScroll: true });
  }
  order() {
    const s = this.surface,
      type = this.selected;
    if (!s.canOrder() || !this.mode || !type) return;
    const current = this.options().find(o => o.type === type), planet = s.planet;
    if (current && !current.why && productionFloorWarning(s.game.galaxy,planet.index,s.game.me,type)) {
      return s.game.menus.confirm('Queue this build below the treasury reserve floor?', () => {
        if (s.planet === planet && this.selected === type && s.canOrder()) this.commitOrder(planet,type,true);
      }, false);
    }
    if (current?.why || !current) { this.notice.textContent = reason(current?.why || 'Unavailable here'); return; }
    this.commitOrder(planet,type,false);
  }
  commitOrder(planet,type,confirmed) {
    const s=this.surface, err = s.game.queueBuild(planet.index,type,confirmed);
    this.notice.textContent = reason(err) || `${nameOf(type)} queued.`;
    if (!err) {
      s.game.audio?.play(type.str('SFXEvent_Build_Started'));
      s.game.ui?.refresh();
    }
    this.refresh(true);
  }
  // Strategic slots exist before (and without) any tactical survey. A roster
  // order targets this campaign record/cell, never a guessed TED marker.
  garrisonBerths() {
    const {planet:p,landAccess}=this.surface;
    if (!landAccess) return [];
    const cap = Math.max(0, db.constants.num('Max_Ground_Forces_On_Planet', 10));
    return stableSlots(p.garrison, Math.max(cap,p.garrison.length), this.indices).map((cell,slot)=>({
      kind:'berth', key:'berth:'+slot, slot, record:cell?.unit, place:`Garrison slot ${slot+1}`
    }));
  }
  syncGarrison(slots) {
    const s = this.surface, p=s.planet;
    if (!s.landAccess) return;
    const cap = Math.max(0, db.constants.num('Max_Ground_Forces_On_Planet', 10));
    this.unitTitle.textContent = `Garrison · ${p.garrison.length}/${cap}`;
    const pads = s.game.overview?.ground ?? [],
      first = pads[0]?.mesh.rect;
    const columns = pads.filter(b => Math.abs(b.mesh.rect.y - first?.y || 0) < 3).length || 5;
    this.unitTiles.style.setProperty('--unit-cols', Math.min(slots.length || 1, columns));
    const stamp = slots.map(slot=>s.id(slot.record)).join('/');
    if (stamp === this.unitStamp) return;
    this.unitStamp = stamp;
    this.portraits.reset(this.unitTiles);
    this.unitTiles.replaceChildren();
    slots.forEach((slot, i) => {
      const rec = slot.record, name = rec ? nameOf(rec.type) : 'Empty garrison slot';
      const b = button('', e => {
        if (s.ignoreClick && e.detail) return;
        if (s.selection || rec) s.choose(slot.key);
        else this.open('units', b);
      });
      b.dataset.berth = slot.key;
      b.title = name;
      b.setAttribute('aria-label', `${name} · slot ${i + 1}${rec ? '' : ' · Build units'}`);
      b.dataset.unitSlot = String(i);
      wrapPad(b, i % columns, Math.min(columns, slots.length));
      b.style.setProperty('--rank-scale', String(Math.min(1, 0.88 + Math.floor(i / columns) * 0.12)));
      b.dataset.empty = String(!rec);
      if (rec) {
        const image = art(rec.type);
        if (image) b.append(image); // Never draw a generic slot bust over a company.
        else b.append(node('small', name));
      }
      if (rec) afterSurfacePaint(b, () => markPortrait(b, rec.type));
      b.append(node('span',null,'sc-glass-probe'));
      this.unitTiles.append(b);
      if (rec) this.portrait(b, rec.type, 'unit');
    });
  }
  portrait(b, type, kind, owner = this.surface.game.me) {
    const subject = rosterSubject(type, kind), profile = heroProfile(type, kind, subject);
    const file = profile ? '' : subject.file;
    placeOfficialPortrait(b, !file && kind === 'unit' ? typeIcon(type) : '', !!file);
    const reference = referenceForTile(b, profile || type, profile ? 'unit' : kind, file, !!profile);
    this.portraits?.bind(b, file, this.surface.game.factionColor(owner), subject.kind, subject.rig, reference);
  }
  reset() {
    this.portraits?.reset();
    this.next = 0;
    this.root.hidden = this.roster.hidden = this.catalog.hidden = true;
    this.mode = this.opener = this.selected = this.detailKey = null;
    this.picture.replaceChildren();
    this.unitStamp = null;
    this.unitTiles.replaceChildren();
    this.choiceStamp = this.queueStamp = null;
    this.notice.textContent = '';
    this.domain = 'ground';
    this.siteButtons.clear();
    this.sites.replaceChildren();
  }
  setLandAccess(access) {
    this.domain = access ? 'ground' : 'space';
    this.sites.parentElement.hidden = !access;
  }
  options() {
    if (!this.surface.landAccess && this.domain === 'ground') return [];
    const { game, planet: p } = this.surface,
      g = game.galaxy,
      owner = game.me,
      ctx = productionContext(g, p, owner),
      disabled = new Set((g.players.find(x => x.faction === owner)?.disabledTypes || []).map(n => n.toUpperCase()));
    return availableUnits(g, p.index, owner, this.domain)
      .filter(t => (this.mode === 'units' ? units : structures).has(forceKind(t)))
      .map(type => ({
        type,
        cost: productionCost(g, p, owner, type, ctx),
        time: Math.ceil(productionTime(g, p, owner, type, ctx)),
        why: disabled.has(type.name.toUpperCase()) ? 'Unavailable in this campaign' : reason(productionBlock(g, p.index, owner, type, ctx))
      }));
  }
  syncSites(rows) {
    const s = this.surface,
      p = s.planet;
    if (!s.landAccess) return;
    const capacity = Math.max(0, p.structureSlots ?? p.type.num('Special_Structures_Land', 3)),
      count = capacity; // Some Workshop organizers omit stock slot meshes. Capacity is campaign data.
    // Balance the last row instead of stranding the eighth site off-screen.
    const columns = max => Math.ceil(count / Math.max(1, Math.ceil(count / max))) || 1;
    this.sites.style.setProperty('--site-cols', columns(8));
    this.sites.style.setProperty('--site-cols-small', columns(5));
    const built = stableSlots(p.groundStructures, count, this.indices),
      vacant = rows.filter(r => !r.record && !r.site.fixed);
    // A strategic slot is not every possible TED location: prefer the record's actual primary
    // site; pair empty slots only with unoccupied general-purpose sites, never a shield marker.
    const mapped = built.map(slot =>
      slot
        ? (rows.find(r => r.record === slot.unit && r.site.type === slot.unit.type) ?? rows.find(r => r.record === slot.unit))
        : vacant.shift()
    );
    this.summary.textContent = `Building slots · ${p.groundStructures.length}/${capacity}`;
    const keep = new Set(mapped.flatMap((r, i) => [r?.key ?? 'unplaced:' + i]));
    for (const [key, b] of this.siteButtons)
      if (!keep.has(key)) {
        if (s.linked === key) s.linkSite(key, false);
        this.portraits.release(b);
        b.remove();
        this.siteButtons.delete(key);
      }
    const positions = built.map((_, n) => s.game.overview?.structures[n]?.mesh.rect.x ?? n);
    for (let i = 0; i < count; i++) {
      const record = built[i]?.unit;
      const r = mapped[i] || {
        key: 'unplaced:' + i,
        mark: '—',
        description: `${record ? nameOf(record.type) : 'Empty'}${s.loading ? '' : ' · No matching authored building site'}`,
        record
      };
      let b = this.siteButtons.get(r.key);
      if (!b) {
        b = button('', () => (b.dataset.empty === 'true' ? this.open('structures', b) : s.inspectSite(r.key, b._record)));
        b.dataset.siteKey = r.key;
        const enter = () => s.linkSite(r.key, true),
          leave = () => s.linkSite(r.key, false);
        b.onpointerenter = b.onfocus = enter;
        b.onpointerleave = b.onblur = leave;
        this.siteButtons.set(r.key, b);
      }
      if (this.sites.children[i] !== b) this.sites.insertBefore(b, this.sites.children[i] ?? null);
      const rank = positions.filter(x => x < positions[i]).length;
      b.style.order = String(rank);
      wrapPad(b, rank, count);
      b.disabled = !!record && !mapped[i] && !s.loading;
      b.setAttribute('aria-label', `Planet slot ${i + 1}: ${r.description}${record ? '' : ' · Build structures'}`);
      b.title = b.getAttribute('aria-label');
      if (b._record === r.record && b.dataset.mark === r.mark) continue;
      b._record = r.record;
      b.dataset.mark = r.mark;
      this.portraits.release(b);
      b.replaceChildren();
      const img = art(r.record?.type);
      b.append(img || slotIcon(r.record ? 'building' : 'foundation'),node('span',null,'sc-glass-probe'));
      afterSurfacePaint(b, () => markPortrait(b, b._record?.type));
      b.dataset.empty = String(!r.record);
      if (r.record) this.portrait(b, r.record.type, 'building', r.record.owner);
    }
  }
  refresh(force = false) {
    const s = this.surface,
      p = s.planet,
      game = s.game;
    if (!s.canOrder() || this.root.hidden) return;
    const now = performance.now(),
      jobs = p.production[this.domain].filter(q => q.owner === game.me);
    if (this.mode && (force || !this.next || now >= this.next)) {
      this.next = now + 600;
      const opts = this.options(),
        stamp = JSON.stringify([p.index, this.domain, this.mode, opts.map(o => [o.type.name, o.cost, o.time, o.why])]);
      if (!opts.some(o => o.type === this.selected)) this.selected = (opts.find(o => !o.why) || opts[0])?.type;
      if (this.choiceStamp !== stamp) {
        this.choiceStamp = stamp;
        const focused = this.list.contains(document.activeElement) ? document.activeElement.dataset.build : null;
        this.surface.brief.dataset.dense = String(opts.length > 16);
        this.portraits.reset(this.list);
        this.list.replaceChildren();
        for (const { type, cost, why } of opts) {
          const b = button('', () => {
            if (!s.canOrder() || s.planet !== p) return;
            if (!this.mode) return;
            this.selected = type;
            this.notice.textContent = '';
            this.refresh(true);
          });
          b.dataset.build = type.name;
          b.dataset.blocked = String(!!why);
          b.setAttribute('aria-label', `Preview ${nameOf(type)} · ${cost} credits`);
          b.title = [b.getAttribute('aria-label'), why].filter(Boolean).join(' — ');
          const img = art(type);
          const tile = node('span', null, 'sc-option-art');
          tile.append(img || slotIcon(this.mode === 'units' ? 'unit' : 'building'));
          this.portrait(tile, type, this.domain === 'space' ? 'space' : this.mode === 'units' ? 'unit' : 'building');
          afterSurfacePaint(tile, () => markPortrait(tile, type));
          b.append(tile, node('small', `$${cost}`));
          this.list.append(b);
          if (focused === type.name) b.focus({ preventScroll: true });
        }
        if (!opts.length) this.list.append(node('small', `No ${this.mode} available here.`));
      }
      for (const b of this.list.querySelectorAll('[data-build]'))
        b.setAttribute('aria-pressed', String(b.dataset.build === this.selected?.name));
      const selected = opts.find(o => o.type === this.selected);
      this.detail.hidden = !selected;
      if (selected) {
        const { type, cost, time, why } = selected;
        if (this.detailKey !== type) {
          this.detailKey = type;
          this.portraits.release(this.picture);
          this.picture.replaceChildren();
          const img = art(type);
          this.picture.append(img || slotIcon(this.mode === 'units' ? 'unit' : 'building'));
          this.itemName.textContent = nameOf(type);
          this.description.textContent = descriptionOf(type);
          this.portrait(this.picture, type, this.domain === 'space' ? 'space' : this.mode === 'units' ? 'unit' : 'building');
        }
        this.confirm.disabled = !!why;
        this.confirm.setAttribute('aria-label', `Build ${nameOf(type)}`);
        this.price.textContent = [`${cost} credits`, `${time}s`, why].filter(Boolean).join(' · ');
      }
    }
    const ids = jobs.map(q => String(s.id(q))), stamp = ids.join('/');
    const focused = document.activeElement;
    const oldIndex = stamp !== this.queueStamp && this.queue.contains(focused)
      ? Array.prototype.indexOf.call(this.queue.children, focused)
      : -1;
    this.work.hidden = !jobs.length && !this.notice.textContent;
    this.queueTitle.hidden = !jobs.length;
    this.queueTitle.textContent = `${this.domain === 'ground' ? 'Land' : 'Orbit'} queue · ${jobs.length}`;
    if (stamp !== this.queueStamp) {
      this.queueStamp = stamp;
      this.queue.replaceChildren();
      this.progress = [];
      if (!jobs.length) this.queue.append(node('small', 'Queue empty'));
      for (const job of jobs) {
        const pct = node('small'),
          b = button('', () => {
            if (s.canOrder() && s.planet === p && game.cancelBuild(p.index, job)) {
              game.audio?.play(job.type.str('SFXEvent_Build_Cancelled'));
              this.notice.textContent = `${nameOf(job.type)} cancelled.`;
              game.ui?.refresh();
              this.refresh(true);
            }
          });
        b.dataset.job = String(s.id(job));
        b.setAttribute('aria-label', `Cancel ${nameOf(job.type)}`);
        b.title = b.getAttribute('aria-label');
        b.append(node('span', nameOf(job.type)), pct);
        this.queue.append(b);
        this.progress.push(pct);
      }
      if (oldIndex >= 0) {
        // Keep the same job when it survives; otherwise the next job takes its slot.
        const same = ids.indexOf(focused.dataset.job);
        const target = jobs.length ? this.queue.children[same >= 0 ? same : Math.min(oldIndex, jobs.length - 1)] :
          (this.mode ? [this.list.querySelector('[aria-pressed="true"]'), this.heading] : [
            this.unitTiles.querySelector('button[data-empty="true"]'),
            this.sites.querySelector('button[data-empty="true"]:enabled'),
            this.orbit.querySelector('button')
          ]).find(el => el?.getClientRects().length) || s.name;
        target.focus({ preventScroll: true });
      }
    }
    jobs.forEach(
      (q, i) =>
        (this.progress[i].textContent = i
          ? 'Waiting'
          : `${game.paused ? 'Paused · ' : ''}${q.total ? Math.max(0, Math.round((1 - q.left / q.total) * 100)) : 100}%`)
    );
  }
}
