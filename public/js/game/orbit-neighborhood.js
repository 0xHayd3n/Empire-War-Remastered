// A presentation-only view of the mounted map's galactic geography. TED planet
// and explicit battle locations outrank a filename inferred in the local mount.
const key = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function orbitalNeighborhood(setup, map, types, label = () => '') {
  const file = String(setup.mapFile || '').split(/[\\/]/).at(-1).toUpperCase();
  const site = String(setup.campaign?.planetType || setup.planetBattle?.id || map?.planet || '').trim();
  const names = [setup.campaign?.planetType, setup.planetBattle?.id, map?.planet].map(key).filter(Boolean);
  const rows = [];
  for (const type of types) {
    if (!/^planet$/i.test(type.tag) && !type.list('Behavior').some(v => /^planet$/i.test(v))) continue;
    const id = type.name;
    // Some Workshop charts declare interface markers as Planet objects.
    if (type.bool('In_Background') || /^(?:ICON|MARKER|DUMMY)_/i.test(id) || !type.has('Space_Tactical_Map')) continue;
    const position = type.vec('Galactic_Position', []);
    const display = label(type) || id.replaceAll('_', ' ');
    const tactical = type.str('Space_Tactical_Map').trim().split(/[\\/]/).at(-1).toUpperCase();
    if (id) rows.push({ id, name: display, pos: position.slice(0, 3), tactical });
  }
  const compare = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const exact = name => rows.filter(p => key(p.id) === name || key(p.name) === name).sort(compare)[0];
  let host = names.map(exact).find(Boolean);
  if (!host && file) {
    const matches = rows.filter(p => p.tactical === file);
    if (matches.length === 1) host = matches[0];
  }
  if (!host && file) {
    // Only leading location names bounded by filename tokens; don't match a
    // short planet name buried in another planet or mission name.
    const title = file.replace(/^_?(?:MP_|MOD_)?SPACE_(?:PLANET_)?/, '').replace(/\.TED$/, '').replace(/[^A-Z0-9]+/g, '_');
    const candidates = rows.flatMap(p => [p.id, p.name].map(n => ({ p, n: n.toUpperCase().replace(/[^A-Z0-9]+/g, '_') })))
      .filter(({ n }) => n.length >= 4 && (title === n || title.startsWith(n + '_')))
      .sort((a, b) => b.n.length - a.n.length || compare(a.p, b.p));
    host = candidates[0]?.p;
  }
  const positioned = p => p?.pos.length >= 2 && p.pos.slice(0, 2).every(Number.isFinite);
  if (positioned(host)) {
    const distance = p => Math.hypot(p.pos[0] - host.pos[0], p.pos[1] - host.pos[1]);
    const physical = p => key(p.id.replace(/_WW$/i, ''));
    const nearest = rows.filter(p => physical(p) !== physical(host) && key(p.name) !== key(host.name) && positioned(p) && distance(p) > 0.0001)
      .sort((a, b) => distance(a) - distance(b) || compare(a, b))[0];
    if (nearest) return { relation: 'neighbor', site: host.name, siteId: host.id, world: nearest.name, worldId: nearest.id,
      offset: [nearest.pos[0] - host.pos[0], nearest.pos[1] - host.pos[1]], distance: distance(nearest) };
  }
  // No atlas placement for this location. Do not assign a false named neighbor.
  return { relation: 'uncharted', site: host?.name || site || null, siteId: host?.id || null,
    world: null, worldId: null, map: file };
}
