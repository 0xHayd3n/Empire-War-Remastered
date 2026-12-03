// Shared project browser launcher.
//
// Every project browser run (tests, checks, benches, captures) must use the
// installed Brave stable build, not the bundled Playwright Chromium and not
// Google Chrome. Extensions are always disabled, and persistent launches may
// only use throwaway user data directories.
//
// Exports:
//   resolveBraveExecutable()                  sync absolute Brave path (low-level CDP consumers)
//   launchBrave(options?)                     chromium.launch() bound to Brave
//   launchBravePersistentContext(dir, opts?)  chromium.launchPersistentContext() bound to Brave
//
// Use BRAVE_EXECUTABLE_PATH only for nonstandard installs. There is no
// Chromium/Chrome fallback.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ENV_VAR = 'BRAVE_EXECUTABLE_PATH';
const EXTENSION_LOAD_FLAG = /^--(?:load-extension|disable-extensions-except)(?:=|$)/;
const EXTENSION_OFF_FLAG = /^--disable-extensions=(?:false|0)$/i;
const USER_DATA_FLAG = /^--(?:user-data-dir|profile-directory)(?:=|$)/;

function isFile(candidate) {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function isAbsoluteFile(candidate) {
  return path.isAbsolute(candidate) && isFile(candidate);
}

function braveCandidates() {
  const candidates = [];
  if (process.platform === 'win32') {
    for (const root of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.ProgramW6432, process.env.LOCALAPPDATA]) {
      if (root) candidates.push(path.join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Brave Browser.app/Contents/MacOS/Brave Browser');
    candidates.push(path.join(os.homedir(), 'Applications', 'Brave Browser.app', 'Contents', 'MacOS', 'Brave Browser'));
  } else {
    candidates.push(
      '/usr/bin/brave-browser',
      '/usr/bin/brave',
      '/opt/brave.com/brave/brave',
      '/snap/bin/brave',
      '/var/lib/flatpak/exports/bin/com.brave.Browser'
    );
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (!dir) continue;
      for (const name of ['brave-browser', 'brave', 'brave-browser-stable']) candidates.push(path.join(dir, name));
    }
  }
  return [...new Set(candidates.map(candidate => path.resolve(candidate)))];
}

function assertLooksLikeBrave(executable) {
  const base = path.basename(executable).toLowerCase();
  const looksBrave = /^brave(?:-browser)?(?:\.exe)?$/.test(base) || /bravesoftware|brave[- ]browser/i.test(executable);
  if (!looksBrave) {
    throw new Error(
      `brave-browser: ${ENV_VAR} points at "${executable}", which does not look like Brave Browser. ` +
        'Point it at brave.exe on Windows, "Brave Browser" on macOS, or brave-browser on Linux. ' +
        'This launcher never falls back to Chromium or Chrome.'
    );
  }
}

function assertExecutable(executable) {
  assertLooksLikeBrave(executable);
  if (process.platform !== 'win32') {
    try {
      fs.accessSync(executable, fs.constants.X_OK);
    } catch {
      throw new Error(`brave-browser: Brave exists at "${executable}" but is not executable. Fix its permissions or set ${ENV_VAR}.`);
    }
  }
}

function resolveBraveExecutable() {
  const configured = (process.env[ENV_VAR] || '')
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .trim();
  if (configured) {
    if (!path.isAbsolute(configured)) {
      throw new Error(`brave-browser: ${ENV_VAR} must be an absolute path to the Brave binary, but got "${configured}".`);
    }
    const executable = path.resolve(configured);
    if (!isFile(executable)) {
      throw new Error(
        `brave-browser: ${ENV_VAR} does not exist or is not a file: "${executable}". ` +
          'Install Brave from https://brave.com/download/ or correct the environment variable.'
      );
    }
    assertExecutable(executable);
    return executable;
  }

  const candidates = braveCandidates();
  const found = candidates.find(isAbsoluteFile);
  if (!found) {
    throw new Error(
      'brave-browser: Brave Browser was not found. Install Brave from https://brave.com/download/ ' +
        `or set ${ENV_VAR} to the absolute path of the Brave binary. This launcher never falls back to Chromium or Chrome.\n` +
        `Searched:\n${candidates.map(candidate => `  - ${candidate}`).join('\n')}`
    );
  }
  assertExecutable(found);
  return found;
}

function personalProfileRoots() {
  const roots = [];
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'BraveSoftware', 'Brave-Browser'));
    if (process.env.APPDATA) roots.push(path.join(process.env.APPDATA, 'BraveSoftware', 'Brave-Browser'));
  } else if (process.platform === 'darwin') {
    roots.push(path.join(os.homedir(), 'Library', 'Application Support', 'BraveSoftware', 'Brave-Browser'));
  } else {
    roots.push(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'BraveSoftware', 'Brave-Browser'));
    roots.push(path.join(os.homedir(), '.config', 'BraveSoftware', 'Brave-Browser'));
    roots.push(path.join(os.homedir(), '.var', 'app', 'com.brave.Browser', 'config', 'BraveSoftware', 'Brave-Browser'));
  }
  return roots.map(root => path.resolve(root));
}

function isSameOrInside(root, target) {
  const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';
  const normalizedRoot = caseInsensitive ? root.toLowerCase() : root;
  const normalizedTarget = caseInsensitive ? target.toLowerCase() : target;
  const relative = path.relative(normalizedRoot, normalizedTarget);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function assertDisposableProfile(userDataDir) {
  if (typeof userDataDir !== 'string' || !userDataDir.trim()) {
    throw new Error(
      'brave-browser: launchBravePersistentContext needs an isolated userDataDir as its first argument, ' +
        "for example fs.mkdtempSync(path.join(os.tmpdir(), 'eawr-brave-'))."
    );
  }
  const profileDir = path.resolve(userDataDir.trim());
  if (!path.isAbsolute(userDataDir.trim())) {
    throw new Error(`brave-browser: launchBravePersistentContext userDataDir must be an absolute path, but got "${userDataDir}".`);
  }
  for (const root of personalProfileRoots()) {
    if (isSameOrInside(root, profileDir)) {
      throw new Error(
        `brave-browser: refusing to use the personal Brave profile at "${profileDir}". ` +
          'launchBravePersistentContext only accepts an isolated throwaway directory, ' +
          "for example fs.mkdtempSync(path.join(os.tmpdir(), 'eawr-brave-'))."
      );
    }
  }
  return profileDir;
}

function checkedOptions(options, caller) {
  if (options === undefined || options === null) options = {};
  if (typeof options !== 'object' || Array.isArray(options)) {
    throw new Error(`brave-browser: ${caller} options must be an object.`);
  }
  const copy = { ...options };

  if (copy.channel !== undefined && copy.channel !== null) {
    throw new Error(
      `brave-browser: ${caller} does not accept channel "${copy.channel}". ` +
        `Every project launch uses installed Brave (use ${ENV_VAR} only for a nonstandard install).`
    );
  }
  if (copy.executablePath !== undefined && copy.executablePath !== null) {
    throw new Error(
      `brave-browser: ${caller} does not accept executablePath. ` +
        `Every project launch uses installed Brave (use ${ENV_VAR} only for a nonstandard install).`
    );
  }
  if (copy.ignoreDefaultArgs === true || copy.ignoreAllDefaultArgs === true) {
    throw new Error(
      `brave-browser: ${caller} cannot ignore all Playwright default arguments; ` +
        'it must keep the automation defaults and the enforced extension disable.'
    );
  }

  const ignoreDefaultArgs = copy.ignoreDefaultArgs;
  if (ignoreDefaultArgs !== undefined && ignoreDefaultArgs !== null) {
    if (!Array.isArray(ignoreDefaultArgs)) {
      throw new Error(`brave-browser: ${caller} ignoreDefaultArgs must be an array of argument strings.`);
    }
    for (const flag of ignoreDefaultArgs) {
      if (typeof flag !== 'string') throw new Error(`brave-browser: ${caller} ignoreDefaultArgs must only contain strings.`);
      if (flag === '--disable-extensions' || EXTENSION_LOAD_FLAG.test(flag) || EXTENSION_OFF_FLAG.test(flag)) {
        throw new Error(
          `brave-browser: ${caller} cannot ignore "${flag}"; the launcher always enforces --disable-extensions. ` +
            'Remove the extension flag from ignoreDefaultArgs.'
        );
      }
      if (USER_DATA_FLAG.test(flag)) {
        throw new Error(
          `brave-browser: ${caller} cannot ignore "${flag}". ` +
            (caller === 'launchBravePersistentContext'
              ? 'Pass the isolated profile directory as the first argument instead.'
              : 'Playwright manages a throwaway profile for every launch.')
        );
      }
    }
  }

  const args = copy.args === undefined || copy.args === null ? [] : copy.args;
  if (!Array.isArray(args)) throw new Error(`brave-browser: ${caller} args must be an array of strings.`);
  for (const arg of args) {
    if (typeof arg !== 'string') throw new Error(`brave-browser: ${caller} args must only contain strings.`);
    if (EXTENSION_LOAD_FLAG.test(arg) || EXTENSION_OFF_FLAG.test(arg)) {
      throw new Error(
        `brave-browser: ${caller} cannot load or re-enable extensions ("${arg}"). ` +
          'Project launches always run with --disable-extensions.'
      );
    }
    if (USER_DATA_FLAG.test(arg)) {
      throw new Error(
        `brave-browser: ${caller} must not pass "${arg}" through args. ` +
          (caller === 'launchBravePersistentContext'
            ? 'Pass the isolated profile directory as the first argument instead.'
            : 'Playwright manages a throwaway profile for every launch.')
      );
    }
  }

  // Append last so the enforced switches win over caller defaults and cannot
  // be re-enabled by an earlier --disable-extensions=false.
  copy.args = [...args, '--disable-extensions'];
  return copy;
}

function loadChromium() {
  try {
    return require('playwright-core').chromium;
  } catch (error) {
    throw new Error('brave-browser: playwright-core is not available. Run "npm install" in the project checkout. ' + error.message);
  }
}

async function launchBrave(options) {
  const launchOptions = checkedOptions(options, 'launchBrave');
  launchOptions.executablePath = resolveBraveExecutable();
  return loadChromium().launch(launchOptions);
}

async function launchBravePersistentContext(userDataDir, options) {
  const profileDir = assertDisposableProfile(userDataDir);
  const launchOptions = checkedOptions(options, 'launchBravePersistentContext');
  launchOptions.executablePath = resolveBraveExecutable();
  return loadChromium().launchPersistentContext(profileDir, launchOptions);
}

module.exports = { resolveBraveExecutable, launchBrave, launchBravePersistentContext };
