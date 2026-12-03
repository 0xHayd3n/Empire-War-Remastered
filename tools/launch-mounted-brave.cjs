// Use the shared project launcher when present. On Nightly revisions without it,
// use the agent's extension-free launcher (or an explicit compatible launcher).
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');

exports.launchBrave = options => {
  const project = join(__dirname, 'brave-browser.cjs');
  const launcher = process.env.EWR_BRAVE_LAUNCHER
    ? resolve(process.env.EWR_BRAVE_LAUNCHER)
    : existsSync(project)
      ? project
      : join(homedir(), '.pi', 'agent', 'skills', 'agent-browsers', 'browser.cjs');
  if (!existsSync(launcher)) throw Error('Set EWR_BRAVE_LAUNCHER to an extension-free Brave launcher exporting launchBrave.');
  return require(launcher).launchBrave(options);
};
