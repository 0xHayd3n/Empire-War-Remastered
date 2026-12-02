// Focused executable checks for tools/brave-browser.cjs.
//
// Launches the real installed Brave stable build in headless mode with
// throwaway profiles, proves extensions are disabled and Brave (not Chromium or
// Chrome) is running, and proves each browser process shuts down on close.
//
//   node tools/test-brave-browser.cjs
//
// No project server, retail data, or personal Brave profile is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveBraveExecutable, launchBrave, launchBravePersistentContext } = require('./brave-browser.cjs');

const ENV_VAR = 'BRAVE_EXECUTABLE_PATH';
const throwaways = [];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function throwawayDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  throwaways.push(dir);
  return dir;
}

function cleanThrowaways() {
  for (const dir of throwaways) fs.rmSync(dir, { recursive: true, force: true });
  throwaways.length = 0;
}

function withBraveEnv(value, fn) {
  const previous = process.env[ENV_VAR];
  if (value === undefined) delete process.env[ENV_VAR];
  else process.env[ENV_VAR] = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env[ENV_VAR];
    else process.env[ENV_VAR] = previous;
  }
}

function assertThrowsMessage(fn, pattern, label) {
  assert.throws(
    fn,
    error => {
      assert.match(error.message, pattern, label);
      return true;
    },
    label
  );
}

async function assertRejectsMessage(promise, pattern, label) {
  await assert.rejects(
    promise,
    error => {
      assert.match(error.message, pattern, label);
      return true;
    },
    label
  );
}

async function browserPid(browser) {
  const session = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const browserProcess = processInfo.find(entry => entry.type === 'browser');
    assert.ok(browserProcess && browserProcess.id > 0, 'CDP reports the browser process id');
    return browserProcess.id;
  } finally {
    await session.detach().catch(() => {});
  }
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

async function assertExited(pid, label) {
  const deadline = Date.now() + 10000;
  while (isRunning(pid)) {
    if (Date.now() > deadline) assert.fail(`${label}: browser process ${pid} was still running 10s after close`);
    await sleep(100);
  }
}

async function versionInfo(page) {
  await page.goto('chrome://version');
  const text = await page.evaluate(() => document.body.innerText);
  const fields = new Map();
  for (const line of text.split(/\r?\n/)) {
    const tab = line.indexOf('\t');
    if (tab > 0) fields.set(line.slice(0, tab).trim(), line.slice(tab + 1).trim());
  }
  for (const field of ['Executable Path', 'Profile Path', 'Command Line']) {
    assert.ok(fields.get(field), `chrome://version exposed the ${field} field`);
  }
  return fields;
}

function userDataDirFrom(commandLine) {
  const match = commandLine.match(/--user-data-dir=(?:"([^"]+)"|(\S+))/);
  assert.ok(match, 'Command Line carries --user-data-dir');
  return path.resolve(match[1] || match[2]);
}

function assertTempProfile(profileDir, label) {
  const temp = path.resolve(os.tmpdir());
  assert.ok(
    profileDir.toLowerCase().startsWith(temp.toLowerCase() + path.sep),
    `${label}: profile ${profileDir} lives under the OS temp directory`
  );
  assert.doesNotMatch(profileDir, /BraveSoftware[\\/]Brave-Browser[\\/]User Data/i, `${label}: profile is not a personal Brave profile`);
}

function personalProfileProbe() {
  if (process.platform === 'win32') {
    if (!process.env.LOCALAPPDATA) return null;
    return path.join(process.env.LOCALAPPDATA, 'BraveSoftware', 'Brave-Browser', 'User Data');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'BraveSoftware', 'Brave-Browser');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'BraveSoftware', 'Brave-Browser');
}

async function main() {
  assert.deepEqual(
    Object.keys(require('./brave-browser.cjs')).sort(),
    ['launchBrave', 'launchBravePersistentContext', 'resolveBraveExecutable'],
    'launcher exports exactly the shared contract'
  );
  console.log('ok exports');

  const executable = resolveBraveExecutable();
  assert.ok(path.isAbsolute(executable), 'resolved executable is absolute');
  assert.ok(fs.statSync(executable).isFile(), 'resolved executable is a real file');
  assert.match(path.basename(executable).toLowerCase(), /^brave/, 'resolved executable is Brave');
  console.log(`ok resolveBraveExecutable -> ${executable}`);

  withBraveEnv(path.join(os.tmpdir(), 'eawr-no-such-brave.exe'), () =>
    assertThrowsMessage(
      () => resolveBraveExecutable(),
      /BRAVE_EXECUTABLE_PATH does not exist or is not a file/,
      'missing override is an actionable error'
    )
  );
  withBraveEnv(process.execPath, () =>
    assertThrowsMessage(
      () => resolveBraveExecutable(),
      /does not look like Brave Browser/,
      'a non-Brave override is rejected instead of falling back'
    )
  );
  withBraveEnv('brave.exe', () =>
    assertThrowsMessage(() => resolveBraveExecutable(), /must be an absolute path/, 'relative override is rejected')
  );
  withBraveEnv(`  "${executable}"  `, () => {
    assert.equal(resolveBraveExecutable(), executable, 'quoted absolute override resolves to the same Brave path');
  });
  console.log('ok executable resolution validation');

  await assertRejectsMessage(launchBrave({ channel: 'chrome' }), /does not accept channel/, 'channel is rejected');
  await assertRejectsMessage(
    launchBrave({ executablePath: executable }),
    /does not accept executablePath/,
    'executablePath override is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ args: ['--load-extension=C:/ext'] }),
    /cannot load or re-enable extensions/,
    'extension loading arg is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ args: ['--disable-extensions-except=C:/ext'] }),
    /cannot load or re-enable extensions/,
    'extension allow-list arg is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ args: ['--disable-extensions=false'] }),
    /cannot load or re-enable extensions/,
    're-enabling extensions is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ args: ['--user-data-dir=C:/profile'] }),
    /must not pass "--user-data-dir/,
    'explicit user-data-dir arg is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ ignoreDefaultArgs: ['--disable-extensions'] }),
    /cannot ignore "--disable-extensions"/,
    'ignoring the enforced extension switch is rejected'
  );
  await assertRejectsMessage(
    launchBrave({ ignoreDefaultArgs: true }),
    /cannot ignore all Playwright default arguments/,
    'ignoring all defaults is rejected'
  );
  console.log('ok launch option enforcement');

  let browser;
  try {
    browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'], viewport: { width: 800, height: 600 } });
    const pid = await browserPid(browser);
    const page = await browser.newPage();
    const fields = await versionInfo(page);
    const commandLine = fields.get('Command Line');
    assert.match(commandLine, /(?:^|\s)--disable-extensions(?:\s|$)/, 'ephemeral launch runs with --disable-extensions');
    assert.match(commandLine, /--enable-unsafe-swiftshader/, 'caller args are preserved');
    assert.equal(
      path.resolve(fields.get('Executable Path')).toLowerCase(),
      path.resolve(executable).toLowerCase(),
      'ephemeral launch runs the resolved Brave executable'
    );
    const profileDir = userDataDirFrom(commandLine);
    assertTempProfile(profileDir, 'ephemeral');
    const bravePage = await browser.newPage();
    assert.equal(await bravePage.evaluate(() => navigator.brave?.isBrave()), true, 'ephemeral page identifies as Brave');
    await browser.close();
    browser = null;
    await assertExited(pid, 'ephemeral');
    assert.equal(fs.existsSync(profileDir), false, 'ephemeral throwaway profile is removed after close');
    console.log('ok ephemeral Brave launch, extensions disabled, throwaway profile, process exit');
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  const profileDir = throwawayDir('eawr-brave-persistent-');
  let context;
  try {
    context = await launchBravePersistentContext(profileDir, { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
    const ownedBrowser = context.browser();
    assert.ok(ownedBrowser, 'persistent context exposes its browser');
    const pid = await browserPid(ownedBrowser);
    const page = context.pages()[0] || (await context.newPage());
    const fields = await versionInfo(page);
    const commandLine = fields.get('Command Line');
    assert.match(commandLine, /(?:^|\s)--disable-extensions(?:\s|$)/, 'persistent launch runs with --disable-extensions');
    assert.equal(
      userDataDirFrom(commandLine).toLowerCase(),
      profileDir.toLowerCase(),
      'persistent launch uses exactly the supplied throwaway directory'
    );
    const bravePage = await context.newPage();
    assert.equal(await bravePage.evaluate(() => navigator.brave?.isBrave()), true, 'persistent page identifies as Brave');
    await context.close();
    context = null;
    await assertExited(pid, 'persistent');
    console.log('ok persistent Brave launch, extensions disabled, supplied throwaway profile, process exit');
  } finally {
    if (context) await context.close().catch(() => {});
  }

  const personal = personalProfileProbe();
  if (personal) {
    await assertRejectsMessage(
      launchBravePersistentContext(personal),
      /refusing to use the personal Brave profile/,
      'personal Brave profile is refused'
    );
  }
  await assertRejectsMessage(
    launchBravePersistentContext('relative-profile'),
    /userDataDir must be an absolute path/,
    'relative persistent profile is rejected'
  );
  await assertRejectsMessage(launchBravePersistentContext(''), /needs an isolated userDataDir/, 'empty persistent profile is rejected');
  console.log('ok persistent profile guard');

  console.log('PASS child browser launches use installed Brave only, with extensions disabled and throwaway profiles');
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(cleanThrowaways);
