// Origin-local save metadata and storage. No game or rendering modules are needed to list slots.
import { expansion } from '../edition.js';

const OWN = expansion() ? '' : '-eaw';
export const LS = 'swr-save' + OWN + ':';
export async function dir() {
  try {
    if (!navigator.storage || !navigator.storage.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    const d = await root.getDirectoryHandle('saves' + OWN, { create: true });
    return 'createWritable' in FileSystemFileHandle.prototype ? d : null;
  } catch {
    return null;
  }
}
export const meta = (id, s) => ({
  id,
  name: s.name,
  saved: s.saved,
  summary: { ...(s.summary || {}), ...(saveCampaignId(s) ? { campaign: saveCampaignId(s) } : {}) },
  family: s.summary?.family,
  build: s.build,
  ...(s.multiplayer ? { mp: s.multiplayer } : {})
});

export const canPack = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
const unpack = async blob => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();

// The newer of id.swz / id.json: a write cut off before the old one was removed leaves both.
export async function payload(d, id) {
  const files = [];
  for (const ext of ['.swz', '.json']) {
    const h = await d.getFileHandle(id + ext).catch(() => null);
    if (h) files.push({ packed: ext === '.swz', file: await h.getFile() });
  }
  files.sort((a, b) => b.file.lastModified - a.file.lastModified);
  return files[0] || null;
}
export const readPayload = async p => (p.packed ? unpack(p.file) : p.file.text());

export async function readSlot(id, lock = (_, read) => read()) {
  const d = await dir();
  if (!d) return localStorage.getItem(LS + id);
  const p = await lock(id, () => payload(d, id));
  return p ? readPayload(p) : null;
}

export function saveCampaignId(snap) {
  return snap?.campaign?.setup?.campaign?.campaignName || (snap?.mode === 'galactic' ? snap.setup?.campaign : null);
}

export async function listSaves() {
  const out = [];
  const d = await dir();
  if (d) {
    const listed = new Set(), ids = new Set();
    for await (const [fname, h] of d.entries()) {
      if (h.kind !== 'file') continue;
      if (fname.endsWith('.json') || fname.endsWith('.swz')) ids.add(fname.replace(/\.(json|swz)$/, ''));
      if (!fname.endsWith('.meta')) continue;
      try {
        const id = fname.slice(0, -5);
        out.push({ ...JSON.parse(await (await h.getFile()).text()), id });
        listed.add(id);
      } catch {}
    }
    // A save whose .meta was never written is listed from its data.
    for (const id of ids) {
      if (listed.has(id)) continue;
      try {
        const p = await payload(d, id);
        if (p && p.file.size && (!p.packed || canPack())) out.push(meta(id, JSON.parse(await readPayload(p))));
      } catch {}
    }
  } else {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(LS)) {
          try {
            out.push(meta(k.slice(LS.length), JSON.parse(localStorage.getItem(k))));
          } catch {}
        }
      }
    } catch {}
  }
  return out.sort((a, b) => (a.saved < b.saved ? 1 : -1));
}
