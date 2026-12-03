import * as T from 'three';
import { east, north, facing } from './surface-orbit.js';

// Project the actual solid planet shell into a small orthographic depth grid.
// Rings and glows are not terrain. Picking the nearest triangle also fits rocks
// and off-axis Workshop bodies without assuming that every asset is a sphere.
export function frontCap(shell) {
  if (!shell) return null;
  const G = 41,
    g = shell.geometry,
    p = g.attributes.position,
    indices = g.index,
    pt = new T.Vector3(),
    xyz = new Float32Array(p.count * 3);
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  for (let i = 0; i < p.count; i++) {
    pt.fromBufferAttribute(p, i).applyMatrix4(shell.matrixWorld);
    const x = pt.dot(east),
      y = pt.dot(north);
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
    xyz[i * 3] = x;
    xyz[i * 3 + 1] = y;
    xyz[i * 3 + 2] = pt.dot(facing);
  }
  const span = 0.74 * Math.min(-left, right, -bottom, top);
  if (!(span > 0)) return null;
  const grid = new Float32Array(G * G).fill(-Infinity),
    k = (G - 1) / (2 * span);
  for (let i = 0; i < xyz.length; i += 3) {
    xyz[i] = (xyz[i] + span) * k;
    xyz[i + 1] = (xyz[i + 1] + span) * k;
  }
  const n = indices?.count ?? p.count,
    idx = indices?.array;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = 3 * (idx ? idx[i] : i),
      b = 3 * (idx ? idx[i + 1] : i + 1),
      c = 3 * (idx ? idx[i + 2] : i + 2);
    const ax = xyz[a],
      ay = xyz[a + 1],
      bx = xyz[b] - ax,
      by = xyz[b + 1] - ay,
      cx = xyz[c] - ax,
      cy = xyz[c + 1] - ay,
      det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-8) continue;
    const x0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))),
      x1 = Math.min(G - 1, Math.floor(ax + Math.max(0, bx, cx))),
      y0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))),
      y1 = Math.min(G - 1, Math.floor(ay + Math.max(0, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x - ax) * cy - (y - ay) * cx) / det,
          v = (bx * (y - ay) - by * (x - ax)) / det;
        if (u >= -1e-5 && v >= -1e-5 && u + v <= 1.00001) {
          const j = y * G + x;
          grid[j] = Math.max(grid[j], xyz[a + 2] + u * (xyz[b + 2] - xyz[a + 2]) + v * (xyz[c + 2] - xyz[a + 2]));
        }
      }
  }
  return {
    span,
    depth(u, v) {
      const x = Math.max(0, Math.min(G - 1, ((u + 1) * (G - 1)) / 2)),
        y = Math.max(0, Math.min(G - 1, ((v + 1) * (G - 1)) / 2));
      const i = Math.min(G - 2, Math.floor(x)),
        j = Math.min(G - 2, Math.floor(y)) * G + i,
        a = grid[j],
        b = grid[j + 1],
        c = grid[j + G],
        d = grid[j + G + 1];
      if (!Number.isFinite(a + b + c + d)) return null;
      const fx = x - i,
        fy = y - Math.min(G - 2, Math.floor(y));
      return (1 - fy) * (a + fx * (b - a)) + fy * (c + fx * (d - c));
    }
  };
}
