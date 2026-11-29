// Render the game's own UI with read-only example subjects. Don't launch a battle,
// draw a substitute for a missing asset, or imply a rule has a visible HUD effect.
import { db } from '../gamedata.js';
import { targetSelector } from './elementtargets.js';
import { markPortrait } from './portraitbadge.js';
import { portraitClass } from './portraitclass.js';
import { iconUrl, iconCanvasRect } from '../icons.js';
import { viewOptions as prefs } from './viewpreferences.js';

export function sceneType(key, mode, game, input) {
  if (key === 'portraitBadges' || key === 'portraitBadgeStyle') return 'portraits';
  if (key === 'pausePresentation') return input.value === 'frozen' ? 'frozenPause' : '';
  if (mode && key.startsWith('layout:')) {
    if (
      ['layout:heroes', 'layout:activity', 'layout:reserves', 'layout:priority'].includes(key) &&
      (game.ui?.bar || game.ui)?.commandDeck?.mode !== mode.dataset.layoutMode
    )
      return '';
    return 'layout';
  }
  if (mode && key.startsWith('geometry:')) {
    const deck = (game.ui?.bar || game.ui)?.commandDeck,
      selector = targetSelector(input.closest('[data-geometry-item]')?.dataset.geometryItem);
    if (
      deck?.mode === mode.dataset.layoutMode &&
      selector &&
      [...document.querySelectorAll(selector)].some(n => deck.bar.root.contains(n) && n.getClientRects().length)
    )
      return 'layout';
  }
  if (['barMode', 'barWidth', 'barShields'].includes(key)) return 'units';
  if (['radarScale', 'radarGrid', 'radarView', 'radarLine'].includes(key)) return 'radar';
  if (['labelScale', 'labelOutline', 'whiteNames'].includes(key)) return 'galaxy';
  if (['chaseReticle', 'chaseTip'].includes(key)) return 'pilot';
  if (key === 'radarTerrain' && !game.shooter?.game?.terrain) return '';
  if (
    [
      'radarZoom',
      'radarVisible',
      'radarNorth',
      'radarCone',
      'radarPins',
      'radarTerrain',
      'compassLabels',
      'compassPosts',
      'compassVisible'
    ].includes(key)
  )
    return 'navigation';
  if (
    [
      'sightScale',
      'sightOpacity',
      'sightSpread',
      'targetHealth',
      'crosshair',
      'Tickets lost per infantry casualty',
      'Tickets lost per vehicle casualty'
    ].includes(key)
  )
    return 'battlefront';
  return '';
}
const factions = () => [...db.factions.values()].filter(f => f.bool('Is_Playable') && !f.bool('Is_Neutral'));
const nameOf = t => db.t(t.str('Text_ID')) || t.name.replaceAll('_', ' ');
function color(f, key = 'Color') {
  const c = (f?.str(key) || '').trim().split(/[ ,]+/).map(Number);
  return c.length >= 3 ? c.slice(0, 3).map(n => n / 255) : [0.5, 0.5, 0.5];
}
function canvas(stage, cls, w, h) {
  const cv = document.createElement('canvas');
  cv.className = cls;
  cv.width = w;
  cv.height = h;
  stage.append(cv);
  return cv;
}

async function radarPreview(stage, game, signal) {
  const { Radar } = await import('./radar.js');
  const radar = new Radar();
  await radar.ready;
  if (signal.aborted || !radar.settings) return;
  const cv = canvas(stage, 'us-radar-sample', 180, 180),
    sides = factions()
      .slice(0, 2)
      .map((f, i) => {
        const [r, g, b] = color(f);
        return { id: i, team: i, bit: 1 << i, color: { r, g, b } };
      });
  if (!sides.length) return;
  const types = [];
  for (const t of db.types.values()) {
    if (!t.str('Space_Model_Name')) continue;
    const def = radar.of(t);
    if (def.show && (!def.icon || iconCanvasRect(def.icon))) types.push(t);
    if (types.length === 8) break;
  }
  if (!types.length) return;
  const units = Array.from({ length: 8 }, (_, i) => ({
    type: types[i % types.length],
    player: sides[(i >> 2) % sides.length],
    x: [16, 22, 35, 51, 65, 80, 69, 85][i],
    y: [23, 36, 34, 42, 68, 78, 57, 60][i],
    heading: i * 0.35
  }));
  const ui = {
    player: sides[0],
    world: { radarAlways: true, time: 0, min: { x: 0, y: 0 }, max: { x: 100, y: 100 }, units },
    r: { width: 100, height: 100, pickGround: (x, y) => ({ x: 20 + x * 0.52, y: 64 - y * 0.41 }) }
  };
  const { mountRadarFrame } = await import('./previewradarframe.js');
  await mountRadarFrame(stage, cv, game.human?.factionName || factions()[0]?.name || '', signal);
  if (signal.aborted) return;
  const update = () => radar.draw(cv, ui, 0),
    ro = new ResizeObserver(update);
  ro.observe(cv);
  signal.addEventListener('abort', () => ro.disconnect(), { once: true });
  return { update, caption: 'Space minimap · sample contacts' };
}
async function unitPreview(stage, game, signal) {
  const [{ UI, paintSpaceVitals }, { loadHudAssets }] = await Promise.all([import('./ui.js'), import('./hud.js')]);
  const types = [];
  for (const t of db.types.values())
    if (
      t.str('Space_Model_Name') &&
      (t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero') || t.bool('Show_Hero_Head')) &&
      iconCanvasRect(t.str('Icon_Name'))
    ) {
      types.push(t);
      if (types.length === 3) break;
    }
  if (!types.length) return;
  const hudAssets = await loadHudAssets(game.human?.factionName || '');
  if (signal.aborted) return;
  const view = Object.assign(Object.create(UI.prototype), { game: { hudAssets }, world: {} }),
    grab = view.grabBar();
  const units = Array.from({ length: 3 }, (_, i) => {
    const type = types[i % types.length],
      [r, g, b] = color(db.faction(type.list('Affiliation')[0]));
    return {
      type,
      player: {
        id: 0,
        _hex:
          '#' +
          [r, g, b]
            .map(c =>
              Math.round(c * 255)
                .toString(16)
                .padStart(2, '0')
            )
            .join('')
      },
      selected: i === 1,
      healthFrac: i === 0 ? 0.48 : 1,
      maxShield: 100,
      shield: i === 0 ? 60 : 100
    };
  });
  const cv = canvas(stage, 'us-unit-sample', 320, 116),
    g = cv.getContext('2d'),
    size = grab?.blank ? Math.max(16, Math.round(grab.blank.w * grab.scale)) : 28,
    w = grab?.health ? Math.max(10, Math.round(grab.health.w * grab.healthScale)) : size;
  return {
    caption: 'Space HUD · damaged, selected and healthy units',
    update() {
      g.clearRect(0, 0, cv.width, cv.height);
      units.forEach((s, i) => {
        const x = 58 + i * 102;
        view.drawUnitIcon(g, s, x, 49, false, size);
        paintSpaceVitals(g, s, s.selected, x, 49 + size / 2 + 9, w);
      });
    }
  };
}
async function labelPreview(stage, signal) {
  const [{ loadHudAssets }, { loadComponentFont }, { dialogFontPixels, uiTextHeight }, { drawNameGlyphs, mapLabelStyle, planetNameStyle }] =
    await Promise.all([import('./hud.js'), import('../nativefont.js'), import('./dialogtext.js'), import('./galaxylabel.js')]);
  const style = planetNameStyle((await loadHudAssets())?.comps.get('G_PLANET_NAME')),
    face = style.fonts[0] || style.font;
  const planet = [...db.types.values()].find(
    t => t.list('Behavior').some(k => k.toUpperCase() === 'PLANET') && t.str('Text_ID') && nameOf(t)
  );
  if (!planet) return;
  const name = nameOf(planet).toUpperCase(),
    font = await loadComponentFont(face, dialogFontPixels(uiTextHeight(), style.pt));
  if (!font) return;
  await font.ensure(name);
  if (signal.aborted) return;
  const f = factions()[0],
    ink = color(f, f?.str('Display_Font_Color') ? 'Display_Font_Color' : 'Color'),
    cv = canvas(stage, 'us-label-sample', 320, 120),
    ctx = cv.getContext('2d'),
    cache = new Map();
  return {
    caption: 'Galaxy map · ' + nameOf(planet),
    update() {
      ctx.clearRect(0, 0, 320, 120);
      drawNameGlyphs(cache, ctx, name, face, { ...mapLabelStyle(style), center: true }, prefs.whiteNames ? [1, 1, 1] : ink, 160, 60, 1.5);
    }
  };
}
async function combatSurface(stage) {
  // Geometry editing and live HUD lookups must never discover the sample.
  const shadow = stage.attachShadow({ mode: 'open' }),
    skin = document.createElement('link');
  skin.rel = 'stylesheet';
  skin.href = new URL('../../battlefront-hud.css', import.meta.url).href;
  const ready = new Promise(resolve => {
    skin.onload = skin.onerror = resolve;
  });
  const root = document.createElement('div');
  root.className = 'bf-combat';
  const style = document.createElement('style');
  style.textContent = `.bf-combat{position:absolute;inset:0;container-type:size}.bf-readout{width:94%;top:5%;font-size:clamp(6px,3cqw,14px)}.bf-reticle{top:60%;max-width:60%;max-height:65%}.bf-combat .sh-radar{--disc:min(90cqh,68cqw);--gutter:4%;}.bf-combat .sh-compass{position:absolute;bottom:2%;left:2%;width:60%;transform:none;--gutter:3%}`;
  shadow.append(skin, style, root);
  await ready;
  return root;
}
async function navigationPreview(stage, game, signal) {
  const { Shooter, radarBitmap, compassBitmap } = await import('./shooter.js');
  if (signal.aborted) return;
  const root = await combatSurface(stage);
  if (signal.aborted) return;
  const radar = canvas(root, 'sh-radar', radarBitmap, radarBitmap),
    compass = canvas(root, 'sh-compass', compassBitmap.w, compassBitmap.h),
    live = game.shooter;
  const at = live?.body || { x: 0, y: 0 },
    world = live?.world || {
      time: 0,
      wild: -1,
      ally: (a, b) => a === b,
      units: [
        { x: -64, y: 90, side: 0, heading: 1 },
        { x: 134, y: 92, side: 1, heading: 2 }
      ],
      points: [
        { x: 320, y: 140, side: 0, reinforce: true },
        { x: 1300, y: -730, side: 1, reinforce: true }
      ]
    };
  const view = Object.assign(Object.create(Shooter.prototype), {
    world,
    game: live?.game || { camera: { fov: 55, aspect: 16 / 9 } },
    me: live?.me || 0,
    body: at,
    yaw: live?.yaw ?? 0.44,
    radar,
    compass,
    hurtMarks: [],
    letters: new Map(),
    teams: [],
    groundImage: () => live?.groundImage()
  });
  return {
    caption: live ? 'Battlefront · current navigation HUD' : 'Battlefront · sample contacts and posts',
    update(get) {
      view.cfg = Object.fromEntries(
        ['radarZoom', 'radarNorth', 'radarCone', 'radarTerrain', 'radarPins', 'compassLabels', 'compassPosts'].map(k => [k, get(k)])
      );
      radar.hidden = !get('radarVisible');
      compass.hidden = !get('compassVisible');
      if (!radar.hidden) view.drawRadar(at);
      if (!compass.hidden) view.drawCompass(at);
    }
  };
}
async function battlefrontPreview(stage, signal) {
  const [{ BattleReticle, reticleDiameter }, { BattleReadout }, { factionBadge }] = await Promise.all([
    import('./battle-reticle.js'),
    import('./combat-hud.js'),
    import('./faction-badges.js')
  ]);
  if (signal.aborted) return;
  const root = await combatSurface(stage);
  if (signal.aborted) return;
  const sight = new BattleReticle(root),
    readout = new BattleReadout(root, factionBadge),
    fs = factions(),
    type = [...db.types.values()].find(t => t.tag === 'GroundInfantry' && t.str('Text_ID'));
  const subject = type ? { type, health: 68, maxHealth: 100 } : null;
  return {
    caption: 'Battlefront HUD · sample encounter',
    update(get, key) {
      const cost = key.startsWith('Tickets lost per ') ? Number(get(key)) : 0;
      readout.tickets(fs.slice(0, 2).map((f, i) => ({ mine: i === 0, t: i === 0 ? 100 - cost : 100, names: [f.name] })));
      const target = readout.aim(subject, nameOf, false, false, 0, get('targetHealth'));
      sight.draw(
        target,
        get('crosshair'),
        reticleDiameter(420, 42, get('sightSpread'), get('sightScale')),
        0.48,
        false,
        get('sightOpacity')
      );
    }
  };
}
export async function createScene(type, stage, game, mode, signal) {
  if (type === 'portraits') {
    const row = document.createElement('div'), seen = new Set();
    row.className = 'us-portrait-samples';
    for (const t of db.types.values()) {
      const icon = t.str('Icon_Name');
      if (!iconCanvasRect(icon) || !t.list('Affiliation').length) continue;
      const key = portraitClass(t);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const tile = document.createElement('div');
      tile.style.backgroundImage = `url("${iconUrl(icon)}")`;
      markPortrait(tile, t);
      row.append(tile);
      if (seen.size === 3) break;
    }
    if (!seen.size) return;
    stage.append(row);
    return { update() {}, caption: 'Portraits from the active game or mod' };
  }
  if (type === 'frozenPause') return (await import('./pauseview.js')).frozenPauseSample(stage);
  if (type === 'layout') return (await import('./previewlayout.js')).layoutPreview(stage, game, mode, signal);
  if (type === 'pilot') return (await import('./chasesight.js')).pilotPreview(stage);
  if (type === 'navigation') return navigationPreview(stage, game, signal);
  if (type === 'radar') return radarPreview(stage, game, signal);
  if (type === 'units') return unitPreview(stage, game, signal);
  if (type === 'galaxy') return labelPreview(stage, signal);
  if (type === 'battlefront') return battlefrontPreview(stage, signal);
}
