// Synthetic art only: the ADMIN fallback portrait is a bright metal ring around a
// circular photo, so the fixture draws exactly that — a neutral ring at the same
// radius the mounted atlas uses, a dark studio backdrop, one lit head-and-shoulders
// blob, and the leader chevron on the backdrop.
import assert from "node:assert/strict";
import {
  cutOfficialPortrait,
  fallbackPortrait,
} from "../public/js/game/surface-official-portrait.js";

const width = 50,
  height = 50,
  data = new Uint8ClampedArray(width * height * 4),
  cx = (width - 1) / 2,
  cy = (height - 1) / 2,
  put = (x, y, rgb, alpha = 255) => {
    const i = (y * width + x) * 4;
    data.set([rgb[0], rgb[1], rgb[2], alpha], i);
  };
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const radius = Math.hypot(x - cx, y - cy);
    if (radius > 24.5) continue; // the button's transparent corners
    // one blurred studio gradient, brighter behind the head
    if (radius > 22)
      put(x, y, [206, 206, 206]); // the ring the roster was showing
    else {
      const lift = Math.max(0, 1 - Math.hypot(x - cx, y - cy + 4) / 16);
      put(x, y, [28 + 52 * lift, 24 + 44 * lift, 22 + 38 * lift]);
    }
  }
// head and shoulders, warm and clearly lighter than the backdrop
for (let y = 8; y < height; y++)
  for (let x = 8; x < width - 8; x++) {
    const radius = Math.hypot(x - cx, y - cy);
    if (radius > 21.4) continue;
    const head = Math.hypot((x - cx) / 8.5, (y - (cy - 3)) / 10.5) < 1;
    const shoulders = y > cy + 6 && Math.abs(x - cx) < 15 - (y - cy - 6) * 0.15;
    if (head || shoulders) put(x, y, [188 + ((x * 7 + y * 3) % 24), 138, 106]);
  }
// the leader chevron: a saturated blue disc on the backdrop, bottom right
for (let y = 28; y < 45; y++)
  for (let x = 25; x < 42; x++)
    if (Math.hypot(x - 33.5, y - 36.5) < 7) put(x, y, [24, 62, 138]);

const cut = cutOfficialPortrait({ data, width, height });
assert.ok(cut, "a ringed portrait must cut");
const side = cut.width,
  ox = Math.round((width - side) / 2),
  oy = Math.round((height - side) / 2),
  alpha = (x, y) => cut.data[(y * side + x) * 4 + 3],
  source = (x, y) => data[(y * width + x) * 4 + 3];
assert.equal(side, 44, "crop inside the ring");
assert.ok(cut.edge.rim > cut.radius, "the ring sits outside the crop");

// The ring and its anti-aliased edge are not in the picture at all — not hidden,
// not transparent: those pixels were never copied.
let ringPixels = 0,
  opaque = 0;
for (let y = 0; y < side; y++)
  for (let x = 0; x < side; x++) {
    if (alpha(x, y) < 1) continue;
    opaque++;
    if (Math.hypot(x + ox - cx, y + oy - cy) > cut.radius) ringPixels++;
  }
assert.equal(ringPixels, 0, "no pixel of the metal ring survives the crop");
assert.ok(opaque > side * side * 0.3, "the portrait is not blanked");

// The backdrop is keyed out and the face is kept.
assert.equal(alpha(3, Math.round(side / 2)), 0, "left backdrop is transparent");
assert.ok(
  alpha(side >> 1, Math.round(side * 0.45)) > 200,
  "the face keeps its pixels",
);
assert.equal(alpha(0, 0), 0, "the square corners stay clear");

// The chevron is measured and dropped, so no blue button floats on the bust.
assert.ok(cut.badge, "the leader chevron is found");
assert.ok(
  Math.abs(cut.badge.x - (33.5 - ox)) < 1.5 &&
    Math.abs(cut.badge.y - (36.5 - oy)) < 1.5,
  "chevron centre",
);
assert.equal(
  alpha(Math.round(cut.badge.x), Math.round(cut.badge.y)),
  0,
  "chevron is removed",
);

// Soft hem: the bottom of the crop fades to nothing instead of stopping on a cut.
for (let x = 0; x < side; x++)
  assert.equal(alpha(x, side - 1), 0, "last row is clear");
const hem = [0.8, 0.85, 0.9].map((row) => {
  let sum = 0,
    n = 0;
  for (let x = 0; x < side; x++)
    if (source(x + ox, Math.round(row * side) + oy)) {
      sum += alpha(x, Math.round(row * side));
      n++;
    }
  return n ? sum / n : 0;
});
assert.ok(
  hem[0] > hem[1] && hem[1] >= hem[2],
  "the hem tapers downward, never upward",
);

// Art that is not a ringed button is left alone: a bright disc with no rim is not
// a fallback portrait, and a normal unit icon must keep every pixel of its alpha.
const flat = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++)
    if (Math.hypot(x - cx, y - cy) < 24)
      flat.set([180, 160, 140, 255], (y * width + x) * 4);
assert.equal(
  cutOfficialPortrait({ data: flat, width, height }),
  null,
  "a rimless disc is not cut",
);
assert.equal(
  cutOfficialPortrait({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  null,
  "degenerate input",
);
assert.equal(cutOfficialPortrait(null), null, "no source");

assert.ok(fallbackPortrait("I_BUTTON_BAIL_ORGANA_ADMIN.TGA"));
assert.ok(fallbackPortrait("i_button_kaine_admin_leader.tga"));
assert.ok(!fallbackPortrait("I_SA_BLANK_BUTTON.TGA"));
assert.ok(!fallbackPortrait("I_BUTTON_PADME.TGA"));
assert.ok(!fallbackPortrait(""));

console.log(
  `Official fallback portrait: ring cropped away (${cut.edge.rim} -> ${cut.radius}), backdrop and chevron keyed, ` +
    `hem tapered, ${Math.round((100 * opaque) / (side * side))}% of the tile kept.`,
);
