// Only exchange a spherical body's rigid, textured surface. The host keeps
// its skeleton, orbit slots, physical rings, animations and unknown ALT2.
export function planetShells(model) {
  const byState = [[], []];
  for (const [index, m] of model.meshes.entries()) {
    if (m.hidden || m.collision || !m.bbox || model.bones[m.bone]?.visible === false || m.subs.length !== 1) continue;
    const s = m.subs[0], alt = /_ALT(\d+)/i.exec(m.name), lod = /_LOD(\d+)/i.exec(m.name);
    if ((alt && +alt[1] > 1) || (lod && +lod[1]) || s.material?.shader !== 'planet.fx' || !s.material.params.BaseTexture || !s.geometry?.nPrims) continue;
    const spans = m.bbox.slice(3).map((v, i) => v - m.bbox[i]);
    if (Math.min(...spans) <= 0 || Math.min(...spans) < Math.max(...spans) * .85) continue;
    byState[alt ? +alt[1] : 0].push(index);
  }
  // Several spheres in the same state could be moons or a system diorama.
  if (byState[0].length !== 1 || byState[1].length > 1) return null;
  return [byState[0][0], byState[1][0] ?? byState[0][0]];
}

export function fitShell(source, host) {
  const g = source.subs[0].geometry, vertices = g.vertices;
  if (!vertices || !g.indices?.length || /RSkin|B4I4/i.test(g.format)) return null;
  const a = source.bbox, b = host.bbox;
  if (a.every((v, i) => Math.abs(v - b[i]) < .001)) return source.subs;
  const scale = (b[3] - b[0]) / (a[3] - a[0]);
  const offset = [0, 1, 2].map(i => (b[i] + b[i + 3] - (a[i] + a[i + 3]) * scale) / 2);
  const pos = vertices.pos.map((v, i) => v * scale + offset[i % 3]);
  return [{ material: source.subs[0].material, geometry: { ...g, vertices: { ...vertices, pos } } }];
}
