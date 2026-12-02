// Build-contract test for the isolated Fiber renderer stack. No browser, no game data.
// Run with: node renderer-stack/test/build.test.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRendererStack, TABLES } from '../build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STACK = path.resolve(HERE, '..');
const PINS = {
  three: '0.182.0',
  react: '19.2.6',
  'react-dom': '19.2.6',
  '@react-three/fiber': '9.8.2',
  '@takram/three-atmosphere': '0.19.1',
  postprocessing: '6.38.3',
  esbuild: '0.27.3'
};

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function assertPinnedVersions() {
  const pkg = readJson(path.join(STACK, 'package.json'));
  const installed = name => readJson(path.join(STACK, 'node_modules', name, 'package.json')).version;
  for (const [name, version] of Object.entries(PINS)) {
    const declared = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
    assert.equal(declared, version, `${name} must be pinned to ${version} in package.json`);
    assert.equal(installed(name), version, `${name} must resolve to ${version}`);
  }
  const lock = readJson(path.join(STACK, 'package-lock.json'));
  assert.equal(lock.lockfileVersion, 3, 'package-lock.json must be npm v3');
  assert.equal(lock.packages[''].dependencies['three'], PINS.three, 'Lockfile is out of sync with package.json');
}

function assertNoCdn(bundle, label) {
  const remote = /(?:https?:)?\/\/(?:cdn\.|unpkg\.com|esm\.sh|cdn\.jsdelivr|cdnjs\.)/i.exec(bundle);
  assert.equal(remote, null, `${label} must not reference a remote CDN (${remote && remote[0]})`);
  assert.equal(/import\s*\(\s*["'`]https?:/i.test(bundle), false, `${label} must not dynamically import a remote module`);
}

function filesIn(dir) {
  return existsSync(dir) ? readdirSync(dir).filter(name => !name.startsWith('.')) : [];
}

async function main() {
  assertPinnedVersions();

  const root = mkdtempSync(path.join(tmpdir(), 'ewr-fiber-build-'));
  // Fixture entries must live inside renderer-stack so `three`/`react` resolve from here.
  const fixtureDir = mkdtempSync(path.join(HERE, '.tmp-'));
  const singleDir = path.join(root, 'single');
  const bothDir = path.join(root, 'both');
  try {
    // 1. fiber.js only: one lazy ESM entry, no orbital artefact, no tables.
    const absentOrbital = path.join(fixtureDir, 'no-orbital.js');
    const single = await buildRendererStack({
      outputDir: singleDir,
      fiberEntry: path.join(STACK, 'fiber.js'),
      orbitalEntry: absentOrbital,
      entryDir: STACK,
      log: () => {}
    });
    assert.deepEqual(filesIn(singleDir).sort(), ['runtime.js'], 'fiber-only build emits runtime.js alone');
    assert.equal(single.hasOrbital, false);
    assert.equal(single.splitting, false);
    assert.equal(single.orbitalFile, null);
    assert.deepEqual(single.tables, []);
    const runtime = readFileSync(path.join(singleDir, 'runtime.js'), 'utf8');
    assert.match(runtime, /export\s*\{/, 'runtime.js is an ESM module with exports');
    assert.match(runtime, /createFiberRenderer/, 'runtime.js exports createFiberRenderer');
    assert.match(runtime, /fiberRendererInfo/, 'runtime.js exports the revision facts');
    assert.match(runtime, /isFiberRenderer/, 'runtime.js exposes the renderer marker');
    assert.match(runtime, /updateRanges/, 'runtime.js carries the r169 texture bridge');
    assertNoCdn(runtime, 'runtime.js');

    // 2. fiber.js + orbital.js: split build, orbital entry and atmosphere tables.
    const stub = path.join(fixtureDir, 'orbital-fixture.js');
    writeFileSync(
      stub,
      [
        "import * as THREE from 'three';",
        "import { createElement } from 'react';",
        'export const orbitalInfo = { revision: THREE.REVISION };',
        "export function createSpaceAtmosphere() { return { frames: 0, render: () => createElement('group') }; }"
      ].join('\n')
    );
    const both = await buildRendererStack({
      outputDir: bothDir,
      fiberEntry: path.join(STACK, 'fiber.js'),
      orbitalEntry: stub,
      entryDir: STACK,
      log: () => {}
    });
    assert.equal(both.hasOrbital, true);
    assert.equal(both.splitting, true, 'both entries must build with code splitting');
    const bothFiles = filesIn(bothDir);
    for (const name of ['orbital.js', 'runtime.js', 'tables'])
      assert.equal(bothFiles.includes(name), true, `both-entry build emits ${name}`);
    assert.equal(bothFiles.includes('chunks'), false, 'shared chunks stay at the output root (servable one-segment path)');
    assert.equal(
      bothFiles.some(name => /^fiber-[A-Z0-9]+\.js$/.test(name)),
      true,
      'shared chunk is a root-level fiber-<hash>.js file'
    );
    assert.equal(both.chunks.length > 0, true, 'splitting must emit a shared chunk');
    for (const name of TABLES) {
      const copied = path.join(bothDir, 'tables', `${name}.bin`);
      assert.equal(existsSync(copied), true, `tables/${name}.bin must be copied for orbital.js`);
      assert.deepEqual(
        readFileSync(copied),
        readFileSync(path.join(STACK, 'node_modules', '@takram', 'three-atmosphere', 'assets', `${name}.bin`)),
        `tables/${name}.bin must match the pinned package asset`
      );
    }
    const orbital = readFileSync(path.join(bothDir, 'orbital.js'), 'utf8');
    assert.match(orbital, /createSpaceAtmosphere/, 'orbital.js exposes the atmosphere factory');
    assertNoCdn(orbital, 'orbital.js');
    const splitRuntime = readFileSync(path.join(bothDir, 'runtime.js'), 'utf8');
    assertNoCdn(splitRuntime, 'runtime.js (split)');

    // Three/React must live in exactly one emitted module, not in both entries.
    const threeOwners = [];
    const reactOwners = [];
    for (const [file, meta] of Object.entries(both.metafile.outputs)) {
      for (const input of Object.keys(meta.inputs)) {
        const normalized = input.replaceAll('\\', '/');
        if (
          normalized.includes('node_modules/three/build/three.core.js') ||
          normalized.includes('node_modules/three/build/three.module.js')
        )
          threeOwners.push(file);
        if (normalized.includes('node_modules/react/index.js') || normalized.includes('node_modules/react/cjs/react.production.js'))
          reactOwners.push(file);
      }
    }
    const unique = list => [...new Set(list.map(file => path.basename(file)))];
    assert.equal(unique(threeOwners).length, 1, `Three must be emitted once (owners: ${unique(threeOwners).join(', ')})`);
    assert.equal(unique(reactOwners).length, 1, `React must be emitted once (owners: ${unique(reactOwners).join(', ')})`);
    const chunkHasThree = both.chunks.some(chunk => /three\.(module|core)\.js/.test(readFileSync(chunk, 'utf8')));
    assert.equal(chunkHasThree, true, 'the shared chunk carries Three');

    // 3. --no-splitting keeps two self-contained entries.
    const noSplitDir = path.join(root, 'no-split');
    const noSplit = await buildRendererStack({
      outputDir: noSplitDir,
      fiberEntry: path.join(STACK, 'fiber.js'),
      orbitalEntry: absentOrbital,
      entryDir: STACK,
      splitting: false,
      log: () => {}
    });
    assert.equal(noSplit.hasOrbital, false, 'an absent orbital.js entry is not emitted');
    await buildRendererStack({
      outputDir: noSplitDir,
      splitting: false,
      fiberEntry: path.join(STACK, 'fiber.js'),
      orbitalEntry: stub,
      entryDir: STACK,
      log: () => {}
    });
    assert.equal(readdirSync(noSplitDir).includes('chunks'), false, '--no-splitting must not emit chunks');
    assert.equal(
      readdirSync(noSplitDir).some(name => /^fiber-[A-Z0-9]+\.js$/.test(name)),
      false,
      '--no-splitting must not emit a shared chunk'
    );
    assert.equal(readFileSync(path.join(noSplitDir, 'runtime.js'), 'utf8').includes('WebGLRenderer'), true);

    // 4. Stale artefacts are removed when orbital.js disappears again.
    await buildRendererStack({
      outputDir: bothDir,
      fiberEntry: path.join(STACK, 'fiber.js'),
      orbitalEntry: absentOrbital,
      entryDir: STACK,
      log: () => {}
    });
    assert.deepEqual(filesIn(bothDir), ['runtime.js'], 'a rebuild without orbital.js clears the old orbital output');
    assert.equal(readFileSync(path.join(bothDir, 'runtime.js'), 'utf8').includes('createFiberRenderer'), true);

    // 5. Generated output stays out of the repository.
    const ignore = readFileSync(path.join(STACK, '..', '.gitignore'), 'utf8');
    if (existsSync(path.join(STACK, '..', '.gitignore')))
      assert.match(ignore, /\/public\/vendor\/fiber\//, 'generated Fiber output must stay gitignored');

    console.log('PASS renderer-stack build: pinned deps, lazy ESM runtime, orbital tables, shared Three chunk, no CDN.');
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
