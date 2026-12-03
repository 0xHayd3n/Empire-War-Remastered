import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import launch from './audition-launch.cjs';
import captureScene from './mounted-scene-audition.cjs';

const { auditionLaunch, checkPreviewRoute } = launch;
test('a HUD over nearly black terrain is not a usable landform control', () => {
  const field = value => ({ width: 20, height: 20, data: Buffer.alloc(20 * 20 * 4, value) });
  assert.throws(() => captureScene.checkLandformFrame(field(25)), /Landform control is blank/);
  assert.doesNotThrow(() => captureScene.checkLandformFrame(field(90)));
});

const expected = { job: 'a'.repeat(64), stamp: 'b'.repeat(64), presentation: 'ultra' };

test('a mounted title interface without the requested preview is not a slow battlefield', () => {
  assert.throws(() => checkPreviewRoute({ presentation: null }, expected), /did not forward the requested preview/);
  assert.throws(() => checkPreviewRoute({ ...expected, activePreview: null }, expected), /did not recognize the preview/);
  assert.throws(() => checkPreviewRoute({ ...expected, activePreview: 'ultra', job: 'other' }, expected), /binding differs from this checkout/);
  assert.throws(() => checkPreviewRoute({ ...expected, activePreview: 'ultra', stamp: 'other' }, expected), /binding differs from this checkout/);
  checkPreviewRoute({ ...expected, activePreview: 'ultra' }, expected);
});

test('a blocked audition reports the failed stage and cannot look like a completed capture', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audition-stage-test-'));
  try {
    for (const failed of ['host', 'interface', 'preview-route', 'map', 'binding', 'reveal', 'capture']) {
      const file = path.join(dir, 'launch.json'), trace = auditionLaunch(file, expected);
      trace.begin('host');
      if (failed !== 'host') trace.begin(failed);
      trace.block(new Error('fixture'), { loading: 'Loading interface' });
      const r = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(r.kind, 'audition-launch');
      assert.equal(r.state, 'blocked');
      assert.equal(r.stage, failed);
      assert.equal(r.lastObserved.loading, 'Loading interface');
      assert.equal(r.job, expected.job);
      assert.equal(r.error, 'fixture');
    }
    const file = path.join(dir, 'launch.json'), trace = auditionLaunch(file, expected);
    trace.begin('capture');
    trace.finish();
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(r.state, 'captured');
    assert.equal(r.steps.at(-1).stage, 'capture');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
