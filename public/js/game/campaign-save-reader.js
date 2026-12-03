import { recentCampaignRows } from './recent-campaign-rows.js';

// Runs in the original save origin without booting a runtime or touching saves.
const host = document.querySelector('meta[name="swr-universal"]')?.content,
  profile = document.querySelector('meta[name="save-profile"]')?.content,
  { searchParams: q } = new URL(location.href), request = q.get('request');
if (parent !== window && host && /^[\da-f-]{36}$/.test(request || '')) {
  const report = body => parent.postMessage({ kind: 'campaign-save-reader', request, ...body }, host);
  try {
    const rows = await recentCampaignRows();
    if (q.has('slot')) {
      const row = rows.find(r => r.id === q.get('slot') && r.saved === q.get('saved'));
      const { patrolCheckpointArt } = await import('./patrolcheckpoint.js');
      const art = await patrolCheckpointArt(profile, row);
      let cover = null;
      if (art) {
        const thumb = document.createElement('canvas');
        thumb.width = 352; thumb.height = 112;
        const w = art.image.width, h = art.image.height, ratio = Math.max(352 / w, 112 / h);
        thumb.getContext('2d').drawImage(art.image, (352 - w * ratio) / 2, (112 - h * ratio) / 2, w * ratio, h * ratio);
        cover = { src: thumb.toDataURL('image/jpeg', 0.82), kind: art.kind };
      }
      report({ cover });
    } else {
      report({ rows: rows.map(r => ({ id: r.id, name: r.name, saved: r.saved, family: r.family, campaign: r.campaign || '', location: r.summary?.planet || '' })) });
    }
  } catch { report({ error: true }); }
}
