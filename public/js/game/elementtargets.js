// Known surfaces are available before launch. Live parts use scoped, structural
// identities (not text, object IDs, user CSS or global document selectors).
const surfaces = {
  hud: ['#hud', 'Battle HUD'],
  bar: ['#cmdbar', 'Command bar'],
  radar: ['#minimap', 'Tactical minimap'],
  reinforcement: ['#reinforceWin', 'Reinforcement tray'],
  research: ['#sidebar', 'Research and weather'],
  heroesGood: ['#hero_good', 'Allied heroes'],
  heroesEvil: ['#hero_evil', 'Enemy heroes'],
  help: ['#encyc', 'Encyclopedia'],
  messages: ['#messages', 'Battle messages'],
  tooltip: ['#tooltip', 'Tooltip'],
  deck: ['.shared-command-deck', 'Universal command dock'],
  strip: ['.shared-command-context', 'Universal selection strip'],
  'top-bar': ['#topbar', 'Status bar'],
  selection: ['#selection', 'Selection'],
  queue: ['#queue', 'Queue'],
  build: ['#build', 'Construction'],
  pad: ['#padmenu', 'Build pad menu'],
  'galaxy-text': ['.galactic-screen-text', 'Script messages'],
  movie: ['.galactic-commandbar-movie', 'Command bar movie'],
  captions: ['.movie-caption', 'Movie captions'],
  weapon: ['.tactical-weapon-hud', 'Superweapon panel'],
  combat: ['.bf-combat', 'Combat HUD'],
  tickets: ['.bf-combat .bf-readout', 'Battle status'],
  reticle: ['.bf-combat .bf-reticle', 'Reticle'],
  compass: ['.bf-combat .sh-compass', 'Compass'],
  feed: ['.bf-combat .sh-feed', 'Battle feed'],
  kit: ['.bf-combat .bf-kit', 'Equipment'],
  health: ['.bf-combat .bf-hp', 'Health'],
  ammunition: ['.bf-combat .sh-wpn', 'Weapon and ammunition'],
  grenades: ['.bf-combat .bf-grenade', 'Grenades'],
  'local-radar': ['.bf-combat .sh-radar', 'Local radar'],
  hit: ['.bf-combat .sh-hit', 'Hit marker'],
  prompt: ['.bf-combat .bf-prompt', 'Interaction prompt'],
  vignette: ['.bf-combat .sh-vig', 'Damage vignette'],
  capture: ['.bf-combat .bf-capture', 'Capture indicator'],
  scope: ['.sh-scope', 'Scope overlay'],
  announcements: ['.sh-ann', 'Announcements'],
  map: ['.sh-bigmap', 'Battlefield map'],
  deployment: ['.sh-deploy', 'Deployment'],
  scoreboard: ['.sh-board', 'Scoreboard'],
  intro: ['.sh-intro', 'Battle intro'],
  banner: ['.sh-banner', 'Battle banner'],
  hints: ['.sh-hints', 'Hints'],
  victory: ['.sh-end', 'Results'],
  battleOptions: ['.sh-set', 'Battlefront options']
};
const battlefront = Object.keys(surfaces).slice(Object.keys(surfaces).indexOf('combat'));
const galaxyOnly = ['galaxy-text', 'movie'];
const modeSurfaces = mode =>
  Object.keys(surfaces).filter(
    k =>
      (!battlefront.includes(k) || mode === 'land') &&
      (!galaxyOnly.includes(k) || mode === 'galaxy') &&
      (!['reinforcement', 'research', 'radar', 'weapon', 'pad'].includes(k) || mode !== 'galaxy')
  );
export const keyOf = (...tokens) => JSON.stringify(tokens);
const safe = v => typeof v === 'string' && v.length > 0 && v.length <= 180 && !/[\u0000-\u001f]/.test(v);
// Keep the simulation canvas, boot/failure screens and the editor itself outside
// customization. A previously unknown in-game overlay can still contribute parts.
const excludeOverlay = '#view,#splash,#loading,#lobby,#briefFailure,.universal-settings,.dlg-veil,[data-universal-screen]';
const tags =
  /^(?:div|section|article|aside|header|footer|nav|main|summary|details|button|label|input|select|textarea|canvas|img|svg|video|span|small|strong|b|i|em|p|h[1-6]|ol|ul|li|a|progress|meter|table|tbody|tr|td|th|g|path|line|circle|rect|polygon|polyline|ellipse|text)$/;
const hudRoot = ':is(#hud,.native-panel,.script-shell,.tactical-weapon-hud)';
const attr = (k, v) => `[${k}="${CSS.escape(v)}" i]`;
export function targetSelector(key) {
  try {
    const [kind, id, sub, path] = JSON.parse(key);
    if (!safe(id)) return '';
    if (kind === 'hud')
      return `:is(${hudRoot} ${attr('data-component', id)},${hudRoot} ${attr('data-control', id)},.script-shell${attr('data-control', id)})`;
    if (kind === 'dialog') return '.dlg' + attr('data-layout-dialog', id);
    if (kind === 'field' && safe(sub)) return '.dlg' + attr('data-layout-dialog', id) + ' ' + attr('data-id', sub);
    if (kind === 'static' && Number.isInteger(sub))
      return '.dlg' + attr('data-layout-dialog', id) + ' ' + attr('data-layout-field', String(sub));
    if (kind === 'panel-art' && safe(sub)) return '.native-panel' + attr('data-layout-panel', id) + ' > ' + attr('data-panel-art', sub);
    if (kind === 'art') return '#cmdbar > ' + attr('data-layout-art', id);
    if (kind === 'surface') return Object.hasOwn(surfaces, id) ? surfaces[id][0] : '';
    if (kind !== 'part' || !Array.isArray(path) || path.length > 22) return '';
    let root =
      id === 'overlay' && safe(sub) && /^([#.])/.test(sub)
        ? `body > ${sub[0]}${CSS.escape(sub.slice(1))}:not(:is(${excludeOverlay}))`
        : id === 'native' && safe(sub)
          ? '.native-panel.' + CSS.escape(sub)
          : id === 'script' && safe(sub)
            ? '.script-shell' + attr('data-control', sub)
            : id === 'dialog' && safe(sub)
              ? '.dlg' + attr('data-layout-dialog', sub)
              : Object.hasOwn(surfaces, id)
                ? surfaces[id][0]
                : '';
    if (!root) return '';
    for (const [tag, cls, idx] of path) {
      if (!tags.test(tag) || (cls && !safe(cls)) || !Number.isInteger(idx) || idx < 1 || idx > 4096) return '';
      const type = tag + (cls ? '.' + CSS.escape(cls) : '');
      root += ` > ${type}:nth-child(${idx} of ${type})`;
    }
    return root;
  } catch {
    return '';
  }
}
export function elementTargets(mode, active) {
  const rows = [],
    roots = new Map(),
    seen = new Set();
  for (const id of modeSurfaces(mode)) {
    const [s, label] = surfaces[id],
      nodes = active ? [...document.querySelectorAll(s)] : [];
    rows.push({
      key: keyOf('surface', id),
      tag: battlefront.includes(id) ? 'Battlefront' : 'Panels',
      id,
      label,
      live: !!nodes.length,
      geometryOnly: true
    });
    nodes.forEach(n => roots.set(n, [id, '', label]));
  }
  if (!active) return rows;
  for (const node of document.querySelectorAll('.native-panel,.script-shell,.dlg[data-layout-dialog]')) {
    const dlg = node.dataset.layoutDialog,
      script = node.dataset.control,
      id = dlg ? 'dialog' : script ? 'script' : 'native',
      sub = dlg || script || [...node.classList].find(c => c !== 'native-panel');
    if (sub) roots.set(node, [id, sub, node.getAttribute('aria-label') || sub]);
    for (const name of node.layoutArtNames || [])
      rows.push({
        key: keyOf('panel-art', node.dataset.layoutPanel, name),
        tag: 'Artwork',
        id: name,
        label: name,
        parent: node.dataset.layoutPanel,
        live: !node.hidden,
        geometryOnly: true
      });
  }
  for (const n of document.body.children) {
    if (roots.has(n) || !tags.test(n.localName) || n.matches(excludeOverlay) || n.localName === 'svg' || n.localName === 'canvas') continue;
    const token = n.id ? '#' + n.id : n.classList[0] ? '.' + n.classList[0] : null;
    if (token) roots.set(n, ['overlay', token, n.getAttribute('aria-label') || token.slice(1)]);
  }
  const skip =
    'style,script,.universal-settings,.script-button-hit,.galactic-radar > [aria-hidden="true"]:first-child,.shared-command-deck:not([open]) > :not(summary)';
  function walk(node, desc, path, label) {
    if (path.length > 22) return;
    if ((!path.length && ['native', 'overlay'].includes(desc[0])) || (path.length && !node.dataset.layoutArt)) {
      const key = keyOf('part', desc[0], desc[1], path);
      if (!seen.has(key)) {
        seen.add(key);
        rows.push({
          key,
          tag: 'Live parts',
          id: label,
          label: node.getAttribute('aria-label') || node.title || label,
          parent: desc[2],
          live: true,
          geometryOnly: true
        });
      }
    }
    const counts = new Map();
    for (const c of node.children) {
      const tag = c.localName;
      if (!tags.test(tag)) continue;
      for (const token of ['', ...c.classList]) {
        const k = tag + '.' + token;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      if (roots.has(c) || c.matches(skip)) continue;
      // A repeated anonymous element is an authored slot, not a particular unit.
      const cls = c.classList[0] || '',
        name = tag + '.' + cls;
      const index = counts.get(name);
      const seg = [tag, cls, index];
      walk(c, desc, [...path, seg], `${label} / ${c.dataset.component || c.dataset.control || c.dataset.id || cls || tag} ${index}`);
    }
  }
  for (const [node, desc] of roots) walk(node, desc, [], desc[2]);
  return rows;
}
export const standardSurfaces = Object.keys(surfaces);
