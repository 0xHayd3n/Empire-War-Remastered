// Substitute one coherent checkout client, leaving the mounted game metadata and assets intact.
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
exports.useCheckout = (page, { fiber = false } = {}) =>
  page.route(
    url =>
      url.hostname === '127.0.0.1' &&
      (/^\/js\/[\w./-]+\.js$/.test(url.pathname) || url.pathname === '/play.html' || /^\/[\w-]+\.css$/.test(url.pathname) ||
        fiber && (/^\/vendor\/fiber\/(?:tables\/|chunks\/)?[\w.-]+\.(?:js|bin)$/.test(url.pathname) ||
          ['/universalhost.js','/campaign-save-host.js','/socialidentity.js'].includes(url.pathname))),
    async route => {
      const { pathname } = new URL(route.request().url());
      const shellScript = ['/universalhost.js','/campaign-save-host.js','/socialidentity.js'].includes(pathname);
      const path = join(__dirname, '..', 'public', shellScript ? `/js${pathname}` : pathname);
      if (!existsSync(path)) return route.continue();
      if (pathname === '/play.html') {
        const response = await route.fetch();
        const glue = (await response.text()).match(/<meta name="swr-universal(?:-playset)?"[\s\S]*?(?=<\/head>)/)?.[0];
        assert(glue, 'Expected mounted play metadata');
        return route.fulfill({ response, body: readFileSync(path, 'utf8').replace('</head>', `${glue}</head>`) });
      }
      return route.fulfill({
        path,
        headers: {
          'cross-origin-opener-policy': 'same-origin',
          'cross-origin-embedder-policy': 'require-corp',
          'cross-origin-resource-policy': 'same-origin'
        }
      });
    }
  );
