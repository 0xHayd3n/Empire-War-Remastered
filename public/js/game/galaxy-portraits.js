// Read-only art for strategic contacts. A cache miss never loads an ALO,
// poses a unit, opens a GPU context or changes what intelligence can report.
import { db } from '../gamedata.js';
import { forceKind } from './galaxy.js';
import { heroProfile, rosterSubject } from './surface-roster-subject.js';
import { modelKey } from './surface-still-key.js';
import { SurfaceStillLibrary, stillLibraryMounted } from './surface-still-library.js';
import { characterKey, characterSlug } from './character-portrait-library.js';
import { warmCharacterPortraits } from './surface-reference-art.js';
import { viewOptions } from './viewpreferences.js';

function domainOf(type, hint) {
  switch (forceKind(type)) {
    case 'company': return 'unit'; // also when travelling aboard a transport
    case 'ground structure': return 'building';
    case 'station': case 'starship': case 'squadron': case 'orbital structure': return 'space';
    default: return hint;
  }
}

export class GalaxyPortraits {
  constructor() {
    this.subjects = new WeakMap();
    this.images = new Map();
    this.broken = new Set();
    this.loading = 0;
    if (!stillLibraryMounted()) return;
    this.library = new SurfaceStillLibrary();
    this.library.open().then(() => { this.subjects = new WeakMap(); });
    warmCharacterPortraits()?.then(lib => { this.characters = lib; this.subjects = new WeakMap(); });
  }

  // The map selects a display member to rank/label a stack, but the offline
  // tool captured the *strategic product*. Keep both instead of keying art by
  // the (often shared, sometimes missing) native icon name.
  get(product, member, hint, paint, owner) {
    if (!product || !viewOptions.galaxyUnitPortraits || this.dead || !(this.library?.size || this.characters?.size)) return null;
    let byPaint = this.subjects.get(product);
    if (!byPaint) this.subjects.set(product, byPaint = new Map());
    const lookup = [hint, member?.name, owner, ...paint].join('|');
    let urls = byPaint.get(lookup);
    if (!urls) {
      urls = new Set();
      const domain = domainOf(product, hint);
      const add = url => { if (url) urls.add(url); };
      // In simplified colours, the stack's base keeps the relative colour.
      // If its model hasn't been captured in that paint, use its owner's real one.
      const colours = new Set([owner, ...product.list('Affiliation')]);
      const profile = heroProfile(product, domain, rosterSubject(product, domain), member);
      for (const type of profile ? [] : new Set([product, member].filter(Boolean))) {
        const subject = rosterSubject(type, domain);
        if (!subject.file) continue;
        add(this.library?.get(modelKey({...subject, paint})));
        // A captured vessel may now belong to a minor faction for which the
        // companion never painted it. Only try its own declared liveries.
        for (const faction of colours) {
          const native = db.faction(faction)?.str('Color')?.trim().split(/[\s,]+/).map(Number).slice(0,3);
          if (native?.length === 3 && native.every(Number.isFinite)) add(this.library?.get(modelKey({...subject, paint:native.map(n=>n/255)})));
        }
      }
      const slug = characterSlug(profile, 'unit') || characterSlug(product, 'unit') || characterSlug(member, 'unit');
      if (slug) for (const source of profile ? ['databank'] : ['model','databank']) add(this.characters?.get(characterKey(slug,source)));
      byPaint.set(lookup, urls);
    }
    for (const url of urls) {
      if (this.broken.has(url)) continue;
      const entry = this.images.get(url);
      if (entry) {
        if (!entry.ready) return null;
        // Keep the visible working set. Old DOM backgrounds/composites do not
        // depend on retaining a decoded source in this map.
        this.images.delete(url); this.images.set(url, entry);
        return entry.image;
      }
      if (this.loading >= 6) return null; // the next map/HUD paint retries
      while (this.images.size >= 256) {
        const victim = [...this.images].find(([,e]) => e.ready);
        if (!victim) return null;
        this.images.delete(victim[0]);
      }
      const image = new Image(), item = {image, ready:false};
      this.images.set(url, item); this.loading++;
      image.decoding = 'async'; image.src = url;
      image.decode().then(() => { item.ready = true; }, () => {
        this.images.delete(url); this.broken.add(url);
      }).finally(() => { this.loading--; });
      return null;
    }
    return null;
  }

  dispose() {
    this.dead = true; this.library?.dispose(); this.images.clear(); this.broken.clear();
  }
}
