// Extension-free Brave for a review check. The launcher lives in the agent browser
// skill, so resolve it from an override or the agent home instead of a machine path.
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
module.exports = function launchBrave() {
  const candidates = [process.env.AGENT_BROWSERS_SKILL, join(homedir(), '.pi', 'agent', 'skills', 'agent-browsers', 'browser.cjs')];
  const file = candidates.find(p => p && existsSync(p));
  if (!file) throw Error('No agent browser skill launcher found; set AGENT_BROWSERS_SKILL to its browser.cjs.');
  return require(file).launchBrave();
};
