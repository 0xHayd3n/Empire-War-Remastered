import { loadTextureCanvas } from '../dds.js';
import { SurfacePortraits } from './surface-portraits.js';
import { surfaceSubject } from './surface-models.js';
import { poseRig } from './surface-placement-pose.js';
import { db } from '../gamedata.js';
import { companySpaceUnits } from './sim.js';
import { SurfacePortraitPrep } from './surface-portrait-prep.js';

const SIZE = 96;
export const tacticalPortraitModel = (type, land, bodies = []) => {
  if (!type) return null;
  const field = land ? 'Land_Model_Name' : 'Space_Model_Name';
  const subject = land && surfaceSubject(type, /structure|starbase/i.test(type.tag) ? 'building' : 'unit');
  const candidates = land ? [...subject.bodies, ...bodies] : spacePortraitBodies(type, bodies);
  const body = candidates.find(t => t?.str(field).trim() && !/^(none|null)$/i.test(t.str(field).trim()));
  if (!body) return null;
  return { file: body.str(field).trim(), kind: land ? subject.kind : 'ship', rig: land && poseRig(body) };
};

// Companies can produce a squadron rather than a renderable actor. Resolve
// the mounted formation before the unit exists, guarding against recursive XML.
function spacePortraitBodies(type, bodies) {
  const seen = new Set(),
    candidates = [type, ...bodies];
  for (let i = 0; i < candidates.length; i++) {
    const t = candidates[i];
    if (!t || seen.has(t)) continue;
    seen.add(t);
    candidates.push(
      ...companySpaceUnits(t),
      ...t
        .list('Squadron_Units')
        .map(n => db.type(n))
        .filter(Boolean)
    );
  }
  return [...seen];
}

// Start with the actual battle's forces and reserves, not every type from every
// installed profile. Prepared PNGs are local to the mount's revision/origin.
export async function prepareBattlePortraits(game) {
  const { setup, world: w } = game;
  const land = !!game.landBattle;
  if (setup.headless || setup.benchmark || setup.attract || setup.net || setup.shooterNet || typeof document === 'undefined') return;
  if (!document.querySelector('meta[name="swr-universal"], meta[name="swr-universal-playset"]')) return;
  game.portraitPrep ||= new SurfacePortraitPrep({ size: SIZE });
  const ready = land ? w.ready?.flat() : w.players?.flatMap(p => p.reinforcements);
  const orders = land ? setup.instant?.groundArmies : setup.instant?.armies;
  const candidates = [...w.squads, ...w.units].filter(u => !u.dead && (u.side ?? u.player?.id ?? -1) >= 0 && u.type);
  const hero = u => u.type?.bool('Is_Named_Hero') || u.type?.bool('Is_Generic_Hero');
  const bodies = u => (u.members || u.fighters || []).map(v => v?.type).filter(Boolean);
  const jobs = [
    ...candidates.filter(hero).map(u => tacticalPortraitModel(u.type, land, bodies(u))),
    ...candidates.filter(u => !hero(u)).map(u => tacticalPortraitModel(u.type, land, bodies(u))),
    ...(ready || []).map(t => tacticalPortraitModel(t, land)),
    ...(orders?.flat() || []).map(n => tacticalPortraitModel(db.type(n), land))
  ];
  game.portraitReport = await game.portraitPrep.prepare(jobs.filter(Boolean), { land: !!land });
}

// Prefer a saved still; use mounted atlas/loose art during a cache miss. A
// recycled slot can never receive a pending texture from the previous unit.
export class TacticalPortraits {
  constructor(prep = null) {
    this.prep = prep;
    this.slots = new WeakMap();
    this.textures = new Map();
    this.buildStills = new Map();
    this.buildTail = Promise.resolve();
  }

  // The opening roster does not include every type that can be built later.
  // A cold queue card requests one saved still through the same catalogue and
  // baker; simultaneous slots for the same model share that request.
  prepareBuildStill(model, key, land) {
    if (!this.prep) return null;
    if (!this.buildStills.has(key)) {
      const job = this.buildTail
        .then(async () => {
          if (this.dead) return '';
          await this.prep.whenIdle();
          if (!this.dead && !this.prep.url(key)) await this.prep.prepare([model], { land, limit: 1 });
          return this.dead ? '' : this.prep.url(key);
        })
        .catch(() => '');
      this.buildStills.set(key, job);
      this.buildTail = job;
    }
    return this.buildStills.get(key);
  }

  texture(name) {
    const key = name.trim().toUpperCase();
    if (!this.textures.has(key)) this.textures.set(key, this.readTexture(name));
    return this.textures.get(key);
  }

  async readTexture(name) {
    try {
      const cv = await loadTextureCanvas(name, { maxEdge: 96, readback: true });
      if (!cv) return '';
      const thumb = document.createElement('canvas');
      const scale = Math.min(1, 96 / Math.max(cv.width, cv.height));
      thumb.width = Math.max(1, Math.round(cv.width * scale));
      thumb.height = Math.max(1, Math.round(cv.height * scale));
      const ctx = thumb.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(cv, 0, 0, thumb.width, thumb.height);
      const data = ctx.getImageData(0, 0, thumb.width, thumb.height).data;
      return data.some((channel, i) => i % 4 === 3 && channel > 16) ? thumb.toDataURL() : '';
    } catch {
      return '';
    }
  }

  bind(node, { type, atlas, name, memberAtlas = '', fallback, land, bodies, models, building = false }) {
    const old = this.slots.get(node);
    if (
      old &&
      old.type === type &&
      old.atlas === atlas &&
      old.name === name &&
      old.memberAtlas === memberAtlas &&
      old.land === land &&
      old.body === bodies?.[0] &&
      old.models === models &&
      old.building === building
    )
      return;
    this.stills?.release(node);
    const request = { type, atlas, name, memberAtlas, land, body: bodies?.[0], models, building };
    this.slots.set(node, request);
    const paint = (url, source, mask = url) => {
      node.style.backgroundImage = url ? `url("${url}")` : 'none';
      node.parentElement?.style.setProperty('--slot-portrait', mask ? `url("${mask}")` : 'none');
      node.dataset.artSource = source;
    };
    const model = models && tacticalPortraitModel(type, land, bodies);
    const key = model && SurfacePortraits.key(model.file, null, model.kind, model.rig);
    const prepared = key && this.prep?.url(key);
    if (prepared) {
      paint(prepared, 'prepared');
      return;
    }
    // A member icon is a usable placeholder, but the selected type's authored
    // loose texture takes precedence when it isn't in the shared atlas.
    paint(atlas || memberAtlas || fallback, atlas ? 'atlas' : memberAtlas ? 'member-atlas' : type ? 'fallback' : 'empty');
    const liveStill = () => {
      if (this.dead || this.slots.get(node) !== request || !model) return;
      (this.stills ||= new SurfacePortraits({ size: SIZE, limit: 24 })).bind(node, model.file, null, model.kind, model.rig, ready => {
        if (ready === true && this.slots.get(node) === request) paint('', 'model', node.querySelector('.surface-portrait')?.src);
      });
    };
    if (building && key) {
      const task = this.prepareBuildStill(model, key, land);
      if (task) void task.then(url => {
        if (this.dead || this.slots.get(node) !== request) return;
        if (url) paint(url, 'prepared');
        else liveStill();
      });
      else liveStill();
    }
    if (!type || atlas || (memberAtlas && !name)) return;
    const resolve = async () => {
      const url = name && (await this.texture(name));
      if (this.dead || this.slots.get(node) !== request || ['prepared', 'model'].includes(node.dataset.artSource)) return;
      if (url) {
        paint(url, 'texture');
        return;
      }
      if (building || memberAtlas || !model || this.prep) return;
      (this.stills ||= new SurfacePortraits({ size: SIZE, limit: 24 })).bind(node, model.file, null, model.kind, model.rig, ready => {
        if (this.slots.get(node) !== request) return;
        if (ready === true) paint('', 'model', node.querySelector('.surface-portrait')?.src);
        else if (ready === false) paint(fallback, 'fallback');
      });
    };
    void resolve();
  }

  release(node) {
    if (!node) return;
    this.slots.delete(node);
    this.stills?.release(node);
  }

  dispose() {
    this.dead = true;
    this.stills?.dispose();
    this.textures.clear();
    this.buildStills.clear();
  }
}
