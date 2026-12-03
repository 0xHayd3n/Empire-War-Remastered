import { getSave } from './savegame.js';
import { saveCampaignId } from './savearchive.js';

// Run this in the save's owning profile so a matching filename in another
// mod never supplies the picture.
export async function patrolCheckpointArt(profile, row) {
  if (!row) return null;
  const save = await getSave(row.id);
  if (!save || save.saved !== row.saved || save.multiplayer) return null;
  if (save.mode === 'land' || save.mode === 'space') {
    const file = save.setup?.mapFile;
    if (typeof file !== 'string' || !/^[\w .-]+\.ted$/i.test(file)) return null;
    const { loadMapPreview } = await import('../ted.js');
    const image = await loadMapPreview(file);
    return image && { image, kind: 'battlefield' };
  }
  const campaign = saveCampaignId(save);
  if (save.mode !== 'galactic' || typeof campaign !== 'string') return null;
  const { campaignLibrary } = await import('./universalcampaign.js');
  const data = await campaignLibrary();
  const source = data.profiles.find(p => p.id === profile);
  const key = campaign.toUpperCase();
  if (!source) return null;
  const choice = source.rows.flatMap(r => r.variants || []).find(v => v.id.toUpperCase() === key);
  const map = choice && source.maps[choice.map];
  let worlds, routes;
  if (map) {
    worlds = map.worlds.map(([i]) => source.planets[i]?.slice(2, 4));
    routes = map.routes;
  } else if (row.family === 'story') {
    // Native stories can be absent from the GC atlas. Use their own authored
    // location and route definitions and this profile's atlas coordinates.
    const { loadCampaignData } = await import('./galaxy.js');
    const data = await loadCampaignData(), def = data.campaigns.get(key);
    if (!def) return null;
    const names = new Map(def.list('Locations').map(n => n.toUpperCase()).map((n, i) => [n, i]));
    worlds = [];
    for (const p of source.planets) {
      const i = names.get(p[0].toUpperCase());
      if (i !== undefined && !p[8]) worlds[i] = p.slice(2, 4);
    }
    routes = def.list('Trade_Routes').map(n => data.routes.get(n.toUpperCase())).filter(Boolean)
      .map(r => ['Point_A', 'Point_B'].map(k => names.get(r.str(k).toUpperCase())));
  } else return null;
  // Draw the authored campaign chart, not inferred ownership or camera state.
  const points = worlds.filter(p => p?.length === 2 && p.every(Number.isFinite));
  if (points.length < 2) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 352;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const scale = Math.min(320 / Math.max(1, xmax - xmin), 83 / Math.max(1, ymax - ymin));
  const onChart = p => [176 + (p[0] - (xmin + xmax) / 2) * scale, 52 - (p[1] - (ymin + ymax) / 2) * scale];
  ctx.fillStyle = '#14211d';
  ctx.fillRect(0, 0, 352, 104);
  ctx.strokeStyle = '#617b6e';
  ctx.beginPath();
  for (const [a, b] of routes) {
    if (!worlds[a] || !worlds[b]) continue;
    ctx.moveTo(...onChart(worlds[a]));
    ctx.lineTo(...onChart(worlds[b]));
  }
  ctx.stroke();
  ctx.fillStyle = '#cce6d5';
  for (const p of points) {
    const [x, y] = onChart(p);
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  return { image: canvas, kind: 'campaign-chart' };
}
