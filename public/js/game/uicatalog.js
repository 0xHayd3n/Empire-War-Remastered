// Read only when the player opens the catalogue. Use the active mount's winning
// files and faction variants; no textures, Lua execution or second game mount.
import { parseXML } from '../xml.js';
import { fetchText, fetchBinary, findFiles } from '../vfs.js';
import { db, loadFileList } from '../gamedata.js';
import { parseALO } from '../alo.js';
import { parseRC } from './dialogs.js';
import { deckBindings } from './deckbindings.js';
import { itemKey } from './interfaceitems.js';

const upper = s => String(s || '').toUpperCase();
const pathOf = s => s.replaceAll('\\', '/');
const pretty = s => s.replace(/^(IDD_|IDC_|TEXT_TOOLTIP_)/i, '').replaceAll('_', ' ');
function translated(key) {
  if (!key) return '';
  const t = db.t(key);
  return t && t !== key ? t : '';
}
async function scan() {
  const [listed, xml, variants, rc] = await Promise.all([
    loadFileList('CommandBarComponentFiles.xml'),
    findFiles('^DATA\\\\XML\\\\COMMANDBAR\\\\[^\\\\]+\\\\[^\\\\]+\\.XML$'),
    findFiles('^DATA\\\\ART\\\\MODELS\\\\COMMANDBAR\\\\[^\\\\]+\\\\I_(TACTICAL|GALACTIC)_CONTROLS\\.ALO$'),
    fetchText('Data/Resources/GUIDialog/GUIDialogs.rc')
  ]);
  const files = [
    ...new Set([...(listed.length ? listed : ['CommandBarComponents.xml']).map(f => 'Data/XML/' + f), ...(xml || []).sort().map(pathOf)])
  ];
  let missingFiles = 0;
  const definitions = new Map(),
    mainFiles = { tactical: new Set(), galaxy: new Set() };
  for (const text of await Promise.all(files.map(fetchText))) {
    if (!text) {
      missingFiles++;
      continue;
    }
    for (const group of parseXML(text).children)
      for (const c of group.children) {
        if (!c.attrs.Name) continue;
        const id = upper(c.attrs.Name),
          file = c.val('Model_Name');
        definitions.set(id, { id, type: c.val('Type'), text: c.val('Associated_Text'), tip: c.val('Tooltip_Text').trim().split(/\s+/)[0] });
        if (file && (id === 'I_MAIN_SKIRMISH' || id === 'I_MAIN_COMMANDBAR'))
          mainFiles[id === 'I_MAIN_SKIRMISH' ? 'tactical' : 'galaxy'].add(file);
      }
  }
  mainFiles.tactical.add('i_tactical_controls.alo');
  mainFiles.galaxy.add('i_galactic_controls.alo');
  for (const path of variants || []) mainFiles[/I_TACTICAL_CONTROLS\.ALO$/i.test(path) ? 'tactical' : 'galaxy'].add(pathOf(path));
  const artwork = { tactical: new Set(), galaxy: new Set() };
  async function anchors(files, art) {
    const names = new Set(),
      paths = new Set(
        [...files].map(f => upper(/^(DATA[\\/])/i.test(f) ? pathOf(f) : 'Data/Art/Models/' + pathOf(f)).replace(/(?:\.ALO)?$/, '.ALO'))
      );
    for (const path of paths) {
      const buf = await fetchBinary(path, { keep: false });
      if (buf)
        for (const mesh of parseALO(buf, { outline: 'ui' }).meshes)
          if (mesh.name) {
            names.add(upper(mesh.name));
            if (!mesh.hidden && mesh.hasArt) art.add(upper(mesh.name));
          }
    }
    return names;
  }
  const [tactical, galaxy] = await Promise.all([anchors(mainFiles.tactical, artwork.tactical), anchors(mainFiles.galaxy, artwork.galaxy)]);
  const dialogs = rc ? parseRC(rc) : new Map();
  if (!definitions.size && !dialogs.size) throw Error('No mounted UI resources');
  // A mod may omit an entire shell or dialog set. Keep its remaining controls usable.
  return {
    definitions,
    dialogs,
    tactical,
    galaxy,
    artwork,
    partial: !!(missingFiles || !definitions.size || !dialogs.size || !tactical.size || !galaxy.size)
  };
}
let pending;
export function mountedUICatalog() {
  return (pending ||= scan().catch(e => {
    pending = null;
    throw e;
  }));
}

// RC files do not declare a gameplay mode. Label these as shared resources, not
// as screens guaranteed to open in every battle. Only the active game's binders
// can turn a declaration into a command.
export function catalogItems(catalog, mode, deck) {
  const anchors = mode === 'galaxy' ? catalog.galaxy : catalog.tactical;
  const live = new Map(),
    commands = new Set();
  const active = deck?.mode === mode;
  if (active) {
    for (const r of deck.controls.values()) commands.add(upper(r.id));
    for (const n of document.querySelectorAll(
      ':is(#hud,.native-panel,.script-shell,.tactical-weapon-hud) :is([data-component],[data-control])'
    )) {
      live.set(upper(n.dataset.component || n.dataset.control), n.getAttribute('aria-label') || n.title || '');
    }
  }
  const items = [],
    seen = new Set();
  for (const id of new Set([...catalog.definitions.keys(), ...live.keys(), ...commands])) {
    const def = catalog.definitions.get(id) || {},
      binding = deckBindings.get(id.toLowerCase());
    const main = anchors.has(id),
      script =
        mode === 'galaxy' &&
        /^(Button|TextButton)$/i.test(def.type) &&
        !/^(?:RADAR_GALACTIC$|QUEUE\d|B_(?:CREATE_|PLANET_TAB$|SPACE_TAB$|SCROLL_|DIAL$))/.test(id);
    // In-game the registered nodes, not XML guesses, are authoritative.
    const pin = active ? commands.has(id) : main && (!!binding || script);
    const tag = pin ? 'Commands' : live.has(id) || main ? 'HUD' : 'Other definitions';
    const component = active && deck.bar.comps?.get(id);
    const label =
      live.get(id) ||
      binding?.label ||
      translated(component ? component.val('Associated_Text') : def.text) ||
      translated(component ? component.val('Tooltip_Text').trim().split(/\s+/)[0] : def.tip) ||
      pretty(id);
    items.push({
      tag,
      label,
      id,
      key: itemKey('hud', id),
      pin,
      live: live.has(id) || commands.has(id),
      reference: tag === 'Other definitions',
      type: def.type || 'Control'
    });
  }
  for (const id of active && deck.bar.faceplateNames
    ? deck.bar.faceplateNames
    : catalog.artwork?.[mode === 'galaxy' ? 'galaxy' : 'tactical'] || []) {
    items.push({
      tag: 'Artwork',
      label: pretty(id),
      id,
      key: JSON.stringify(['art', id]),
      geometryOnly: true,
      live: !!deck?.bar?.faceplateNames?.has(id)
    });
  }
  for (const [id, d] of catalog.dialogs) {
    items.push({ tag: 'Dialog windows', id, label: pretty(id), key: itemKey('dialog', id) });
    for (const c of d.controls) {
      if (!c.id || c.id === '-1' || c.id === 'IDC_STATIC') {
        items.push({
          tag: 'Dialog controls',
          parent: id,
          id: `${c.kind} ${c.layoutIndex + 1}`,
          label: translated(c.text) || c.text || c.kind,
          key: JSON.stringify(['static', id, c.layoutIndex]),
          geometryOnly: true
        });
        continue;
      }
      const key = itemKey('field', id, c.id);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ tag: 'Dialog controls', id: c.id, label: translated(c.text) || pretty(c.id), parent: id, key });
    }
  }
  return items.sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}
