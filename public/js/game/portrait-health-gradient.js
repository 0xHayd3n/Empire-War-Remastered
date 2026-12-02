const gradientStamps = new Map();
const inkStamps = new WeakMap();
const COLOR_STEPS = 32;
const red = [255, 78, 64], amber = [255, 194, 58], green = [82, 234, 114];

function gradientRGB(step) {
  const health = step / COLOR_STEPS;
  const from = health < 0.48 ? red : amber, to = health < 0.48 ? amber : green;
  const blend = Math.max(0, Math.min(1, health < 0.48 ? (health - 0.16) / 0.32 : (health - 0.48) / 0.34));
  return from.map((c, i) => Math.round(c + (to[i] - c) * blend));
}

function gradientStamp(step) {
  if (gradientStamps.has(step)) return gradientStamps.get(step);
  const rgb = gradientRGB(step).join(',');
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 64;
  const g = stamp.getContext('2d');
  const vertical = g.createLinearGradient(0, 0, 0, 64);
  for (const [at, alpha] of [[0, 0], [0.25, 0.16], [0.55, 0.52], [1, 1]])
    vertical.addColorStop(at, `rgba(${rgb},${alpha})`);
  g.fillStyle = vertical;
  g.fillRect(0, 0, 64, 64);
  gradientStamps.set(step, stamp);
  return stamp;
}

function watermarkStamp(mask, step) {
  let stamps = inkStamps.get(mask);
  if (!stamps) inkStamps.set(mask, stamps = new Map());
  if (stamps.has(step)) return stamps.get(step);
  const stamp = document.createElement('canvas');
  stamp.width = mask.width;
  stamp.height = mask.height;
  const g = stamp.getContext('2d');
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-in';
  const tint = gradientRGB(step).map(c => Math.round(c + (255 - c) * 0.24));
  g.fillStyle = `rgb(${tint.join(',')})`;
  g.fillRect(0, 0, stamp.width, stamp.height);
  stamps.set(step, stamp);
  return stamp;
}

// A fixed-width column, transparent at the top and strongest at the base.
// Drain the actual height from the top; keep the bottom edge anchored.
export function paintPortraitHealthGradient(g, x, bottom, height, width, health, factionMark = null) {
  if (health <= 0) return;
  const w = Math.max(1, Math.round(width));
  const h = height * health;
  const step = Math.round(health * COLOR_STEPS), left = Math.round(x - w / 2), top = bottom - h;
  g.save();
  g.globalAlpha *= 0.76 * (0.45 + 0.55 * Math.sqrt(health));
  g.drawImage(gradientStamp(step), left, top, w, h);
  if (factionMark) {
    // Anchor to the full meter, never to its current fill. Only the part
    // inside the remaining rectangle is allowed to paint.
    const k = Math.min(w * 0.88 / factionMark.width, height * 0.82 / factionMark.height);
    const ew = factionMark.width * k, eh = factionMark.height * k;
    const ey = bottom - height * 0.51 - eh / 2;
    if (ey + eh > top) {
      const visibleTop = Math.max(ey, top), visibleHeight = ey + eh - visibleTop;
      const sx = left + (w - ew) / 2;
      g.globalAlpha *= 0.27;
      g.drawImage(watermarkStamp(factionMark, step), 0, (visibleTop - ey) / k, factionMark.width, visibleHeight / k,
        sx, visibleTop, ew, visibleHeight);
    }
  }
  g.restore();
}
