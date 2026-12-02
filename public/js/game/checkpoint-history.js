import { getSave, listSaves, putSave, deleteSave } from './savegame.js';

const prefix = 'conquest-history-';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isHistorySave = id => typeof id === 'string' && id.startsWith(prefix);
export const newCheckpointBranch = () => crypto.randomUUID();
export const checkpointBranch = raw => (typeof raw === 'string' && uuid.test(raw) ? raw : null);
export function forkCheckpoint(snap) {
  const name = `Branch · ${snap.name.replace(/^(Branch · )+/, '').slice(0, 100)}`;
  return { ...snap, name, saved: new Date().toISOString(), setup: { ...snap.setup, checkpointBranch: newCheckpointBranch() } };
}
export function checkpointDiff(before, after) {
  const a = before?.galaxy,
    b = after?.galaxy,
    viewer = after?.summary?.factions?.[0];
  if (!a || !b || !viewer || a.campaign !== b.campaign || a.planets.length !== b.planets.length) return '';
  let gained = 0,
    lost = 0;
  b.planets.forEach((p, i) => {
    if (a.planets[i].owner !== viewer && p.owner === viewer) gained++;
    if (a.planets[i].owner === viewer && p.owner !== viewer) lost++;
  });
  const at = new Map(a.fleets.filter(f => f.owner === viewer && f.nid).map(f => [f.nid, [f.planet, f.dest].join(':')]));
  const moved = b.fleets.filter(f => f.owner === viewer && at.has(f.nid) && at.get(f.nid) !== [f.planet, f.dest].join(':')).length;
  return `Worlds +${gained} / −${lost} · ${moved} ${moved === 1 ? 'fleet' : 'fleets'} relocated or redirected`;
}
export async function archiveCycle(snap, branch) {
  const stem = `${prefix}${branch}-`;
  const rows = (await listSaves()).filter(r => r.id.startsWith(stem)).sort((a, b) => Date.parse(b.saved) - Date.parse(a.saved));
  const prior = rows[0] ? await getSave(rows[0].id) : null;
  const diff = checkpointDiff(prior, snap);
  if (diff) snap.summary.checkpointDiff = diff;
  const id = await putSave(snap, `${stem}${crypto.randomUUID()}`);
  for (const r of rows.slice(2)) await deleteSave(r.id);
  return id;
}
