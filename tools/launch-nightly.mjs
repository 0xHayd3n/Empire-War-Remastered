import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const windows = process.platform === 'win32';
const flags = process.argv.slice(2);
const hash = (...parts) => {
  const h = createHash('sha256');
  for (const part of parts) h.update(part).update('\0');
  return h.digest('hex');
};

function git(...args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (r.status !== 0) throw new Error(r.error?.message || r.stderr.trim() || `git ${args.join(' ')} failed`);
  return r.stdout.trim();
}

const branch = () => git('branch', '--show-current');
const dirty = () => git('status', '--porcelain=v1', '--untracked-files=normal') !== '';
function update() {
  if (dirty()) return console.log('Local edits found: launching them without pulling.');
  if (flags.includes('--no-update')) return console.log('Launching local Nightly without pulling.');
  let tip;
  try {
    git('fetch', '--no-tags', 'origin', 'refs/heads/nightly');
    tip = git('rev-parse', 'FETCH_HEAD');
  } catch (error) {
    console.warn(`Could not fetch origin/nightly. Launching local Nightly instead.\n${error.message}`);
    return;
  }
  if (branch() !== 'nightly') throw new Error('The checkout changed branches during fetch. Nothing was merged.');
  if (dirty()) return console.log('Local edits appeared during fetch: launching them without merging.');
  const head = git('rev-parse', 'HEAD');
  if (tip === head) return console.log('Nightly is up to date.');
  const [ahead, behind] = git('rev-list', '--left-right', '--count', `${head}...${tip}`).split(/\s+/).map(Number);
  if (ahead) return console.log(`Local Nightly ${behind ? 'has diverged from' : 'is ahead of'} origin/nightly; leaving those commits intact.`);
  git('-c', 'merge.autostash=false', 'merge', '--ff-only', tip);
  console.log(`Updated Nightly: ${head.slice(0, 7)} → ${tip.slice(0, 7)}.`);
}

function dependencies() {
  const stamp = path.join(root, 'node_modules', '.nightly-launch-deps');
  const id = hash(process.version, readFileSync(path.join(root, 'package.json')), readFileSync(path.join(root, 'package-lock.json')));
  try {
    if (readFileSync(stamp, 'utf8') === id) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const args = ['ci', '--no-audit', '--no-fund'];
  const r = windows
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm ' + args.join(' ')], { cwd: root, stdio: 'inherit' })
    : spawnSync('npm', args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(r.error?.message || 'npm ci failed; Universal was not started.');
  mkdirSync(path.dirname(stamp), { recursive: true });
  writeFileSync(stamp, id);
}

const urlFor = port => `http://127.0.0.1:${port}/`;
async function matches(url, id) {
  try {
    const r = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(500) });
    return r.ok && r.headers.get('X-EaW-Universal') === '1' && r.headers.get('X-EaW-Nightly-Launch') === id;
  } catch {
    return false;
  }
}
function free(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function start(first, id) {
  const offsets = [0, 8, 16, 24, 32, 40].filter(offset => first + offset + 7 <= 65535);
  for (const offset of offsets) {
    const url = urlFor(first + offset);
    if (await matches(url, id)) return { url, reused: true };
  }
  for (const offset of offsets) {
    const port = first + offset, url = urlFor(port);
    if (!(await Promise.all(Array.from({ length: 8 }, (_, i) => free(port + i)))).every(Boolean)) continue;
    const log = path.join(os.tmpdir(), `eaw-nightly-${process.pid}-${port}.log`);
    const output = openSync(log, 'wx');
    let child;
    try {
      child = spawn(process.execPath, ['server.mjs', '--universal', '--port', String(port)], {
        cwd: root, detached: true, windowsHide: true, stdio: ['ignore', output, output],
        env: { ...process.env, SWR_NIGHTLY_LAUNCH_ID: id }
      });
    } finally {
      closeSync(output);
    }
    let failure;
    child.once('error', error => { failure = error.message; });
    child.once('exit', (code, signal) => { failure = `exit ${code ?? signal}`; });
    const until = Date.now() + 20000;
    while (!failure && Date.now() < until) {
      if (await matches(url, id)) {
        child.unref();
        return { url, log };
      }
      await delay(150);
    }
    if (failure && /EADDRINUSE/.test(readFileSync(log, 'utf8'))) continue;
    if (!failure) child.kill();
    throw new Error(`Universal did not start (${failure || 'timed out'}). See ${log}`);
  }
  throw new Error('No free eight-port Universal range. Existing servers were left alone.');
}

function openBrowser(url) {
  let command, args;
  if (windows) {
    command = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe');
    args = ['url.dll,FileProtocolHandler', url];
  } else {
    command = process.platform === 'darwin' ? 'open' : 'xdg-open';
    args = [url];
  }
  const child = spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true });
  child.once('error', () => console.warn(`Could not open the browser; open ${url}`));
  child.unref();
}

try {
  if (flags.some(flag => !['--no-update', '--no-open'].includes(flag))) throw new Error('Usage: node tools/launch-nightly.mjs [--no-update] [--no-open]');
  const first = Number(process.env.SWR_UNIVERSAL_PORT || 8590);
  if (!Number.isInteger(first) || first < 1024 || first + 7 > 65535) throw new Error('SWR_UNIVERSAL_PORT must start a valid eight-port range.');
  if (branch() !== 'nightly') throw new Error('Open a checkout on the nightly branch. This launcher does not switch branches.');
  update();
  dependencies();
  // A clean revision can safely reuse its own server. Dirty previews get a new instance.
  const id = hash(root, git('rev-parse', 'HEAD'), process.env.SWR_GAME || '', process.env.SWR_UNIVERSAL_LIBRARY || '', dirty() ? randomUUID() : 'clean');
  const result = await start(first, id);
  console.log(`${result.reused ? 'Reusing' : 'Launched'} Universal Nightly: ${result.url}`);
  if (result.log) console.log(`Server log: ${result.log}`);
  if (result.url !== urlFor(first)) console.log('Using a different port to leave the other server alone. Browser saves/settings are tied to their original ports.');
  if (!flags.includes('--no-open')) openBrowser(result.url);
} catch (error) {
  console.error(`Launch Nightly: ${error.message}`);
  process.exitCode = 1;
}
