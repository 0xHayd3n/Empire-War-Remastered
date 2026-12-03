import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import scouting from './scout-inventory.cjs';
import { draftSlots, prepare } from './prep.mjs';
import { briefDraft, placeInputs } from './reference-worklist.mjs';
import { verify } from './verify.mjs';
import { needsClearInterval } from './climate.mjs';
const texture = 'Tower.tga',
  bump = 'Rock_B.tga',
  layers = [
    { texture, bump, tilt: 0.7, turn: 0 },
    { texture: 'Pad.tga', bump: null, tilt: 0, turn: 0 }
  ];
const t = {
  size: 4,
  width: 2,
  height: 2,
  layerIndex: [0, 0, 1, 1, 0, 0, 1, 1],
  heights: [0, 20, 9e6, 9e6, 0, 20, 9e6, 9e6],
  paint: {
    slot: new Map([
      [1, 0],
      [0, 1]
    ])
  },
  layers
};
const inventory = scouting.scoutInventory(null, {
  terrain: t,
  props: [{ modelFile: 'Spire', x: 5, y: 10 }],
  world: { units: [{ foot: true, side: 1, x: 20, y: 0 }], sites: [] }
});
assert.deepEqual(
  inventory.slots.map(s => [s.vertices, s.grade]),
  [
    [4, [1, 1, 1]],
    [0, null]
  ]
);
assert.equal(inventory.props[0].count, 1);
const job = {
  id: 'f'.repeat(64),
  file: '_MP_LAND_UNREGISTERED.TED',
  environments: [{ name: 'Noon' }],
  identity: {
    slots: [
      [0, 'x', 'a', 'y', 'b'],
      [1, 'z', 'c', null, null]
    ]
  },
  slots: [
    { texture: { name: texture, hash: 'a' }, bump: { name: bump, hash: 'b' }, vertices: 4 },
    { texture: { name: 'Pad.tga', hash: 'c' }, vertices: 0 }
  ]
};
const r = { job: job.id, state: 'baseline-only', activeSlots: [1, 0], trial: null, errors: [], unreadable: [], inventory };
assert.deepEqual(
  draftSlots(job, r).map(s => s.family),
  [null, null]
);
for (const change of [{ activeSlots: [0] }, { state: 'trial-needs-visual-review' }, { unreadable: [0] }, { job: 'changed' }])
  assert.throws(() => draftSlots(job, { ...r, ...change }));
assert.throws(() => draftSlots({ ...job, slots: [{ ...job.slots[0], vertices: 3 }, job.slots[1]] }, r), /Changed/);
assert.deepEqual(briefDraft(job, 'New planet').views, []);
assert.deepEqual(briefDraft(job, 'New planet').climate.skies, ['Noon']);
const h = fs.mkdtempSync(path.join(os.tmpdir(), 'source-test-'));
try {
  const bytes = Buffer.from('source'),
    file = path.join(h, 'image'),
    hash = createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(file, bytes);
  const candidate = { directUrl: 'https://example.org/test.jpg', pageUrl: 'https://example.org/test', file: 'image', sha256: hash };
  const ref = { paths: { dir: h }, candidates: [candidate, candidate] };
  assert.equal(placeInputs(job, ref, h).length, 1);
  fs.writeFileSync(file, 's0urce');
  assert.equal(placeInputs(job, ref, h).length, 0);

  // The scouting sheet must lead to a fresh job-bound worksheet, not stock art approval.
  fs.writeFileSync(path.join(h, 'report.json'), JSON.stringify({ ...r, views: { squad: {}, command: {} } }));
  const packet = await prepare(job, h, () => h, () => ({ ...ref, paths: { ...ref.paths, board: path.join(h, 'places.html') } }));
  assert.equal(packet.state, 'needs-inspection');
  assert.equal(path.basename(packet.playSpace.board), 'play-space.html');
  assert.equal(JSON.parse(fs.readFileSync(packet.playSpace.review, 'utf8')).job, job.id);
  assert.match(fs.readFileSync(packet.playSpace.board, 'utf8'), /live-unpainted/);
  assert.equal(path.basename(packet.composition), 'composition-notes.md');
  const scene = JSON.parse(fs.readFileSync(packet.scene, 'utf8'));
  assert.equal(scene.job, job.id);
  assert.deepEqual(scene.areas.map(a => a.id), ['signature', 'open-control']);
  assert(scene.areas.every(a => !a.low && !a.command && a.anchors.every(ref => !ref.sha256)));
  assert.equal(scene.artDirection.identity, '');
  assert.equal(scene.artDirection.cues.length, 3);
  assert(scene.artDirection.cues.every(c => !c.id && c.evidence.length === 0));
  const note = fs.readFileSync(packet.composition, 'utf8'), board = fs.readFileSync(packet.board, 'utf8');
  assert(note.includes(job.id) && note.includes(job.file));
  assert.match(note, /## Ground material review/);
  assert.match(note, /dominant ground color, support color and local accent/);
  assert.match(note, /Approved material or area to preserve; matched before\/after control/);
  assert.equal(note.match(/close-pan capture, and accept\/rework/g)?.length, 2);
  assert.match(note, /Before default-on, record accept, rework, or evidenced not present/);
  assert.match(note, /## Landform and mountaintop review[\s\S]+?render-only form, surface projection\/blend, or grounded rock dressing, in that order/);
  assert.match(note, /## Sky and weather art direction[\s\S]+?retain or retune the rendered look[\s\S]+?at the same phase\(s\)/);
  const areas = note.split(/^## (?:Primary approach|Contrasting area \/ open control)$/m).slice(1);
  assert.equal(areas.length, 2);
  for (const area of areas) {
    assert.match(area, /Ground layout:.*rough area shares, placement and edge rules/);
    assert.match(area, /Foliage by layer.*stock vs mounted cover, what to add, thin, retain or leave absent/);
    assert.match(area, /Grass pattern check:.*hexes, grid or stamped patches with blades off\/on/);
  }
  assert.match(note, /## 3D plant and scenery donors/);
  assert.match(note, /## Painted grass zones/);
  assert.match(note, /irregular polygon intent/);
  assert.match(note, /Full-map turf-to-blade comparison: all visible grass has roots and a far silhouette/);
  assert.match(note, /accept or rework for grass substrate, blade shape, grass coverage, bare-stone boundaries and tree placement/);
  assert.match(note, /Keep-clear polygons and the mounted view confirming/);
  assert.match(note, /Height apart from density/);
  assert.equal(note.match(/p90ToUnit and maxToUnit ratios/g)?.length, 3);
  assert.equal(note.match(/Same roots and cheap far silhouette/g)?.length, 1);
  assert.equal(note.match(/Painted density field in this area/g)?.length, 2);
  assert.equal(note.match(/matched reference \/ substrate-only \/ combined views/g)?.length, 2);
  assert.equal(note.match(/Bare-stone boundary: close pan/g)?.length, 2);
  assert.equal(note.match(/Tree grouping: reference hash, supporting soil, crown size, spacing, open gaps/g)?.length, 2);
  assert.equal(note.match(/Mounted clear and rain-gust captures of the same roots/g)?.length, 3);
  assert.equal(note.match(/original and restored rollback/g)?.length, 3);
  assert.match(note, /Render-only confirmation: no TED or simulation edit/);
  assert.match(note, /no new setting/);
  assert.match(note, /## Retained stock scenery materials/);
  assert.match(note, /material slot: surface type and native 2K Poly Haven donor/);
  assert.match(note, /UV\/projection, physical repeat and channel set/);
  assert.match(note, /Poly Haven model and license/);
  assert.equal(note.match(/3D grass mesh-on\/mesh-off captures with ground unchanged/g)?.length, 2);
  assert.equal(note.match(/Infantry scale evidence: standing model and foot-to-head world height/g)?.length, 2);
  assert.equal(note.match(/same-depth squad-view capture with boots and roots visible/g)?.length, 2);
  assert.match(note, /## Primary approach/);
  assert.match(note, /## Contrasting area \/ open control/);
  assert.equal(note.match(/Ground-height and wide anchor image hashes/g)?.length, 2);
  assert.equal(note.match(/hand-placed anchors and density zones/g)?.length, 2);
  assert.equal(note.match(/Reference \/ stock \/ remaster \/ restored comparison at squad and command zoom/g)?.length, 2);
  assert.equal(note.match(/match \/ adapted with reason \/ rework/g)?.length, 2);
  assert.match(board, /href="[^"]*composition-notes\.md"/);
  assert.match(board, /href="[^"]*scene-review\.json"/);
  assert.match(board, /href="[^"]*play-space\.html"/);
  assert.match(board, /href="[^"]*swtor-environment-observations\.md"/);
} finally {
  fs.rmSync(h, { recursive: true, force: true });
}
assert(!needsClearInterval([{ phases: [] }]));
assert(
  needsClearInterval([
    {
      phases: [
        ['snow', 1],
        ['clear', 0]
      ]
    }
  ])
);
await assert.rejects(verify(job, os.tmpdir()), /No verification matrix/);
await assert.rejects(verify({ ...job, file: '_MP_LAND_GEONOSIS.TED' }, os.tmpdir()), /Unregistered mount/);
await assert.rejects(verify(job, os.tmpdir(), { workers: 100 }), /one or two/);
console.log('PASS scout: padded slope, live slot inventory, no inferred approvals, photo byte/dedup, composition worksheet, known route and weather gates');
