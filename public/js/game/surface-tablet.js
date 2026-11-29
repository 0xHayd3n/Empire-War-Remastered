import * as T from 'three';
import { drawTabletChassis } from './surface-chassis.js';
import { drawSurfaceDrum } from './surface-drum.js';
import { projectionMargin } from './surface-aperture.js';

// A separate instrument under the actual TED. No tactical objects, hit targets,
// lights or shader forks: one textured housing mesh works on both renderers.
const palette = [
  '#19242b',
  '#34434c',
  '#647681',
  '#93a5ae',
  '#43545e',
  '#24363e',
  '#83d7da',
  '#213740',
  '#303c44',
  '#a4b1b4',
  '#636ee1',
  '#ef5657',
  '#d7f7ff',
  '#47bcf1',
  '#132441'
];
function finishTexture(round) {
  const cv = document.createElement('canvas'),
    n = 64;
  cv.width = n * palette.length;
  cv.height = n;
  const g = cv.getContext('2d');
  for (let i = 0; i < palette.length; i++) {
    const x = i * n;
    const drum = ['#101417', '#20282d', '#3a454a', '#74838a', '#272e34', '#111921', '#8cf4ff', '#192c35', '#151d24', '#95a5ac'];
    g.fillStyle = round && drum[i] ? drum[i] : palette[i];
    g.fillRect(x, 0, n, n);
    for (let y = 0; y < n; y++) {
      const a = 0.025 + 0.035 * (1 + Math.sin(1.79 * y) + 0.4 * Math.sin(0.44 * y));
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.fillRect(x, y, n, 1);
    }
    if (round && [10, 13, 14].includes(i)) {
      // Tiny inset instrument screens: frame, signal trace and level bars are
      // part of the sloping operator rim, never buttons or invented unit data.
      g.fillStyle = '#181e39';
      g.fillRect(x + 3, 3, 58, 58);
      g.fillStyle = i === 10 ? '#6775db' : '#4393c7';
      g.fillRect(x + 7, 7, 49, 48);
      g.fillStyle = '#bbf8ff';
      g.fillRect(x + 9, 9, 29, 3);
      for (let j = 0; j < 5; j++) {
        const h = 7 + ((j * 11) % 24);
        g.fillRect(x + 10 + 8 * j, 50 - h, 5, h);
      }
    }
    if (i === 7) {
      // Glass cutaway: fine optical strata, separate from the brushed housing.
      g.fillStyle = 'rgba(97,217,232,.32)';
      for (let j = 5; j < n; j += 13) g.fillRect(x, j, n, 1.5);
    }
  }
  const tx = new T.CanvasTexture(cv);
  tx.colorSpace = T.NoColorSpace;
  return tx;
}
export function surfaceTablet(geo, footprint, steel, projection) {
  const { floor } = footprint;
  const vertices = [],
    uv = [];
  const face = (p, q, r, s, tile) => {
    const vertex = (v, i, j) => {
      vertices.push(...v);
      uv.push((tile + 0.04 + 0.92 * i) / palette.length, 0.04 + 0.92 * j);
    };
    vertex(p, 0, 0);
    vertex(q, 1, 0);
    vertex(r, 1, 1);
    if (s) {
      vertex(p, 0, 0);
      vertex(r, 1, 1);
      vertex(s, 0, 1);
    }
  };
  if (footprint.radius) drawSurfaceDrum({ ...footprint, u: footprint.hardware }, face);
  else {
    drawTabletChassis(footprint, face);
    // Project the vertical cut of the *actual* boundary onto the glass, including
    // asymmetric maps and mountain ridges, not a flat wall masking edge pieces.
    const { width, height } = geo.userData.grid,
      p = geo.attributes.position,
      edge = [];
    for (let i = 0; i < width; i++) edge.push(i);
    for (let j = 1; j < height; j++) edge.push(j * width + width - 1);
    for (let i = width - 2; i >= 0; i--) edge.push((height - 1) * width + i);
    for (let j = height - 2; j > 0; j--) edge.push(j * width);
    const pt = i => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let i = 0; i < edge.length; i++) {
      const a = pt(edge[i]),
        d = pt(edge[(i + 1) % edge.length]);
      face([a[0], a[1], floor], [d[0], d[1], floor], d, a, i % 6 === 0 ? 4 : 7);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const map = finishTexture(!!footprint.radius),
    material = steel || new T.MeshBasicMaterial({ map, side: T.DoubleSide }),
    mesh = new T.Mesh(geometry, material);
  if (steel) {
    steel.uniforms.printMap.value = map;
    steel.map = map;
  }
  const margin = footprint.radius ? new T.Mesh(projectionMargin(footprint), projection) : null;
  if (margin) {
    margin.name = 'non-playable-survey-margin';
    margin.raycast = () => {};
    mesh.add(margin);
  }
  mesh.name = footprint.radius ? 'circular-holotable-drum' : 'surface-tablet-housing';
  mesh.raycast = () => {};
  return {
    mesh,
    footprint,
    margin,
    dispose() {
      margin?.geometry.dispose();
      geometry.dispose();
      if (!steel) material.dispose();
      map.dispose();
    }
  };
}

// Intersect real relief triangles with equally spaced elevation planes. Only
// indexed, drawn triangles contribute; flat water and hole quads add no contours.
function contourPrint(g, geometry, w, h) {
  const { position: p, uv } = geometry.attributes,
    ix = geometry.index.array,
    { min, max } = geometry.boundingBox,
    step = (max.z - min.z) / 9;
  if (step < 1) return;
  g.beginPath();
  const end = Math.min(ix.length, geometry.drawRange.count);
  for (let i = 0; i < end; i += 3) {
    const a = ix[i],
      b = ix[i + 1],
      c = ix[i + 2],
      za = p.getZ(a),
      zb = p.getZ(b),
      zc = p.getZ(c),
      lo = Math.min(za, zb, zc),
      hi = Math.max(za, zb, zc);
    for (let n = Math.max(1, Math.ceil((lo - min.z) / step)); n < 9 && min.z + n * step < hi; n++) {
      const level = min.z + n * step;
      let first = true;
      const cross = (j, k, s, t) => {
        if (s > level === t > level) return;
        const f = (level - s) / (t - s),
          x = (uv.getX(j) + (uv.getX(k) - uv.getX(j)) * f) * w,
          y = (1 - uv.getY(j) - (uv.getY(k) - uv.getY(j)) * f) * h;
        if (first) g.moveTo(x, y);
        else g.lineTo(x, y);
        first = false;
      };
      cross(a, b, za, zb);
      cross(b, c, zb, zc);
      cross(c, a, zc, za);
    }
  }
  g.lineWidth = Math.max(1, Math.max(w, h) / 850);
  g.strokeStyle = 'rgba(139,223,224,.23)';
  g.stroke();
}

// Optical treatment of the current mounted terrain exposure, not a new map.
// Keep relief/albedo detail and some local colour under the cool phosphor tint.
// A static, map-registered graticule avoids animated scanlines and screen-space shimmer.
export function projectionTexture(source, footprint) {
  const cv = document.createElement('canvas');
  cv.width = source.width;
  cv.height = source.height;
  const g = cv.getContext('2d'),
    w = cv.width,
    h = cv.height;
  g.filter = 'saturate(.86) contrast(1.07)';
  g.drawImage(source, 0, 0);
  g.filter = 'none';
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(22,96,115,.16)';
  g.fillRect(0, 0, w, h);
  contourPrint(g, footprint.geometry, w, h);
  const cell = Math.max(footprint.w, footprint.h) / 18,
    dx = (w * cell) / footprint.w,
    dy = (h * cell) / footprint.h;
  g.beginPath();
  for (let i = 0; i < w; i += dx) {
    g.moveTo(i, 0);
    g.lineTo(i, h);
  }
  for (let j = 0; j < h; j += dy) {
    g.moveTo(0, j);
    g.lineTo(w, j);
  }
  g.lineWidth = Math.max(1, w / 1050);
  g.strokeStyle = 'rgba(178,236,240,.16)';
  g.stroke();
  const dot = Math.max(2, w / 490);
  g.fillStyle = 'rgba(202,255,253,.65)';
  for (let i = dx; i < w; i += dx) for (let j = dy; j < h; j += dy) g.fillRect(i - dot / 2, j - dot / 2, dot, dot);
  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.NoColorSpace;
  map.anisotropy = 4;
  return map;
}
