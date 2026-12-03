/**
 * Build the isolated Fiber runtime into a static asset directory.
 *
 *     node renderer-stack/build.mjs [outputDir] [--splitting|--no-splitting]
 *                                   [--minify] [--sourcemap]
 *
 * - `runtime.js` is the lazy ESM entry for `createFiberRenderer` (fiber.js). Importing it
 *   has no side effects; the game only imports it behind `?renderer=fiber`.
 * - When `orbital.js` exists in this directory it also becomes an entry (`orbital.js`) and
 *   the Takram atmosphere tables are copied to `<outputDir>/tables/` so the orbital code
 *   can resolve them relative to `./tables/`.
 * - With both entries the build uses esbuild code splitting so Three, React and R3F are
 *   emitted once as a shared chunk instead of being duplicated in both entries.
 *
 * Output defaults to `public/vendor/fiber` (repo relative, gitignored). Generated files
 * are never committed and nothing is fetched from a CDN at runtime.
 */
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const DEFAULT_OUTPUT = path.join(REPO, 'public', 'vendor', 'fiber');
const TABLES = ['transmittance', 'scattering', 'irradiance', 'higher_order_scattering', 'stars'];
// Keep hashed shared chunks alongside the entries; the LUTs have their own subdirectory.
const CHUNK_FILE = /^fiber-[A-Z0-9]+\.js(?:\.map)?$/;

function rel(file) {
  const relative = path.relative(REPO, file).replaceAll('\\', '/');
  return relative.startsWith('..') ? file : relative;
}

function fileSize(file) {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
}

function chunkFiles(outputDir) {
  if (!existsSync(outputDir)) return [];
  return readdirSync(outputDir)
    .filter(name => CHUNK_FILE.test(name))
    .map(name => path.join(outputDir, name));
}

function cleanOutputs(outputDir) {
  // Only remove paths this script owns; the directory may be a shared static folder.
  for (const name of ['runtime.js', 'orbital.js', 'chunks', 'tables']) rmSync(path.join(outputDir, name), { recursive: true, force: true });
  for (const file of chunkFiles(outputDir)) rmSync(file, { force: true });
}

function copyTables(outputDir, assetsDir, log) {
  if (!existsSync(assetsDir))
    throw new Error(`Missing @takram/three-atmosphere assets at ${rel(assetsDir)}; run npm ci --prefix renderer-stack`);
  const dir = path.join(outputDir, 'tables');
  mkdirSync(dir, { recursive: true });
  const copied = [];
  for (const name of TABLES) {
    const from = path.join(assetsDir, `${name}.bin`);
    if (!existsSync(from)) throw new Error(`Missing atmosphere table ${name}.bin in @takram/three-atmosphere`);
    const to = path.join(dir, `${name}.bin`);
    cpSync(from, to);
    copied.push(to);
  }
  log(`Fiber tables -> ${rel(dir)}/ (${TABLES.join(', ')})`);
  return copied;
}

/**
 * Build the renderer stack.
 *
 * @param {object} [options]
 * @param {string} [options.outputDir] Defaults to `public/vendor/fiber` in the repo.
 * @param {string} [options.entryDir] Directory holding fiber.js/orbital.js.
 * @param {string} [options.fiberEntry]
 * @param {string} [options.orbitalEntry]
 * @param {string} [options.assetsDir]
 * @param {boolean|'auto'} [options.splitting='auto'] Split when both entries exist.
 * @param {boolean} [options.minify=false]
 * @param {boolean} [options.sourcemap=false]
 * @param {(message: string) => void} [options.log]
 */
export async function buildRendererStack(options = {}) {
  const entryDir = options.entryDir ? path.resolve(options.entryDir) : HERE;
  const outputDir = path.resolve(options.outputDir || DEFAULT_OUTPUT);
  const fiberEntry = options.fiberEntry ? path.resolve(options.fiberEntry) : path.join(entryDir, 'fiber.js');
  const orbitalEntry = options.orbitalEntry ? path.resolve(options.orbitalEntry) : path.join(entryDir, 'orbital.js');
  const assetsDir = options.assetsDir
    ? path.resolve(options.assetsDir)
    : path.join(entryDir, 'node_modules', '@takram', 'three-atmosphere', 'assets');
  const log = options.log || (message => console.log(message));
  if (!existsSync(fiberEntry)) throw new Error(`Fiber entry not found: ${fiberEntry}`);

  const hasOrbital = existsSync(orbitalEntry);
  const splitting = options.splitting === undefined || options.splitting === 'auto' ? hasOrbital : !!options.splitting;
  const entryPoints = { runtime: fiberEntry };
  if (hasOrbital) entryPoints.orbital = orbitalEntry;

  mkdirSync(outputDir, { recursive: true });
  cleanOutputs(outputDir);
  if (hasOrbital) copyTables(outputDir, assetsDir, log);

  const result = await build({
    absWorkingDir: entryDir,
    entryPoints,
    outdir: outputDir,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    splitting,
    chunkNames: 'fiber-[hash]',
    // orbital.js is written by the orbital owner and may use JSX in a .js file.
    loader: { '.js': 'jsx', '.jsx': 'jsx' },
    jsx: 'automatic',
    minify: !!options.minify,
    sourcemap: !!options.sourcemap,
    define: { 'process.env.NODE_ENV': '"production"' },
    metafile: true,
    logLevel: 'warning'
  });

  const outputs = result.metafile ? Object.keys(result.metafile.outputs) : [];
  const runtimeFile = path.join(outputDir, 'runtime.js');
  if (!existsSync(runtimeFile)) throw new Error(`Fiber build did not emit ${rel(runtimeFile)}`);
  if (hasOrbital && !existsSync(path.join(outputDir, 'orbital.js'))) throw new Error('Fiber build did not emit orbital.js');
  const chunks = chunkFiles(outputDir);

  log(`Fiber runtime -> ${rel(runtimeFile)} (${Math.round(fileSize(runtimeFile) / 1024)} KB)`);
  if (hasOrbital) log(`Fiber orbital -> ${rel(path.join(outputDir, 'orbital.js'))}`);
  if (chunks.length) log(`Fiber shared chunks -> ${rel(outputDir)}/ (${chunks.map(file => path.basename(file)).join(', ')})`);
  log(`Fiber splitting: ${splitting ? 'on (shared Three/React chunk)' : 'off'}`);

  return {
    outputDir,
    entryDir,
    hasOrbital,
    splitting,
    runtimeFile,
    orbitalFile: hasOrbital ? path.join(outputDir, 'orbital.js') : null,
    tables: hasOrbital ? TABLES.map(name => path.join(outputDir, 'tables', `${name}.bin`)) : [],
    chunks,
    outputs,
    metafile: result.metafile
  };
}

function parseArgs(argv) {
  const positional = [];
  const flags = new Set();
  for (const arg of argv) {
    if (arg.startsWith('--')) flags.add(arg);
    else positional.push(arg);
  }
  if (flags.has('--splitting') && flags.has('--no-splitting')) throw new Error('Use either --splitting or --no-splitting');
  const splitting = flags.has('--splitting') ? true : flags.has('--no-splitting') ? false : 'auto';
  return {
    outputDir: positional[0] ? path.resolve(positional[0]) : DEFAULT_OUTPUT,
    splitting,
    minify: flags.has('--minify'),
    sourcemap: flags.has('--sourcemap')
  };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  buildRendererStack(parseArgs(process.argv.slice(2))).catch(error => {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}

export { DEFAULT_OUTPUT, TABLES };
