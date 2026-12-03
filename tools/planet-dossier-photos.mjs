// A dossier is an archive of the selected collection's named planet captures,
// not a tactical loading plate. Never scan other collections for a matching TED.
import fs from 'node:fs';
import path from 'node:path';
import { artRoot, photoKey, photoStore } from './workshop-battle-art.mjs';
import { mediaFile } from './workshop-media.mjs';

export function dossierPhotos(
  game,
  profile,
  root = artRoot(),
  catalog = root && path.join(path.dirname(root), 'planet-photo-collector', 'catalog')
) {
  if (!root || !/^(?:\d+|stock)$/.test(profile)) return null;
  try {
    const file = mediaFile(catalog, `${profile}.json`, 8 * 1024 * 1024);
    if (!file) return null;
    const { item, stack, rows } = JSON.parse(fs.readFileSync(file.file, 'utf8'));
    if (String(item) !== profile || !/^[a-f0-9]{64}$/.test(stack) || !Array.isArray(rows)) return null;
    // A collector catalog can also contain missing, rejected or unreviewed rows.
    // Only the exact, unambiguous planet/path/side reviewed for this profile qualifies.
    const matches = new Map();
    for (const row of rows) {
      if (row.mode !== 'planet' || !row.planet) continue;
      const id = photoKey(row.map, row.kind, row.planet);
      if (id) matches.set(id, !matches.has(id) && row.status === 'verified photo');
    }
    const archived = photoStore(root, stack, game);
    return (map, kind, planet) => (matches.get(photoKey(map, kind, planet)) ? archived(map, kind, planet) : null);
  } catch {
    return null;
  }
}
