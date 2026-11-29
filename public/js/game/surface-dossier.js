// Surface dossier: the compact planet preview that sits under an existing title on the
// galaxy screen. It keeps its own dark image well, then prints the planet's whole public
// reading inline: the native Planet Info fields plus the authored description and history.
// It never owns a heading and never opens a second surface. Another faction's own
// economy, forces and production stay out: income is shown only once intelligence
// reports it, and ownership comes from the same fog-aware display the map uses.
import * as THREE from 'three';
import { db } from '../gamedata.js';
import { onLanguageChange } from '../language.js';
import { capturePlanet } from './planetinfo.js';
import { mountDossierArt } from './battleart.js';
import { afterSurfacePaint } from './surface-artqueue.js';
import { portraitBounds } from './planetportrait.js';
import { displayIncome, displayOwner, intelligence, unitVisible } from './galacticfog.js';

// Portrait capture. `rgb` must stay in step with `.sd-well`'s background colour in
// surface-command.css so the square globe plate disappears into the well.
const SHOT = { size: 512, fov: 32, fill: 0.92, rgb: [10, 16, 24] };
const MAX_SHOTS = 6;
const RETRY_MS = 2000;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

// db.text holds the mounted language's shipped strings. Reading it directly (rather than
// db.t's de-underscored fallback) keeps an unresolved key out of the preview.
const localise = id => {
  const key = (id || '').trim();
  if (!key) return '';
  return db.text.get(key.toUpperCase()) || '';
};

const planetName = p => (p && ((p.type && localise(p.type.str('Text_ID'))) || p.name)) || '';

// Field labels have no guaranteed localised constant of their own; use the shipped text when
// the mounted mod provides it and the plain word otherwise.
const label = (key, fallback) => db.text.get(String(key || '').toUpperCase()) || fallback;

// A Describe_* field holds a text key, or in some mods the authored sentence itself.
// Localise the key and keep literal prose; never print an unresolved TEXT_ key.
const authored = value => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  return localise(raw) || (/^TEXT_/i.test(raw) ? '' : raw);
};

// Native static fields decode escaped newlines and lists wrap as one block. Inline, each
// authored line becomes its own paragraph so no sentence is hidden behind a scrollbar.
const paragraphs = text =>
  text
    .split(/(?:\\n|\r?\n)/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const lines = (node, rows) => {
  rows.forEach((line, i) => {
    if (i) node.append(el('br'));
    node.append(document.createTextNode(line));
  });
};

// A campaign swap reuses planet indexes, so portraits are keyed by galaxy identity too.
const galaxies = new WeakMap();
let galaxySerial = 0;
const galaxyId = g => {
  if (!g) return 0;
  if (!galaxies.has(g)) galaxies.set(g, ++galaxySerial);
  return galaxies.get(g);
};

export class SurfaceDossier {
  constructor(game) {
    this.game = game;
    this.root = el('section', 'surface-dossier');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Surface dossier');
    this.well = el('div', 'sd-well');
    this.globe = el('img', 'sd-globe');
    this.globe.alt = '';
    this.globe.hidden = true;
    this.globe.decoding = 'async';
    this.wellEmpty = el('span', 'sd-well-empty', 'No planet portrait');
    this.wellEmpty.hidden = true;
    this.well.append(this.globe, this.wellEmpty);
    this.archiveCache = new WeakMap();
    this.fields = el('dl', 'sd-fields');
    this.sections = el('div', 'sd-sections');
    this.note = el('p', 'sd-note');
    this.note.hidden = true;
    this.summary = el('div', 'sd-summary');
    this.summary.append(this.well, this.fields, this.note);
    this.root.append(this.summary, this.sections);
    this.planet = null;
    this.own = false;
    this.id = '';
    this.stamp = '';
    this.revision = 0;
    this.generation = 0;
    this.portraitAlt = '';
    this.shownUrl = '';
    this.shots = new Map();
    this.pending = new Set();
    this.failures = new Map();
    this.dead = false;
    this.offLanguage = onLanguageChange(() => this.refresh());
  }

  // Called on the galaxy screen's own cadence: same planet and same state cost three
  // comparisons, no capture, no DOM write. Live income joins the state signature, so a
  // new structure or a lost planet updates the value without rebuilding every frame.
  show(planet, own, map = null) {
    if (this.dead || !planet || !Number.isInteger(planet.index)) {
      this.clear();
      return false;
    }
    const game = this.game,
      galaxy = game.galaxy;
    if (!galaxy?.planets?.[planet.index] || !galaxy.visibility) {
      this.clear();
      return false;
    }
    const id = `${galaxyId(galaxy)}|${planet.index}|${planet.destroyed ? 'd' : 'a'}`;
    if (id !== this.id) {
      this.id = id;
      this.planet = planet;
      this.generation++;
      this.stamp = '';
      this.shownUrl = null; // force the well to drop the previous world's globe
    } else this.planet = planet;
    this.own = !!own;
    const known = !!intelligence(galaxy, planet)?.discovered,
      data = this.read(planet, known),
      stamp = [id, this.own ? 1 : 0, known ? 1 : 0, this.revision, data.signature].join('|');
    if (stamp !== this.stamp) {
      this.stamp = stamp;
      this.fill(planet, data);
    }
    if (this.root.hidden) this.root.hidden = false;
    this.setArchive(known && !planet.destroyed && map?.sourcePath ? map : null, planet);
    if (!this.archive?.waiting && !this.archive?.shown) {
      this.portrait(planet);
      this.paintPortrait();
    }
    return true;
  }

  // The native Planet Info reading, gathered once per paint. Fog comes first: an unknown
  // world has no survey, and income exists only while intelligence reports it.
  read(p, known) {
    const rows = [],
      sections = [];
    let note = '',
      income = '',
      faction = null;
    if (!known) note = 'No surface survey for this world.';
    else {
      const g = this.game.galaxy,
        v = intelligence(g, p),
        describe = field => authored(p.type.str('Describe_' + field));
      const owner = v.ownerKnown ? displayOwner(g, p) : null;
      faction = owner ? db.faction(owner) : null;
      const factionName = faction ? localise(faction.str('Text_ID')) || faction.name : '';
      if (factionName) rows.push({ key: 'faction', label: label('TEXT_FACTION', 'Faction'), lines: [factionName] });
      if (v?.income) {
        const value = Math.round(displayIncome(g, p));
        income = `${value < 0 ? '-' : ''}$ ${Math.abs(value)}`;
        rows.push({ key: 'income', label: label('TEXT_ECONOMY_TOTAL_INCOME', 'Income'), lines: [income] });
      }
      for (const [field, fallback] of [
        ['Population', 'Population'],
        ['Wildlife', 'Wildlife'],
        ['Terrain', 'Terrain'],
        ['Weather', 'Weather']
      ]) {
        const body = paragraphs(describe(field));
        if (body.length) rows.push({ key: field.toLowerCase(), label: label('TEXT_' + field.toUpperCase(), fallback), lines: body });
      }
      const description = p.type.list('Encyclopedia_Text').flatMap(key => paragraphs(localise(key)));
      if (description.length) sections.push({ key: 'description', label: label('TEXT_DESCRIPTION', 'Description'), lines: description });
      for (const [field, key, fallback] of [
        ['Tactical', 'TEXT_TACTICAL_INFORMATION', 'Tactical information'],
        ['Advantage', 'TEXT_PLANETARY_ADVANTAGES', 'Planetary advantages'],
        ['History', 'TEXT_HISTORICAL_REFERENCE', 'Historical reference']
      ]) {
        const body = paragraphs(describe(field));
        if (body.length && body.join('\n') !== description.join('\n'))
          sections.push({ key: field.toLowerCase(), label: label(key, fallback), lines: body });
      }
      // Installed structures in the campaign's special land/space slots, not
      // production candidates, marker reservations or a count of unseen sites.
      const buildings = new Map();
      for (const [list, ground] of [
        [p.groundStructures, true],
        [p.orbitalStructures, false]
      ]) {
        if (ground && (!v.groundLevel || !p.type.bool('Planet_Surface_Accessible', true))) continue;
        for (const u of list || []) {
          if (!unitVisible(g, u, g.visibility.viewer, p, { ground, structure: true })) continue;
          const name = localise(u.type.str('Text_ID')) || u.type.name;
          buildings.set(name, 1 + (buildings.get(name) || 0));
        }
      }
      if (buildings.size)
        sections.push({
          key: 'buildings',
          label: label('TEXT_SPECIAL_STRUCTURES', 'Special buildings'),
          lines: [...buildings].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
        });
      if (!rows.length && !sections.length) note = 'Surface details unavailable.';
    }
    return {
      known,
      rows,
      sections,
      note,
      faction: faction?.name || '',
      color: faction?.vec('Color', [255, 255, 255, 255]) || [255, 255, 255, 255],
      signature: [faction?.name || '', income, ...(sections.find(s => s.key === 'buildings')?.lines || [])].join('|')
    };
  }

  clear() {
    const shown = !!this.planet || !this.root.hidden;
    this.generation++;
    this.clearArchive();
    this.planet = null;
    this.own = false;
    this.id = '';
    this.stamp = '';
    this.portraitAlt = '';
    this.shownUrl = '';
    if (!shown) return;
    this.root.hidden = true;
    this.root.dataset.own = '';
    this.root.dataset.known = '';
    this.root.style.removeProperty('--sd-owner-color');
    this.globe.hidden = true;
    this.globe.removeAttribute('src');
    this.globe.alt = '';
    this.wellEmpty.hidden = true;
    this.fields.replaceChildren();
    this.fields.hidden = false;
    this.sections.replaceChildren();
    this.sections.hidden = false;
    this.note.textContent = '';
    this.note.hidden = true;
  }

  // Rebuilds the wording against the mounted language. Language changes call this directly.
  refresh() {
    this.revision++;
    this.stamp = '';
    if (this.planet && !this.root.hidden) this.show(this.planet, this.own, this.archive?.map);
  }

  dispose() {
    if (this.dead) return;
    this.clear();
    this.dead = true;
    this.offLanguage?.();
    this.offLanguage = null;
    this.shots.clear();
    this.pending.clear();
    this.failures.clear();
    this.root.remove();
  }

  fill(p, data) {
    const name = planetName(p),
      [red, green, blue, alpha] = data.color;
    this.portraitAlt = name ? `${name} globe` : '';
    this.root.dataset.own = String(this.own);
    this.root.dataset.known = String(data.known);
    this.root.style.setProperty('--sd-owner-color', `rgba(${red},${green},${blue},${(alpha ?? 255) / 255})`);
    this.root.setAttribute('aria-label', name ? `${name} — ${this.own ? 'surface dossier' : 'terrain survey'}` : 'Surface dossier');
    this.fields.replaceChildren(
      ...data.rows.map(row => {
        const line = el('div', 'sd-row'),
          value = el('dd', 'sd-value');
        line.dataset.field = row.key;
        lines(value, row.lines);
        line.append(el('dt', 'sd-label', row.label), value);
        return line;
      })
    );
    this.fields.hidden = !data.rows.length;
    this.sections.replaceChildren(
      ...data.sections.map(section => {
        const box = el('section', 'sd-section');
        box.dataset.field = section.key;
        box.append(el('h3', 'sd-heading', section.label));
        for (const text of section.lines) box.append(el('p', 'sd-para', text));
        return box;
      })
    );
    this.sections.hidden = !data.sections.length;
    this.note.textContent = data.note;
    this.note.hidden = !data.note;
  }

  clearArchive() {
    this.archive?.host.remove();
    this.archive = null;
    delete this.well.dataset.shot;
    this.shownUrl = null;
  }

  setArchive(map, p) {
    if ((!map && !this.archive) || (this.archive?.map === map && this.archive?.planet === p)) {
      // Same selected field on a new language pass still needs the new alt wording.
      const image = map && this.archive?.shown ? this.archive.host.firstElementChild : null;
      if (image) image.alt = `${planetName(p)} — saved battlefield screenshot`;
      return;
    }
    this.clearArchive();
    if (!map) return;
    // One connected host per selection: a late decode cannot append to the next
    // world's well. The cache is scoped to the actual loaded field, not its filename.
    const host = el('div', 'sd-archive'),
      state = (this.archive = { map, planet: p, host, waiting: true, shown: false });
    this.globe.hidden = this.wellEmpty.hidden = true;
    this.well.append(host);
    const finish = image => {
      if (this.archive !== state || this.dead) return;
      state.waiting = false;
      state.shown = !!image;
      if (image) {
        image.alt = `${planetName(p)} — saved battlefield screenshot`;
        this.well.dataset.shot = 'photo';
        if (image.parentNode !== host) host.append(image);
      } else {
        host.hidden = true;
        this.portrait(p);
        this.paintPortrait();
      }
    };
    const cached = this.archiveCache.get(map);
    if (cached?.planet === p) {
      finish(cached.image);
      return;
    }
    mountDossierArt(host, { land: true, map, campaign: { planetType: p.type.name } })
      .then(ok => {
        if (this.archive !== state) return;
        const image = ok ? host.firstElementChild : null;
        this.archiveCache.set(map, { planet: p, image });
        finish(image);
      })
      .catch(() => finish(null));
  }

  shotKey(p) {
    return `${galaxyId(this.game.galaxy)}|${p.index}|${p.destroyed ? 'd' : 'a'}`;
  }

  // One capture per planet per campaign: never re-rendered while the section stays open.
  portrait(p) {
    const key = this.shotKey(p);
    // Text, leaders and cached art still fade with the camera. A cold secondary
    // photograph must not synchronously read the same GPU that is flying it.
    if (this.game.view?.dir || this.shots.has(key) || this.pending.has(key) || this.queuedShot === key) return;
    const now = performance.now();
    if (now - (this.failures.get(key) ?? -Infinity) < RETRY_MS) return;
    const inst = this.game.planetViews?.[p.index]?.inst,
      custom = inst && this.game.renderer ? this.captureOptions(inst) : null;
    if (!custom) {
      this.failures.set(key, now);
      return;
    }
    this.queuedShot = key;
    const generation = this.generation;
    afterSurfacePaint(this.globe, () => {
      this.queuedShot = null;
      if (this.dead || this.game.view?.dir || this.planet !== p || this.archive?.shown || this.archive?.waiting) return;
      this.pending.add(key);
      capturePlanet(this.game, p, custom)
        .then(url => this.remember(key, url, generation))
        .catch(() => this.remember(key, '', generation));
    });
  }

  remember(key, url, generation) {
    this.pending.delete(key);
    if (this.dead) return;
    if (url) this.shots.set(key, url);
    if (this.shots.size > MAX_SHOTS) this.shots.delete(this.shots.keys().next().value);
    if (url) this.failures.delete(key);
    else this.failures.set(key, performance.now());
    if (generation === this.generation && this.planet && this.shotKey(this.planet) === key) this.paintPortrait();
  }

  // Frames the mounted globe from its own bounds on the native loading-screen light, with a
  // dark well colour instead of the native gold plate.
  captureOptions(inst) {
    // Ignore billboard glow and editor bounds when framing the visible globe.
    const bounds = inst.box && !inst.box.isEmpty() ? inst.box.clone().applyMatrix4(inst.root.matrixWorld) : portraitBounds(inst);
    const half = bounds?.getSize(new THREE.Vector3()).multiplyScalar(0.5),
      radius = half ? Math.max(half.x, half.y, half.z) : 0;
    if (!(radius > 0) || !Number.isFinite(radius)) return null;
    const distance = radius / (SHOT.fill * Math.tan((SHOT.fov * Math.PI) / 360)),
      dir = db.constants.vec('Battle_Load_Planet_Direction', [0, 0.75, 0.55]),
      [x, y, z] = [dir[0] || 0, dir[1] || 0, dir[2] || 0],
      length = Math.hypot(x, y, z) || 1;
    return {
      size: SHOT.size,
      fov: SHOT.fov,
      eye: [(x / length) * distance, (y / length) * distance, (z / length) * distance],
      ambient: db.constants.vec('Battle_Load_Planet_Ambient', [0.1, 0.1, 0.13]),
      rgb: SHOT.rgb
    };
  }

  paintPortrait() {
    if (this.archive?.shown || this.archive?.waiting) return;
    const key = this.planet ? this.shotKey(this.planet) : '',
      url = (key && this.shots.get(key)) || '';
    if (url !== this.shownUrl) {
      this.shownUrl = url;
      if (url) {
        this.well.dataset.shot = 'globe';
        this.globe.src = url;
        this.globe.hidden = false;
      } else {
        this.globe.hidden = true;
        this.globe.removeAttribute('src');
        this.globe.alt = '';
      }
    }
    // A language pass keeps the same data URL but still needs the newly localised alt.
    if (url && this.globe.alt !== this.portraitAlt) this.globe.alt = this.portraitAlt;
    const hidden = !!url || !(key && this.failures.has(key));
    if (this.wellEmpty.hidden !== hidden) this.wellEmpty.hidden = hidden;
  }
}
