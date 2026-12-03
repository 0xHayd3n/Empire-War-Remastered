// A scriptless, inert viewport keeps the native HUD selectors and IDs local.
// Never borrow a live node: native controls still belong to the battle behind Settings.
import { CommandBar, iconNameFor, loadHudAssets } from './hud.js';
import { loadGalacticHudAssets } from './galactichud.js';
import { deckBindings } from './deckbindings.js';
import { CommandDeck } from './commanddeck.js';
import { decorateBattleLineSlot } from './battleline-roster.js';
import { readLayout } from './interfacelayout.js';
import { iconUrl } from '../icons.js';
import { loadTextureCanvas } from '../dds.js';
import { portraitClass } from './portraitclass.js';
import { copyPortraitArt, markPortrait } from './portraitbadge.js';
import { syncPortraitPreference } from './viewpreferences.js';
import { db } from '../gamedata.js';

const assets = new Map();
function load(mode, faction) {
  const key = (mode === 'galaxy' ? 'galaxy:' : 'tactical:') + faction;
  if (!assets.has(key))
    assets.set(
      key,
      (mode === 'galaxy' ? loadGalacticHudAssets : loadHudAssets)(faction).catch(e => {
        assets.delete(key);
        throw e;
      })
    );
  return assets.get(key);
}
function viewport(stage, width, height, signal) {
  const frame = document.createElement('iframe');
  frame.title = 'Read-only game HUD';
  frame.tabIndex = -1;
  frame.inert = true;
  frame.setAttribute('sandbox', 'allow-same-origin');
  Object.assign(frame.style, { width: width + 'px', height: height + 'px' });
  stage.append(frame);
  const doc = frame.contentDocument;
  const ready = Promise.all(
    ['typography.css', 'ui-theme.css', 'style.css', 'command-deck.css', 'portrait-badges.css'].map(
      file =>
        new Promise(resolve => {
          const link = doc.createElement('link');
          link.rel = 'stylesheet';
          link.href = new URL('../../' + file, import.meta.url).href;
          link.onload = link.onerror = resolve;
          doc.head.append(link);
        })
    )
  );
  doc.body.className = 'original-hud';
  doc.body.inert = true;
  doc.body.style.cssText = 'background:transparent;overflow:hidden;margin:0';
  doc.documentElement.style.background = 'transparent';
  const resize = () => {
    frame.style.transform = `translate(-50%, -50%) scale(${Math.min(stage.clientWidth / width, stage.clientHeight / height)})`;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();
  signal.addEventListener('abort', () => ro.disconnect(), { once: true });
  return { doc, ready };
}
function copyHud(source, doc) {
  const copy = doc.importNode(source, true);
  const dest = [copy, ...copy.querySelectorAll('*')],
    src = [source, ...source.querySelectorAll('*')];
  for (let i = 0; i < src.length; i++) {
    const a = src[i],
      b = dest[i];
    if (a.dataset?.glyph || a.dataset?.portraitImage) copyPortraitArt(a, doc);
    if (a.tagName === 'CANVAS' && a.width && a.height) b.getContext('2d').drawImage(a, 0, 0);
    // The geometry editor uses additive animations on top of the authored CSS.
    if (a.getAnimations().length) {
      const css = getComputedStyle(a);
      for (const k of ['translate', 'scale', 'opacity', 'filter']) b.style[k] = css[k];
    }
  }
  return copy;
}
export async function layoutPreview(stage, game, mode, signal) {
  if (signal.aborted || !stage.isConnected) return;
  const deck = (game.ui?.bar || game.ui)?.commandDeck;
  const live = deck?.mode === mode && deck.bar.root.isConnected;
  const { doc, ready } = viewport(stage, live ? innerWidth : 1024, live ? innerHeight : 768, signal);
  await ready;
  if (signal.aborted) return;
  const hud = doc.createElement('div');
  hud.id = 'hud';
  doc.body.append(hud);
  syncPortraitPreference(doc);
  if (live) {
    const refresh = () => {
      doc.body.className = document.body.className;
      const nodes = [deck.bar.root, ...document.querySelectorAll('#hero_good,#hero_evil,#sidebar,#reinforceWin')].filter(
        n => n === deck.bar.root || !deck.bar.root.contains(n)
      );
      hud.replaceChildren(...nodes.map(n => copyHud(n, doc)));
    };
    return { update: refresh, caption: 'Current command bar' };
  }
  const faction = game.human?.factionName || [...db.factions.values()].find(f => f.bool('Is_Playable') && !f.bool('Is_Neutral'))?.name;
  if (!faction) return;
  const data = await load(mode, faction);
  if (signal.aborted || !data) return;
  const root = doc.createElement('div');
  root.id = 'cmdbar';
  hud.append(root);
  const bar = CommandBar.artwork(root, data, faction),
    galaxy = mode === 'galaxy';
  bar.plate = doc.createElement('canvas');
  bar.plate.className = 'plate';
  root.append(bar.plate);
  const plate = bar.drawFaceplate({ still: true, splitTop: galaxy, exclude: galaxy ? ['RADAR_GALACTIC'] : [] });
  for (const [id, binding] of deckBindings) if (bar.rect(id)) bar.button(id, { title: binding.label });
  const radarId = galaxy ? 'radar_galactic' : 'radar',
    mesh = bar.shell.get(radarId.toUpperCase());
  if (mesh) {
    const radar = bar.place(doc.createElement('div'), radarId);
    radar.className = galaxy ? 'galactic-radar' : '';
    if (!galaxy) radar.id = 'minimap';
    root.append(radar);
    if (mesh.texture) {
      const img = await loadTextureCanvas(bar.skinTexture(mesh.texture)).catch(() => null);
      if (img) {
        const scan = bar.place(doc.createElement('canvas'), radarId);
        scan.className = galaxy ? 'galactic-radar-scan' : 'scan';
        scan.width = img.width;
        scan.height = img.height;
        scan.getContext('2d').drawImage(img, 0, 0);
        root.append(scan);
      }
    }
  }
  // Populate a few real slots, only with portraits supplied by this mount.
  let i = 0;
  for (const type of db.types.values()) {
    if (
      !type.list('Affiliation').some(n => n.toUpperCase() === faction.toUpperCase()) ||
      !type.str(mode === 'land' ? 'Land_Model_Name' : 'Space_Model_Name')
    )
      continue;
    const img = iconUrl(iconNameFor(type));
    if (!img || !portraitClass(type)) continue;
    const id = (galaxy ? 'b_create_' : 's_select_') + String(i).padStart(2, '0');
    if (!bar.rect(id)) break;
    let cell;
    if (galaxy) {
      cell = bar.button(id, { iconName: iconNameFor(type) });
      cell.classList.add('galactic-build');
    } else {
      cell = bar.place(doc.createElement('div'), id);
      cell.className = 'hslot on';
      const icon = doc.createElement('i');
      icon.className = 'ic';
      const art = `url("${img}")`;
      icon.style.backgroundImage = art;
      cell.style.setProperty('--slot-portrait', art);
      const health = doc.createElement('i');
      health.className = 'hbar hp';
      health.innerHTML = '<i style="width:100%"></i>';
      cell.append(icon, health);
      decorateBattleLineSlot(cell, { type }, faction);
      root.append(cell);
    }
    markPortrait(cell.querySelector('.ic') || cell, type);
    bar.slots.push(cell);
    if (++i === 4) break;
  }
  const hasPlate = await plate;
  if (signal.aborted || !hasPlate) return;
  const previewDeck = new CommandDeck(bar, mode);
  const name = db.faction(faction),
    label = name && db.t(name.str('Text_ID'));
  return {
    update: get => {
      const layout = readLayout(mode);
      for (const k of Object.keys(layout)) layout[k] = get(k) ?? layout[k];
      previewDeck.apply(layout);
    },
    caption: `${label || faction} · command bar sample`
  };
}
