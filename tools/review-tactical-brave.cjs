const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { useCheckout } = require('./use-checkout-universal.cjs');

exports.launchBrave = options => {
  const shared = join(__dirname, 'brave-browser.cjs');
  const launcher = process.env.EWR_BRAVE_LAUNCHER
    ? resolve(process.env.EWR_BRAVE_LAUNCHER)
    : existsSync(shared)
      ? shared
      : join(homedir(), '.pi', 'agent', 'skills', 'agent-browsers', 'browser.cjs');
  return require(launcher).launchBrave(options);
};

exports.useReviewCheckout = async page => {
  await useCheckout(page, { fiber: true });
  if (!process.argv.includes('--baseline')) return;
  for (const name of ['landgame', 'landhud', 'ui']) {
    const pathname = `/js/game/${name}.js`;
    const body = execFileSync('git', ['show', `479ed2ee69d1cf9fb8b061084f87aaf135cc3f86:public${pathname}`], {
      cwd: resolve(__dirname, '..'),
      encoding: 'utf8'
    });
    await page.route(
      url => url.hostname === '127.0.0.1' && url.pathname === pathname,
      route => route.fulfill({ contentType: 'application/javascript', body })
    );
  }
};
