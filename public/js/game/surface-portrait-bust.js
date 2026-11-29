// Finishing for a humanoid roster still. Two things a waist-up crop needs and a
// full silhouette does not:
//
//  - A hem. The bust ends at the waist, so the last rows dissolve into the pad
//    and the tile's own glass instead of stopping on a hard horizontal cut that
//    reads as a plinth. Colour is never touched: only alpha, so faction paint,
//    textures and the class mark's contrast stay as the model rendered them.
//  - No baked ring. A few mounted rigs ship a flat ground ring or shadow disc
//    inside the ALO beside the body. Once the crop cuts at the waist that disc
//    sits *across* the figure and reads as a halo, which is exactly the senator
//    / hero "ring" players report. It is not a body part, so it is dropped by
//    measurement rather than by name: flat, ground-level, spanning the footprint
//    and centred on it. Skinning and the additive pass keep their own rules.
//
// Nothing here reads the DOM, allocates a renderer or knows about a tile, so the
// page and the portrait worker run the same finishing.

// Only a person's still is cut at the waist. Vehicles and structures keep every
// extremity the exact-fit framing measured for them.
export const fadesToWaist = kind => kind === 'infantry';

// Rows-only so both callers (and a node test) share it: `data` is RGBA bytes.
export function fadeRows(data, width, height, from = 0.22) {
  const start = Math.max(0, Math.min(height - 1, Math.round(height * (1 - from)))),
    span = Math.max(1, height - start);
  for (let y = start; y < height; y++) {
    const t = (y - start + 1) / span,
      // Smoothstep: no seam at the top of the ramp and a true clear row below.
      keep = 1 - t * t * (3 - 2 * t);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4 + 3;
      data[i] = data[i] * keep;
    }
  }
  return data;
}

// Feather only ink CONNECTED to a cut. A tile-wide gradient would also erase
// the tip of an intact weapon lying just inside the frame. Start at painted
// boundary pixels and walk inward along the silhouette, not through clear air.
export function featherCuts(data, w, h, bottom = true) {
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.085));
  let seen, queue, head = 0, tail = 0;
  const visit = i => {
    if (!data[4*i+3] || seen?.[i]) return;
    if (!seen) { seen = new Uint8Array(w*h); queue = new Uint32Array(w*h); }
    seen[i] = 1; queue[tail++] = i;
  };
  for (let x=0;x<w;x++) { visit(x); if(bottom) visit((h-1)*w+x); }
  for (let y=0;y<h;y++) { visit(y*w); visit(y*w+w-1); }
  if (!tail) return false;
  for (let d=0; d<band && head<tail; d++) {
    const end=tail, t=d/band, keep=t*t*(3-2*t);
    while (head<end) {
      const i=queue[head++], x=i%w, y=Math.floor(i/w);
      data[i*4+3] *= keep;
      if (d+1===band) continue;
      for (let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++)
        for(let k=Math.max(0,x-1);k<=Math.min(w-1,x+1);k++) visit(j*w+k);
    }
  }
  return true;
}

// Measure a mesh the way the still is framed: a body has volume and cannot reach
// `thin`; a ring or a contact disc has almost none, sits on the model's ground
// plane and is concentric with the footprint.
export function isBaseDecal(mesh, box, figure) {
  if (!mesh?.isMesh || mesh.isSkinnedMesh || mesh.material?.userData?.additive) return false;
  if (/^B_/.test(mesh.name || '')) return false; // a joint, never a decal
  const height = figure.max.z - figure.min.z,
    thin = box.max.z - box.min.z,
    wide = Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  if (!(height > 0)) return false;
  if (thin > 0.08 * height) return false; // a body, a weapon or a pack has depth
  if (box.min.z > figure.min.z + 0.12 * height) return false; // it lies at the feet, not on the chest
  if (wide < 0.5 * (figure.max.x - figure.min.x)) return false; // it spans the footprint
  const dx = (box.min.x + box.max.x) / 2 - (figure.min.x + figure.max.x) / 2,
    dy = (box.min.y + box.max.y) / 2 - (figure.min.y + figure.max.y) / 2;
  return Math.hypot(dx, dy) <= 0.06 * wide + 0.02 * height; // concentric, not a dropped prop
}
