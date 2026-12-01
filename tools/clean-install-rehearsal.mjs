// Read-only rehearsal bookkeeping for the Windows packaged app. Nothing here installs, launches,
// unpacks or downloads anything: the artifact preflight only reads files, hashes them and compares
// version stamps, and the evidence check only judges the record an isolated rehearsal left behind.
// See docs/clean-install-rehearsal.md for the checklist the record answers.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.dirname(HERE);

export const INSTALLER = 'EmpireAtWarBrowserEdition-setup.exe';
export const RECORD_KIND = 'clean-install-rehearsal-record';
export const MIN_INSTALLER_BYTES = 1 << 20;
const NSIS_MARKER = 'Nullsoft';
const NSIS_SCAN_BYTES = 1 << 20;
const SEMVER = /^\d+\.\d+\.\d+$/;
const SHA256 = /^[0-9a-fA-F]{64}$/;
const MIN_NOTE = 12;
const MIN_REASON = 8;

// What every rehearsal must witness. `packaged` marks the steps that only mean anything when they
// happen inside the installed app: a browser page or the development server answers none of them.
export const OBSERVATIONS = [
  // the app prints `Desktop app <version> · <channel> build <stamp>`, so this step can be tied to the artifact
  { id: 'installed.launch', title: 'The installed packaged app starts', packaged: true, quotesVersion: true },
  { id: 'first-run.clean-profile', title: 'First launch ran with no settings, saves or library from an earlier install', packaged: true },
  { id: 'first-run.missing-game', title: 'First launch without a game copy shows the missing-game guidance', packaged: true },
  { id: 'discovery.gold-pack', title: 'The Gold Pack folder is found or accepted, and named back to the player', packaged: true },
  { id: 'edition.expansion', title: 'Forces of Corruption is the edition the app opens', packaged: true },
  { id: 'skirmish.stock-playable', title: 'A stock skirmish reaches a playable battle', packaged: true },
  {
    id: 'isolation.no-personal-state',
    title: 'No personal profile, existing settings, saves, installed app, Steam content or game copy was written',
    packaged: false
  }
];

// Signing, publishing and the updater are deliberately outside this rehearsal. Stated in every
// report so a passing preflight is never read as a passing release.
export const NOT_PROVEN = [
  'Authenticode signature and publisher identity: the rehearsal reads bytes, it never verifies or fetches a certificate',
  'The in-app updater downloading and installing a newer release',
  'macOS, Linux and Android bundles',
  'Installing over an existing personal copy, or any migration of personal settings and saves',
  'Steam Workshop content, mods, saves, multiplayer and gameplay beyond a first stock skirmish',
  'That the rehearsal target was isolated: the record states it and the evidence is the witness'
];

// A claim about the packaged app that names the development server is not that claim.
const DEV_SUBSTITUTE = /localhost|127\.0\.0\.1|:8590|play\.html|server\.mjs|dev server|SWR_GAME/i;
// Neither is a promise to take a screenshot later.
const PLACEHOLDER_EVIDENCE = /^(none|n\/a|tbd|no screenshot\b.*|screenshot (pending|to come)|not taken)$/i;

const readText = file => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};
const readJson = file => {
  const text = readText(file);
  if (text === null) return { missing: true };
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { invalid: error.message };
  }
};
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');
const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function catalog() {
  const checks = [];
  const add = (id, status, detail) => {
    checks.push({ id, status, detail });
    return status;
  };
  return { checks, add };
}

// A preflight blocks on what it could not inspect; a record also blocks on a step nobody covered.
function verdictOf(checks, { coverage = false } = {}) {
  if (checks.some(c => c.status === 'fail')) return 'fail';
  const blocking = coverage ? ['blocked', 'missing', 'not-run'] : ['blocked'];
  if (checks.some(c => blocking.includes(c.status))) return 'blocked';
  return 'pass';
}

function summarise(checks) {
  return ['pass', 'fail', 'blocked', 'not-run', 'missing']
    .map(status => `${checks.filter(c => c.status === status).length} ${status}`)
    .join(', ');
}

const report = (kind, fields) => ({ kind, tool: 'tools/clean-install-rehearsal.mjs', generatedAt: new Date().toISOString(), ...fields });

// One installer, one frontend build, one version. Every check is a local read; `.exe` bytes are
// sniffed, never executed.
export function inspectArtifact({ root = ROOT, release } = {}) {
  const { checks, add } = catalog();
  const releaseDir = release || path.join(root, 'dist-release');
  const identity = {
    file: INSTALLER,
    path: rel(root, path.join(releaseDir, INSTALLER)),
    version: null,
    sha256: null,
    bytes: null,
    productName: null,
    identifier: null,
    mainBinaryName: null,
    frontendBuild: null
  };
  const finish = () =>
    report('clean-install-artifact-preflight', {
      root,
      verdict: verdictOf(checks),
      artifact: identity,
      checks,
      notProven: NOT_PROVEN,
      summary: summarise(checks)
    });

  const confPath = path.join(root, 'src-tauri/tauri.conf.json');
  const conf = readJson(confPath);
  if (conf.missing) {
    add('config.present', 'blocked', `${rel(root, confPath)} is missing: not an app checkout`);
    return finish();
  }
  if (conf.invalid) {
    add('config.present', 'fail', `${rel(root, confPath)} is not valid JSON: ${conf.invalid}`);
    return finish();
  }
  add('config.present', 'pass', rel(root, confPath));

  const config = conf.value || {};
  identity.version = typeof config.version === 'string' ? config.version : null;
  identity.productName = config.productName || null;
  identity.identifier = config.identifier || null;
  identity.mainBinaryName = config.mainBinaryName || null;
  if (identity.version && SEMVER.test(identity.version)) add('config.version', 'pass', identity.version);
  else add('config.version', 'fail', `version is ${JSON.stringify(config.version)}, not major.minor.patch`);

  const named = ['productName', 'identifier', 'mainBinaryName'].filter(key => typeof config[key] !== 'string' || !config[key].trim());
  if (named.length) add('config.identity', 'fail', `empty or missing ${named.join(', ')}`);
  else add('config.identity', 'pass', `${identity.productName} (${identity.identifier}) runs as ${identity.mainBinaryName}.exe`);

  const targets = Array.isArray(config.bundle?.targets) ? config.bundle.targets : [];
  if (config.bundle?.active === true && targets.includes('nsis')) add('config.bundle', 'pass', `bundle targets ${targets.join(', ')}`);
  else
    add(
      'config.bundle',
      'blocked',
      `no Windows NSIS bundle (active: ${JSON.stringify(config.bundle?.active)}, targets: ${JSON.stringify(targets)})`
    );

  // the version the binary, the installer and the updater feed all have to agree on
  const cargoPath = path.join(root, 'src-tauri/Cargo.toml');
  const lockPath = path.join(root, 'src-tauri/Cargo.lock');
  const cargo = /^version\s*=\s*"([^"]*)"/m.exec(readText(cargoPath) || '')?.[1] ?? null;
  const locked = /name\s*=\s*"empire-at-war-browser-edition"\s*\r?\nversion\s*=\s*"([^"]*)"/.exec(readText(lockPath) || '')?.[1] ?? null;
  if (cargo === identity.version && locked === identity.version)
    add('versions.match', 'pass', `${rel(root, cargoPath)} and ${rel(root, lockPath)} are ${identity.version}`);
  else
    add(
      'versions.match',
      'fail',
      `tauri.conf.json ${identity.version}, Cargo.toml ${cargo}, Cargo.lock ${locked}: run npm run app:bump, not a hand edit`
    );

  // the frontend the installer actually ships
  const build = readText(path.join(root, 'dist-app/js/build.js'));
  const deploy = readText(path.join(root, 'dist-app/js/deploy.js'));
  if (build === null || deploy === null)
    add('frontend.staged', 'blocked', 'no staged frontend: run node tools/build-app.mjs --stage before rehearsing');
  else {
    const stamp = /export const BUILD = '([^']*)';/.exec(build)?.[1] ?? null;
    identity.frontendBuild = stamp;
    if (stamp) add('frontend.staged', 'pass', `build ${stamp}`);
    else add('frontend.staged', 'fail', 'dist-app/js/build.js carries no BUILD stamp');
    if (stamp && stamp.endsWith('-dirty'))
      add('frontend.clean', 'fail', 'the staged frontend was built from a working tree with uncommitted public/ changes');
    else if (stamp) add('frontend.clean', 'pass', `public/ matched ${stamp} when staged`);

    const lobby = /export const LOBBY = '([^']*)';/.exec(deploy)?.[1] ?? null;
    if (!lobby) add('frontend.deploy', 'fail', 'dist-app/js/deploy.js carries no LOBBY');
    else if (/^https:\/\//.test(lobby) && !DEV_SUBSTITUTE.test(lobby)) add('frontend.deploy', 'pass', lobby);
    else add('frontend.deploy', 'fail', `the packaged frontend points at ${lobby}`);
  }

  const installerPath = path.join(releaseDir, INSTALLER);
  let bytes;
  try {
    const stat = fs.statSync(installerPath);
    if (!stat.isFile()) throw new Error('not a file');
    bytes = stat.size;
  } catch {
    add('installer.present', 'blocked', `${identity.path} is not built: the rehearsal has no artifact to run`);
    return finish();
  }
  identity.bytes = bytes;
  add('installer.present', 'pass', `${identity.path} (${bytes} bytes)`);

  if (bytes >= MIN_INSTALLER_BYTES) add('installer.size', 'pass', `${bytes} bytes`);
  else
    add('installer.size', 'fail', `${bytes} bytes is below the ${MIN_INSTALLER_BYTES}-byte floor for an installer carrying the frontend`);

  const head = fs.openSync(installerPath, 'r');
  let prefix;
  try {
    const buffer = Buffer.alloc(Math.min(bytes, NSIS_SCAN_BYTES));
    fs.readSync(head, buffer, 0, buffer.length, 0);
    prefix = buffer;
  } finally {
    fs.closeSync(head);
  }
  if (prefix.subarray(0, 2).toString('latin1') === 'MZ') add('installer.pe', 'pass', 'Windows PE stub (MZ)');
  else add('installer.pe', 'fail', 'no MZ header: this is not a Windows executable');
  if (prefix.includes(NSIS_MARKER)) add('installer.nsis', 'pass', `NSIS stub in the first ${NSIS_SCAN_BYTES} bytes`);
  else add('installer.nsis', 'fail', `no ${NSIS_MARKER} stub: the Windows bundle is not the NSIS installer`);

  identity.sha256 = hashFile(installerPath);
  add('installer.hash', 'pass', `sha256 ${identity.sha256}`);

  // the updater feed is a separate artifact: report it, never fetch it
  const feedPath = path.join(releaseDir, 'feed-windows.json');
  const feed = readJson(feedPath);
  if (feed.missing) add('feed.windows', 'not-run', `${rel(root, feedPath)} is not built here`);
  else if (feed.invalid) add('feed.windows', 'fail', `${rel(root, feedPath)} is not valid JSON: ${feed.invalid}`);
  else {
    const platform = feed.value?.platforms?.['windows-x86_64'];
    const url = typeof platform?.url === 'string' ? platform.url : '';
    const signature = typeof platform?.signature === 'string' ? platform.signature : '';
    if (feed.value?.version !== identity.version)
      add('feed.windows', 'fail', `feed version ${JSON.stringify(feed.value?.version)} is not ${identity.version}`);
    else if (!signature) add('feed.windows', 'fail', 'the Windows platform entry carries no updater signature');
    else if (!url.includes(`/v${identity.version}/`) || !url.endsWith(`/${INSTALLER}`))
      add('feed.windows', 'fail', `the updater downloads ${url || 'nothing'}, not ${INSTALLER} at v${identity.version}`);
    else add('feed.windows', 'pass', `v${identity.version} from ${new URL(url).host}`);
  }

  const latestPath = path.join(releaseDir, 'latest.json');
  const latest = readJson(latestPath);
  if (latest.missing) add('feed.latest', 'not-run', `${rel(root, latestPath)} is not built here`);
  else if (latest.invalid) add('feed.latest', 'fail', `${rel(root, latestPath)} is not valid JSON: ${latest.invalid}`);
  else if (latest.value?.version !== identity.version)
    add('feed.latest', 'fail', `latest.json is ${JSON.stringify(latest.value?.version)}, not ${identity.version}`);
  else if (!latest.value?.platforms?.['windows-x86_64']) add('feed.latest', 'fail', 'latest.json serves no windows-x86_64 platform');
  else add('feed.latest', 'pass', `latest.json serves ${Object.keys(latest.value.platforms).join(', ')}`);

  return finish();
}

// Judge the record, not the app. A pass needs a note and at least one evidence reference; a fail,
// a block or a skip needs a reason. Nothing here trusts a claim the record does not support.
export function judgeEvidence(record, { preflight } = {}) {
  const findings = [];
  const put = (id, status, detail) => findings.push({ id, status, detail });
  const artifact = { file: null, version: null, sha256: null, linked: false };

  if (!record || typeof record !== 'object') {
    put('record.kind', 'fail', 'the record is not a JSON object');
    return report('clean-install-rehearsal-evidence', {
      verdict: 'fail',
      artifact,
      environment: null,
      observations: [],
      checks: findings,
      notProven: NOT_PROVEN,
      summary: summarise(findings)
    });
  }

  if (record.kind === RECORD_KIND) put('record.kind', 'pass', RECORD_KIND);
  else put('record.kind', 'fail', `kind is ${JSON.stringify(record.kind)}, expected ${RECORD_KIND}`);

  const env = record.environment;
  if (!env || typeof env !== 'object') put('environment', 'fail', 'no environment: say how the target was isolated');
  else {
    if (env.isolated === true) put('environment.isolated', 'pass', 'the record states an isolated target');
    else put('environment.isolated', 'fail', 'the target was not isolated: a personal profile is not a rehearsal');
    const named = ['sandbox', 'windowsVersion', 'gameCopy'].filter(key => typeof env[key] !== 'string' || env[key].trim().length < 3);
    if (named.length) put('environment.details', 'fail', `no ${named.join(', ')}`);
    else put('environment.details', 'pass', `${env.sandbox}; ${env.windowsVersion}; game copy: ${env.gameCopy}`);
  }

  const art = record.artifact && typeof record.artifact === 'object' ? record.artifact : null;
  if (!art) put('artifact', 'fail', 'no artifact: the record does not say which installer ran');
  else {
    const file = typeof art.file === 'string' ? path.basename(art.file) : '';
    const sha = typeof art.sha256 === 'string' && SHA256.test(art.sha256) ? art.sha256.toLowerCase() : null;
    artifact.file = file || null;
    artifact.version = typeof art.version === 'string' && SEMVER.test(art.version) ? art.version : null;
    artifact.sha256 = sha;
    if (file.endsWith('.exe')) put('artifact.file', 'pass', file);
    else put('artifact.file', 'fail', `file is ${JSON.stringify(art.file)}, not a Windows installer`);
    if (artifact.sha256) put('artifact.sha256', 'pass', artifact.sha256);
    else put('artifact.sha256', 'fail', 'sha256 is not 64 hexadecimal characters');
    if (artifact.version) put('artifact.version', 'pass', artifact.version);
    else put('artifact.version', 'fail', `version is ${JSON.stringify(art.version)}, not major.minor.patch`);
  }

  if (preflight) {
    if (preflight.verdict !== 'pass') {
      put('artifact.preflight', 'blocked', `the preflight is ${JSON.stringify(preflight.verdict)}: nothing to tie the record to yet`);
    } else {
      const expected = preflight.artifact || {};
      const mismatched = [
        ['sha256', artifact.sha256, expected.sha256],
        ['version', artifact.version, expected.version],
        ['file', artifact.file, expected.file]
      ].filter(([, got, want]) => want && String(got).toLowerCase() !== String(want).toLowerCase());
      if (mismatched.length)
        put(
          'artifact.preflight',
          'fail',
          `the record is not the preflighted artifact: ${mismatched.map(([key, got, want]) => `${key} ${got} ≠ ${want}`).join(', ')}`
        );
      else {
        artifact.linked = true;
        put('artifact.preflight', 'pass', `matches the preflight (${expected.version}, ${expected.sha256})`);
      }
    }
  } else put('artifact.preflight', 'blocked', 'no preflight report was given: run the artifact command first');

  // every checklist step, in checklist order
  const seen = record.observations && typeof record.observations === 'object' ? record.observations : {};
  for (const step of OBSERVATIONS) {
    const entry = seen[step.id];
    if (!entry || typeof entry !== 'object') {
      put(step.id, 'missing', `${step.title}: no observation recorded`);
      continue;
    }
    const status = typeof entry.status === 'string' ? entry.status : '';
    const detail = [typeof entry.note === 'string' ? entry.note.trim() : '', typeof entry.reason === 'string' ? entry.reason.trim() : '']
      .filter(Boolean)
      .join(' — ');
    const evidence = Array.isArray(entry.evidence)
      ? entry.evidence.filter(e => typeof e === 'string' && e.trim() && !PLACEHOLDER_EVIDENCE.test(e.trim()))
      : [];
    if (status === 'pass') {
      if (detail.length < MIN_NOTE) put(step.id, 'fail', `${step.title}: a pass needs a note of what was seen`);
      else if (!evidence.length)
        put(step.id, 'fail', `${step.title}: a pass needs at least one evidence reference (screenshot, log line, hash)`);
      else if (step.packaged && DEV_SUBSTITUTE.test(`${detail} ${evidence.join(' ')}`))
        put(step.id, 'fail', `${step.title}: the evidence names the development server or a page, not the installed app`);
      else if (step.quotesVersion && artifact.version && !`${detail} ${evidence.join(' ')}`.includes(artifact.version))
        put(
          step.id,
          'fail',
          `${step.title}: quote the app's own version line (Desktop app <version> …) so the running app is the artifact`
        );
      else put(step.id, 'pass', `${detail} (${evidence.length} evidence)`);
    } else if (status === 'fail') {
      if (detail.length < MIN_NOTE) put(step.id, 'fail', `${step.title}: a failure needs a note of what went wrong`);
      else put(step.id, 'fail', `${step.title}: ${detail}`);
    } else if (status === 'blocked' || status === 'not-run') {
      const reason =
        (typeof entry.reason === 'string' ? entry.reason.trim() : '') || (typeof entry.note === 'string' ? entry.note.trim() : '');
      if (reason.length < MIN_REASON) put(step.id, status, `${step.title}: ${status} without a reason`);
      else put(step.id, status, `${step.title}: ${reason}`);
    } else put(step.id, 'fail', `${step.title}: status ${JSON.stringify(entry.status)} is not pass, fail, blocked or not-run`);
  }

  const known = new Set(OBSERVATIONS.map(step => step.id));
  for (const id of Object.keys(seen)) if (!known.has(id)) put(id, 'ignored', 'not part of the checklist; recorded, not counted');

  const verdict = verdictOf(findings, { coverage: true });
  return report('clean-install-rehearsal-evidence', {
    verdict,
    artifact,
    environment: env && typeof env === 'object' ? env : null,
    observations: OBSERVATIONS.map(step => {
      const finding = findings.find(f => f.id === step.id) || { status: 'missing', detail: 'no observation' };
      return { id: step.id, title: step.title, status: finding.status, detail: finding.detail };
    }),
    checks: findings,
    notProven: NOT_PROVEN,
    summary: summarise(findings)
  });
}

// A skeleton for the operator to fill in after the rehearsal, not a template of claims.
export function templateRecord() {
  const observations = {};
  for (const step of OBSERVATIONS) observations[step.id] = { status: 'not-run', note: '', evidence: [], reason: '' };
  return {
    kind: RECORD_KIND,
    environment: { isolated: true, sandbox: '', windowsVersion: '', gameCopy: '', notes: '' },
    artifact: { file: INSTALLER, version: '', sha256: '' },
    observations
  };
}

const usage = `usage:
  node tools/clean-install-rehearsal.mjs artifact [--root <checkout>] [--release <dir>] [--json <file>]
  node tools/clean-install-rehearsal.mjs evidence <record.json> [--artifact <preflight.json>] [--json <file>]
  node tools/clean-install-rehearsal.mjs template [--out <file>]

Read-only. The report goes to stdout as JSON; exit 0 pass, 1 fail, 2 blocked.`;

function main(argv) {
  const [command, ...rest] = argv;
  const flag = name => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : null;
  };
  const emit = (out, file) => {
    if (file) fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify(out, null, 2));
    if (out.verdict && out.verdict !== 'pass') console.error(`${out.kind}: ${out.verdict} (${out.summary})`);
    return out.verdict === 'fail' ? 1 : out.verdict === 'blocked' ? 2 : 0;
  };

  if (command === 'artifact') {
    const root = flag('--root') ? path.resolve(flag('--root')) : ROOT;
    return emit(inspectArtifact({ root, release: flag('--release') && path.resolve(flag('--release')) }), flag('--json'));
  }
  if (command === 'evidence') {
    const file = rest.find(arg => !arg.startsWith('--') && arg !== flag('--artifact') && arg !== flag('--json'));
    if (!file) {
      console.error(usage);
      return 2;
    }
    const record = readJson(path.resolve(file));
    if (record.missing || record.invalid) {
      console.error(`${file}: ${record.missing ? 'missing' : 'not valid JSON: ' + record.invalid}`);
      return 1;
    }
    const preflightFile = flag('--artifact');
    let preflight;
    if (preflightFile) {
      const read = readJson(path.resolve(preflightFile));
      if (read.missing || read.invalid) {
        console.error(`${preflightFile}: ${read.missing ? 'missing' : 'not valid JSON: ' + read.invalid}`);
        return 1;
      }
      preflight = read.value;
    }
    return emit(judgeEvidence(record.value, { preflight }), flag('--json'));
  }
  if (command === 'template') {
    const out = templateRecord();
    const file = flag('--out');
    if (file) fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify(out, null, 2));
    return 0;
  }
  console.error(usage);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
