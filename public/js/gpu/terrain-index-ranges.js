// Private opt-in for the coarse land index only. The producer notes one
// version's edits independently of Three.js consuming its WebGL updateRanges.
export const terrainIndexRangesEnabled = (() => {
  try { return globalThis.sessionStorage?.getItem('swr-webgpu-terrain-index-ranges') === '1'; }
  catch { return false; }
})();

const edits = new WeakMap();
const MAX_BLOCKS = 64;
const MAX_WRITES = 12;

export function recordTerrainIndexEdits(index, blocks) {
  if (!blocks.length || blocks.length > MAX_BLOCKS) {
    edits.delete(index);
    return;
  }
  edits.set(index, { version: index.version, array: index.array, blocks: blocks.slice() });
}

// Null means the previous version, buffer, or dirty coverage isn't known well
// enough for a partial write, or the update is too broad to bother with.
export function terrainIndexSpans(index, cached) {
  const edit = edits.get(index), src = index.array;
  if (!edit || edit.version !== index.version || cached.version !== index.version - 1 ||
      cached.array !== src || edit.array !== src || !(src instanceof Uint16Array || src instanceof Uint32Array)) return null;
  const n = src.BYTES_PER_ELEMENT;
  const spans = [];
  for (const start of edit.blocks.slice().sort((a, b) => a - b)) {
    if (!Number.isInteger(start) || start < 0 || start + 6 > src.length) return null;
    const from = Math.floor(start * n / 4) * 4;
    const to = Math.ceil((start + 6) * n / 4) * 4;
    if (to > src.byteLength) return null;
    const last = spans[spans.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
    if (spans.length > MAX_WRITES) return null;
  }
  return spans.reduce((bytes, [from, to]) => bytes + to - from, 0) <= src.byteLength / 2 ? spans : null;
}
