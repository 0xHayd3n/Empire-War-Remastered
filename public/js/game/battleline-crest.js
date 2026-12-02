import { db } from '../gamedata.js';
import { iconAtlas } from '../icons.js';
import { BattleFactionMarks } from './battle-faction-mark.js';

const masks = new Map();
const native = new BattleFactionMarks();

// Reuse the commander stage's projector silhouette. Render it as a static CSS
// mask in battle rather than starting another WebGL scene for every card.
export function battleLineCrest(doc, faction) {
  const type = db.faction(faction),
    guest = type?.detachment,
    mounted = doc.querySelector('meta[name="swr-pack-revision"]') || document.querySelector('meta[name="swr-pack-revision"]'),
    receipt = mounted?.content.split(':'),
    profile = guest?.profile || receipt?.[0] || db.universalProfile,
    revision = guest?.revision || receipt?.[1] || (profile === 'stock' ? 'stock' : null),
    id = guest?.faction || faction,
    key = JSON.stringify([profile, revision, id]);
  if (!masks.has(key)) masks.set(key, resolve());
  return masks.get(key);

  async function resolve() {
    if (profile && revision) {
      try {
        const { soloLibrary } = await import('./solooperationlibrary.js');
        const { profiles } = await soloLibrary();
        const p = profiles.find(p => p.id === profile && p.revision === revision);
        const mark = p?.skirmishEmblems?.[id];
        if (mark) {
          const { commandProjectionSvg } = await import('./crestface.js');
          const svg = commandProjectionSvg(mark);
          if (svg) return { url: 'data:image/svg+xml,' + encodeURIComponent(svg), source: 'projector' };
        }
      } catch {
        /* The mounted native crest remains usable without the catalog. */
      }
    }
    if (!type || (guest && guest.profile !== db.universalProfile)) return null;
    const authored = guest ? db.faction(id) : type;
    if (!authored) return null;
    const names = ['Multiplayer_Map_Preview_Icon', 'Icon_Name'].map(name => authored.str(name).trim()).filter(Boolean);
    names.push(`I_ENCYCLOPEDIA_${id}_SYMBOL.TGA`, `I_BUTTON_COMMAND_BAR_${id}_SYMBOL.TGA`);
    const canvas = await native.load(names, iconAtlas(), authored).catch(() => null);
    return canvas ? { url: canvas.toDataURL(), source: 'mounted' } : null;
  }
}
