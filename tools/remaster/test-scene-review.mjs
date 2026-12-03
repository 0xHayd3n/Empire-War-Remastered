/**
 * Offline fixture tests for scene-review.mjs. No network, no browser, no checkout writes.
 * Run: node --test test-scene-review.mjs
 *
 * These prove the contracts only: pins, crops, safe view ids, cached reference bytes,
 * captured frame names, escaping and the no-approval rule. They do not prove any map
 * looks right; that still needs mounted inspection.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { readSceneReview, sceneCss, scenePanels, SceneReviewError } from './scene-review.mjs';
import { requireResolvedSceneDirection } from './scene-direction.mjs';

const JOB = 'a'.repeat(64);
const VIEWS = ['signature-low', 'signature-command', 'open-control-low', 'open-control-command'];

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c ^= byte;
    for (let bit = 0; bit < 8; bit++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

function png(width = 640, height = 360, seed = 0) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x++) {
      const i = y * stride + 1 + x * 3;
      raw[i] = (seed * 37 + x) & 0xff;
      raw[i + 1] = (seed * 53 + y) & 0xff;
      raw[i + 2] = (seed * 71 + x + y) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// Header-only JPEG: readable as a reference, but its size cannot be sniffed cheaply.
const opaqueJpeg = () => Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

const sha256 = value => createHash('sha256').update(value).digest('hex');

function pin(root, name, bytes) {
  const digest = sha256(bytes);
  fs.writeFileSync(path.join(root, 'references', 'reviewed-images', digest), bytes);
  return { sha256: digest, page: `https://example.org/${name}`, visible: `${name} visible cue on the reference` };
}

function baseReview(views) {
  return {
    job: JOB,
    areas: [
      {
        id: 'signature',
        title: 'Signature ridge',
        low: 'signature-low',
        command: 'signature-command',
        anchors: [
          {
            sha256: views[0].sha256,
            crop: [0.1, 0.2, 0.5, 0.5],
            role: 'landform',
            cue: 'Broken ridge line above the route',
            avoid: 'no grey stone wall'
          },
          {
            sha256: views[1].sha256,
            crop: [0.25, 0.25, 0.5, 0.5],
            role: 'foliage',
            cue: 'Low grass tufts along the approach',
            avoid: 'no tree canopy at the crest'
          }
        ]
      },
      {
        id: 'open-control',
        title: 'Open control',
        low: 'open-control-low',
        command: 'open-control-command',
        anchors: [
          {
            sha256: views[1].sha256,
            crop: [0, 0, 1, 1],
            role: 'foliage',
            cue: 'Grass continues through the open lane',
            avoid: 'no planted stand across the lane'
          },
          {
            sha256: views[2].sha256,
            crop: [0.4, 0.3, 0.3, 0.3],
            role: 'materials',
            cue: 'Pale fractured stone at the edge',
            avoid: 'no wet specular sheen'
          },
          {
            sha256: views[3].sha256,
            crop: [0.2, 0.1, 0.6, 0.6],
            role: 'atmosphere',
            cue: 'Hazy far bank below the horizon',
            avoid: 'no hard fog wall'
          }
        ]
      }
    ]
  };
}

function workbench(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-review-'));
  fs.mkdirSync(path.join(root, 'references', 'reviewed-images'), { recursive: true });
  const dir = path.join(root, 'captures');
  fs.mkdirSync(dir, { recursive: true });
  const views = [
    pin(root, 'ridge', options.referenceBytes ?? png(640, 360, 1)),
    pin(root, 'grass', png(640, 360, 2)),
    pin(root, 'stone', png(640, 360, 3)),
    pin(root, 'far-bank', png(640, 360, 4)),
    pin(root, 'moss', png(480, 320, 5))
  ];
  const brief = { job: JOB, planet: 'Test world', views };
  const review = baseReview(views);
  const file = path.join(root, 'review.json');
  fs.writeFileSync(file, JSON.stringify(review));
  const states = { original: 'Stock', remaster: 'Remaster' };
  return { root, dir, file, job: { id: JOB }, brief, review, states, views };
}

function writeFrames(w, states = w.states) {
  for (const view of VIEWS)
    for (const suffix of Object.keys(states))
      fs.writeFileSync(path.join(w.dir, `${view}-${suffix}.png`), png(320, 180, view.length + suffix.length));
}

const fails = (fn, code) => assert.throws(fn, error => error instanceof SceneReviewError && error.code === code, `expected ${code}`);

function rewrite(w, mutate) {
  const review = structuredClone(w.review);
  mutate(review);
  fs.writeFileSync(w.file, JSON.stringify(review));
  return review;
}

function addArtDirection(review) {
  const [ridge, turf] = review.areas[0].anchors;
  const [margin, stone, haze] = review.areas[1].anchors;
  const anchor = (a, scale, supports, use = 'target') => Object.assign(a, {
    scale, supports, use, authority: 'local-setting', caveat: 'Warm light; do not sample a literal color.'
  });
  anchor(ridge, 'wide', 'landform');
  anchor(turf, 'close', 'transition');
  turf.scaleAnchor = 'Compare grass height to the visible doorway.';
  anchor(margin, 'mid', 'materials');
  anchor(stone, 'mid', 'materials', 'negative');
  anchor(haze, 'wide', 'atmosphere');
  const cue = (id, area, camera, topic, a) => ({
    id, area, cameras: [camera], topic, evidence: [a.sha256], confidence: 'medium', treatment: 'adapt',
    inference: 'Observed scale supports a clearer edge, not its exact width.',
    decision: 'Keep the route and adapt the local material boundary.',
    check: 'Verify the boundary stays readable without covering the route.'
  });
  review.artDirection = {
    identity: 'Open grass with shallow rock ridges and worn approaches.', setting: 'Test world, the stock outdoor battlefield region.',
    keep: ['Keep the exposed deployment lane.'], avoid: ['No walls across the skyline.'], contrasts: ['Warm loam against pale stone.'],
    climateRange: 'Clear and dusty looks must separate near surfaces.', adaptationBudget: 'Adapt coverage, not the traverse width.',
    stopRule: 'Stop when all three cues read at the pinned cameras.', tradeoff: 'Do not trade visible infantry for thicker grass.',
    openQuestions: ['Does the field stay legible at noon?'], cues: [
      cue('grass-edge', 'signature', 'signature-low', 'transition', turf),
      cue('ridge-form', 'signature', 'signature-command', 'landform', ridge),
      cue('open-lane', 'open-control', 'open-control-command', 'materials', margin)
    ]
  };
}

test('art direction ties observations, inference and a mounted check to the right area', () => {
  const w = workbench();
  try {
    const input = rewrite(w, addArtDirection);
    const scene = readSceneReview(w.file, w.job, w.brief);
    assert.equal(scene.artDirection.cues[0].id, 'grass-edge');
    assert.equal(scene.areas[1].anchors[1].use, 'negative');
    writeFrames(w);
    const html = scenePanels(scene, w.brief, w.root, w.dir, w.states);
    assert.match(html, /Open grass with shallow rock ridges/);
    assert.match(html, /Negative example · not a target/);
    assert.match(html, /Show full cached reference/);
    assert.match(html, /Observed scale supports a clearer edge/);
    assert.match(html, /Verify the boundary stays readable/);
    assert.match(html, /grass-edge/);
    assert.equal(readSceneReview(w.file, w.job, w.brief).approval, false);
    assert.equal(input.artDirection.cues.length, 3);
  } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
});

test('attractive scene references cannot substitute for a targeted, pinned cue', () => {
  const w = workbench();
  try {
    const reject = (mutate, error) => {
      rewrite(w, review => { addArtDirection(review); mutate(review); });
      assert.throws(() => readSceneReview(w.file, w.job, w.brief), error);
    };
    reject(r => { r.areas[0].anchors[1].supports = 'foliage'; }, /grass-edge.*transition/);
    reject(r => { r.artDirection.cues[0].evidence = [w.views[4].sha256]; }, /grass-edge.*anchor in signature/);
    reject(r => { r.artDirection.cues[2].evidence = [r.areas[1].anchors[1].sha256]; }, /open-lane.*negative/);
    reject(r => {
      Object.assign(r.areas[1].anchors[2], { use: 'counterpoint', supports: 'materials' });
    }, /open-lane.*resolve.*counterpoint/);
    reject(r => { r.artDirection.cues[0].confidence = 'low'; }, /grass-edge.*low confidence/);
  } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
});

test('unresolved cues can be auditioned but cannot start a promotion verification', () => {
  const w = workbench(), read = () => readSceneReview(w.file, w.job, w.brief);
  try {
    assert.throws(() => requireResolvedSceneDirection(read()), /needs a scene plan with pinned art direction/);
    rewrite(w, r => {
      addArtDirection(r);
      Object.assign(r.areas[1].anchors[2], { use: 'counterpoint', supports: 'materials' });
      r.artDirection.cues[2].treatment = 'research';
    });
    const research = read();
    assert.equal(research.artDirection.cues[2].treatment, 'research');
    assert.throws(() => requireResolvedSceneDirection(research), /still in research: open-lane/);
    rewrite(w, r => {
      addArtDirection(r);
      Object.assign(r.areas[1].anchors[2], { use: 'counterpoint', supports: 'materials' });
      Object.assign(r.artDirection.cues[2], {
        treatment: 'retain', confidence: 'low', evidence: [],
        stockWitness: 'The mounted stock view shows bare earth under the squad.',
        resolution: 'The wet-bank reference does not govern this dry deployment lane.'
      });
    });
    const resolved = read();
    requireResolvedSceneDirection(resolved);
    assert.match(resolved.artDirection.cues[2].stockWitness, /stock view/);
    assert.equal(resolved.approval, false);
  } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
});

test('valid review returns a job-bound, unapproved manifest with brief source context', () => {
  const w = workbench();
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    assert.equal(manifest.format, 1);
    assert.equal(manifest.kind, 'scene-review');
    assert.equal(manifest.approval, false);
    assert.equal(manifest.job, JOB);
    assert.deepEqual(
      manifest.areas.map(area => area.id),
      ['signature', 'open-control']
    );
    const anchor = manifest.areas[0].anchors[0];
    assert.deepEqual(anchor.crop, [0.1, 0.2, 0.5, 0.5]);
    assert.equal(anchor.page, w.views[0].page);
    assert.equal(anchor.visible, w.views[0].visible);
    assert.equal(manifest.areas[0].anchors.length, 2);
    assert.equal(manifest.areas[1].anchors.length, 3);
    const views = manifest.areas.flatMap(area => [area.low, area.command]);
    assert.equal(new Set(views).size, 4);
    // A string job id is also acceptable; an anchor may be reused across areas.
    assert.equal(readSceneReview(w.file, JOB, w.brief).job, JOB);
    assert.equal(manifest.areas[0].anchors[1].sha256, manifest.areas[1].anchors[0].sha256);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('panels show cropped refs with full sources, then low and command frames under dir', () => {
  const w = workbench();
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    writeFrames(w);
    const html = scenePanels(manifest, w.brief, w.root, w.dir, w.states);
    assert.match(html, /^<!doctype html>/);
    assert.ok(html.includes(sceneCss));
    assert.ok(html.includes('data-approval="false"'));
    assert.match(html, /not an approval/i);
    for (const view of VIEWS) {
      const low = `${view}`;
      for (const suffix of Object.keys(w.states)) {
        const name = `${low}-${suffix}.png`;
        assert.ok(html.includes(name), `missing ${name}`);
        const href = pathToFileUrl(w.dir, name);
        assert.ok(html.includes(href), `missing file link for ${name}`);
        // The link must resolve back to the capture, not merely look like a file URL.
        assert.equal(fileURLToPath(href), path.join(w.dir, name), `unresolvable file link for ${name}`);
      }
      assert.ok(html.includes(`<code>${view}</code>`), `missing view id ${view}`);
    }
    // Exact crop geometry: normalized viewBox plus the source-derived aspect ratio.
    assert.ok(html.includes('viewBox="0.1 0.2 0.5 0.5"'));
    assert.ok(html.includes('--scene-clip-aspect:320.00/180.00'));
    assert.ok(html.includes('preserveAspectRatio="none"'));
    assert.ok(!html.includes('crop approximate'));
    // Every anchor keeps the full source link; both areas and all roles render.
    for (const view of w.views.slice(0, 4)) assert.ok(html.includes(`href="${view.page}"`));
    for (const role of ['landform', 'foliage', 'materials', 'atmosphere']) assert.ok(html.includes(`scene-chip ${role}`));
    assert.ok(html.includes('id="signature"') && html.includes('id="open-control"'));
    // No embedded remote resource: only local file images are loaded.
    const embedded = [...html.matchAll(/<(?:img|image)\b[^>]*(?:src|href)="([^"]+)"/g)].map(match => match[1]);
    assert.equal(embedded.length, 5 + VIEWS.length * Object.keys(w.states).length);
    assert.ok(
      embedded.every(url => url.startsWith('file:')),
      'remote image embedded'
    );
    assert.ok(!/src="https?:/i.test(html));
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('unknown, duplicate and malformed pins are refused', () => {
  const w = workbench();
  try {
    rewrite(w, review => (review.areas[0].anchors[0].sha256 = 'b'.repeat(64)));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_PIN');
    rewrite(w, () => {});
    fails(() => readSceneReview(w.file, w.job, { ...w.brief, views: [...w.brief.views, w.brief.views[0]] }), 'SCENE_REVIEW_PIN');
    for (const broken of [
      { ...w.views[0], visible: undefined },
      { ...w.views[0], visible: '   ' },
      { ...w.views[0], page: 'http://example.org/ridge' },
      { ...w.views[0], page: 'not a url' },
      { ...w.views[0], sha256: 'not-a-hash' }
    ]) {
      const views = [broken, ...w.brief.views.slice(1)];
      fails(() => readSceneReview(w.file, w.job, { ...w.brief, views }), 'SCENE_REVIEW_PIN');
    }
    fails(() => readSceneReview(w.file, w.job, { ...w.brief, views: [] }), 'SCENE_REVIEW_BRIEF');
    fails(() => readSceneReview(w.file, w.job, { ...w.brief, job: 'c'.repeat(64) }), 'SCENE_REVIEW_JOB');
    fails(() => readSceneReview(w.file, { id: 'c'.repeat(64) }, w.brief), 'SCENE_REVIEW_JOB');
    rewrite(w, review => (review.job = 'c'.repeat(64)));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_JOB');
    rewrite(w, review => review.areas[0].anchors.push({ ...review.areas[0].anchors[0] }));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_ANCHORS');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('two or three anchors per area, a known role and real cues are required', () => {
  const w = workbench();
  try {
    rewrite(w, review => (review.areas[0].anchors = [review.areas[0].anchors[0]]));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_ANCHORS');
    rewrite(w, review => {
      const anchor = review.areas[0].anchors[1];
      review.areas[0].anchors = [
        anchor,
        { ...anchor, crop: [0, 0, 0.2, 0.2] },
        { ...anchor, crop: [0, 0, 0.3, 0.3] },
        { ...anchor, crop: [0, 0, 0.4, 0.4] }
      ];
    });
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_ANCHORS');
    rewrite(w, review => (review.areas[0].anchors[0].role = 'lighting'));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_ROLE');
    rewrite(w, review => (review.areas[0].anchors[0].cue = 'ridge'));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_CUE');
    rewrite(w, review => (review.areas[0].anchors[0].avoid = ''));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_CUE');
    rewrite(w, review => (review.areas[0].title = '  '));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_AREA');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('bad crops are refused rather than silently clamped', () => {
  const w = workbench();
  try {
    for (const crop of [
      [0.9, 0.2, 0.5, 0.5],
      [-0.1, 0.2, 0.5, 0.5],
      [0.1, 1, 0.5, 0.5],
      [0.1, 0.1, 0, 0.5],
      [0.1, 0.1, 0.5, -0.2],
      [0.1, 0.1, 0.5],
      ['0.1', 0.1, 0.5, 0.5],
      [0.1, 0.1, Number.NaN, 0.5]
    ]) {
      rewrite(w, review => (review.areas[0].anchors[0].crop = crop));
      fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_CROP');
    }
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('unsafe or duplicated view ids are refused', () => {
  const w = workbench();
  try {
    const unsafe = [
      '../etc/passwd',
      'Signature-low',
      'signature low',
      'signature/low',
      '',
      'signature-low.png',
      'signature--low',
      'signature_'
    ];
    for (const id of unsafe) {
      rewrite(w, review => (review.areas[0].low = id));
      fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_VIEW');
    }
    rewrite(w, review => (review.areas[0].command = review.areas[0].low));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_VIEW');
    rewrite(w, review => (review.areas[1].low = 'signature-low'));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_VIEW');
    rewrite(w, review => (review.areas[1].id = 'signature'));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_AREAS');
    rewrite(w, review => (review.areas[1].id = 'another-area'));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_AREAS');
    rewrite(w, review => (review.areas = review.areas.slice(0, 1)));
    fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_AREAS');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('approvals are rejected and the manifest never claims one', () => {
  const w = workbench();
  try {
    for (const approval of [true, 'yes', 1]) {
      rewrite(w, review => (review.approval = approval));
      fails(() => readSceneReview(w.file, w.job, w.brief), 'SCENE_REVIEW_APPROVAL');
    }
    rewrite(w, review => (review.approval = false));
    const manifest = readSceneReview(w.file, w.job, w.brief);
    assert.equal(manifest.approval, false);
    writeFrames(w);
    const html = scenePanels(manifest, w.brief, w.root, w.dir, w.states);
    assert.match(html, /not an approval/i);
    assert.ok(!/approved/i.test(html));
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('missing, empty or non-PNG frames fail before any panel is built', () => {
  const w = workbench();
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    writeFrames(w);
    const before = fs.readFileSync(path.join(w.dir, 'signature-command-remaster.png'));
    fs.rmSync(path.join(w.dir, 'signature-command-remaster.png'));
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_FRAME');
    fs.writeFileSync(path.join(w.dir, 'signature-command-remaster.png'), Buffer.alloc(0));
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_FRAME');
    fs.writeFileSync(path.join(w.dir, 'signature-command-remaster.png'), Buffer.from('not a png capture'));
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_FRAME');
    fs.writeFileSync(path.join(w.dir, 'signature-command-remaster.png'), before);
    // An extra state the caller named but never captured is a missing frame, not a blank panel.
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, { ...w.states, silhouette: 'Silhouette' }), 'SCENE_REVIEW_FRAME');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('changed or missing cached reference bytes are refused', () => {
  const w = workbench();
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    writeFrames(w);
    const cached = path.join(w.root, 'references', 'reviewed-images', w.views[2].sha256);
    fs.writeFileSync(cached, png(640, 360, 99));
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_REFERENCE');
    fs.rmSync(cached);
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_REFERENCE');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('panel text and state labels are escaped, never markup', () => {
  const w = workbench();
  try {
    rewrite(w, review => {
      review.areas[0].title = '<script>alert("title")</script> & ridge';
      review.areas[0].anchors[0].cue = '<img src=x onerror=alert(1)> ridge cue';
      review.areas[0].anchors[0].avoid = '"><svg onload=alert(2)>';
      review.areas[1].anchors[1].cue = 'Stone <b>edge</b> with & ampersand';
    });
    const manifest = readSceneReview(w.file, w.job, w.brief);
    const states = { original: '<b>Stock</b> & "original"', remaster: 'Remaster' };
    writeFrames(w, states);
    const html = scenePanels(manifest, w.brief, w.root, w.dir, states);
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(!html.includes('<svg onload'));
    assert.ok(!html.includes('<b>Stock</b>'));
    assert.ok(html.includes('&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt; &amp; ridge'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt; ridge cue'));
    assert.ok(html.includes('&quot;&gt;&lt;svg onload=alert(2)&gt;'));
    assert.ok(html.includes('&lt;b&gt;Stock&lt;/b&gt; &amp; &quot;original&quot;'));
    assert.ok(html.includes('Stone &lt;b&gt;edge&lt;/b&gt; with &amp; ampersand'));
    // The manifest keeps the original text; escaping belongs to the page only.
    assert.equal(manifest.areas[0].title, '<script>alert("title")</script> & ridge');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('states and workbench paths are validated', () => {
  const w = workbench();
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    writeFrames(w);
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, {}), 'SCENE_REVIEW_STATE');
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, { '../escape': 'Bad' }), 'SCENE_REVIEW_STATE');
    fails(() => scenePanels(manifest, w.brief, w.root, w.dir, { original: '' }), 'SCENE_REVIEW_STATE');
    fails(
      () =>
        scenePanels(manifest, w.brief, w.root, w.dir, {
          original: 'Stock',
          remaster: 'Remaster',
          ground: 'G',
          silhouette: 'S',
          extra: 'E',
          more: 'M',
          ninth: 'N',
          tenth: 'T',
          eleventh: 'E'
        }),
      'SCENE_REVIEW_STATE'
    );
    fails(() => scenePanels(manifest, w.brief, '', w.dir, w.states), 'SCENE_REVIEW_HOME');
    fails(() => scenePanels(manifest, w.brief, w.root, '', w.states), 'SCENE_REVIEW_DIR');
    fails(() => scenePanels({ ...manifest, job: 'c'.repeat(64) }, w.brief, w.root, w.dir, w.states), 'SCENE_REVIEW_JOB');
    fails(() => readSceneReview(path.join(w.root, 'missing.json'), w.job, w.brief), 'SCENE_REVIEW_FILE');
    // The audition board's seven states are accepted and every frame is named under dir.
    const seven = {
      original: 'Stock',
      silhouette: 'Untextured landform',
      ground: 'Material with planting hidden',
      remaster: 'Candidate',
      atmosphere: 'Candidate · shipping atmosphere',
      pan: 'Candidate · short camera pan',
      restored: 'Restored stock'
    };
    writeFrames(w, seven);
    const panel = scenePanels(manifest, w.brief, w.root, w.dir, seven);
    for (const view of VIEWS) assert.ok(panel.includes(`${view}-pan.png`), `missing pan for ${view}`);
    assert.ok(panel.includes('Untextured landform'));
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test('an unreadable reference size falls back to a containing crop, not a stretch', () => {
  const w = workbench({ referenceBytes: opaqueJpeg() });
  try {
    const manifest = readSceneReview(w.file, w.job, w.brief);
    writeFrames(w);
    const html = scenePanels(manifest, w.brief, w.root, w.dir, w.states);
    assert.ok(html.includes('scene-clip-approximate'));
    assert.ok(html.includes('crop approximate'));
    assert.ok(html.includes('preserveAspectRatio="xMidYMid slice"'));
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

// Build the expected href from the real path so POSIX absolute paths (/tmp/...),
// Windows drive paths (C:\...) and UNC paths all resolve the same way the generator's
// pathToFileURL does. Hand-joining 'file:///' produced file:////tmp/... on Linux.
function pathToFileUrl(dir, name) {
  return pathToFileURL(path.join(dir, name)).href;
}
