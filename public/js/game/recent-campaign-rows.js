import { listSaves, readSlot, saveCampaignId } from './savearchive.js';

export async function recentCampaignRows() {
  const result = [];
  const rows = await listSaves();
  for (const row of rows.filter(r => !r.mp && r.id !== 'resume' && Number.isFinite(Date.parse(r.saved)))
    .sort((a, b) => Date.parse(b.saved) - Date.parse(a.saved))) {
    let family = row.family;
    if (!family) {
      // Skip loading the game module graph for profiles with current sidecars.
      const { legacyMode } = await import('./modesaves.js');
      family = await legacyMode(row).catch(() => null);
    }
    if (family !== 'conquest' && family !== 'story') continue;
    let campaign = row.summary?.campaign;
    if (!campaign) {
      try { campaign = saveCampaignId(JSON.parse(await readSlot(row.id))); } catch {}
    }
    result.push({ ...row, family, campaign });
    if (result.length === 100) break;
  }
  return result;
}
