import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGame } from './tools/megfs.mjs';
import { mountedMapHeaders } from './tools/mounted-map-headers.mjs';
import { mountedGalacticSources } from './tools/mounted-galactic-sources.mjs';
import { surfaceStillStore } from './tools/surface-still-store.mjs';
import { companionFile, openCompanion } from './tools/roster-companion.mjs';
import { mediaFile } from './tools/workshop-media.mjs';
import { NativeFonts } from './tools/native-fonts.mjs';
import { commandLandArt } from './tools/command-land-art.mjs';
import { dossierPhotos } from './tools/planet-dossier-photos.mjs';
import { artRoot, campaignOrbit, photoStore, stackKey } from './tools/workshop-battle-art.mjs';
import zlib from 'node:zlib';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const portArg = process.argv.indexOf('--port');
const workshopMode = process.argv.includes('--workshop');
const PORT = Number((portArg > 0 && process.argv[portArg + 1]) || process.env.PORT || (workshopMode ? 8478 : 8377));
const STATIC = !!process.env.SWR_STATIC || process.argv.includes('--static');
if (STATIC && workshopMode) throw new Error('Workshop launch needs a local game, not --static.');
const universalMode = process.argv.includes('--universal');
if (universalMode && (STATIC || workshopMode || process.argv.includes('--mod') || process.env.SWR_MOD)) throw new Error('Universal profiles cannot be combined with static, Workshop or extra mod layers.');
const assetCache = workshopMode || universalMode ? 'no-store' : 'max-age=86400';
const built = process.argv.includes('--built');
const PUBLIC = path.join(HERE, built ? 'dist' : 'public');
if (built && !fs.existsSync(path.join(PUBLIC, 'build.json'))) throw Error('Run npm run build:prod before launching with --built.');
let playlistRevision; // Lazy, shared by immutable mounts for this server run.
const defaultMods = process.argv
  .flatMap((a, i) => (a === '--mod' && process.argv[i + 1] ? [process.argv[i + 1]] : []))
  .concat((process.env.SWR_MOD || '').split(';').filter(Boolean));

function readModInfo(root) {
  try {
    const file = fs.readdirSync(root).find(name => name.toLowerCase() === 'modinfo.json');
    return file ? JSON.parse(fs.readFileSync(path.join(root, file), 'utf8').replace(/^﻿/, '')) : null;
  } catch {
    return null;
  }
}

function mountedMod(root) {
  const folder = path.basename(path.resolve(root));
  const info = readModInfo(root);
  return {
    name: info?.name || info?.steamdata?.title || folder,
    folder,
    workshop: /^\d+$/.test(folder) ? folder : undefined,
    version: info?.version ? String(info.version) : undefined
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.xml': 'text/xml; charset=windows-1252',
  '.txt': 'text/plain; charset=windows-1252',
  '.lua': 'text/plain; charset=windows-1252',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.gz': 'application/gzip',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.webmanifest': 'application/manifest+json'
};
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(:\d+)?$/i;
const mime = p => MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...extra });
  res.end(body);
}

function serveStatic(req, res, rel) {
  const file = path.normalize(path.join(PUBLIC, rel));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'not found: ' + rel);
    res.writeHead(200, {
      'Content-Type': mime(file),
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      ...(/\.html$/i.test(file) ? { 'Document-Policy': 'js-profiling' } : {}),
      ...(/consolelog\.js$/i.test(file) ? { SourceMap: 'consolelog.js.map' } : {})
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

export async function startGame(GAME, MODS, session = {}) {
  const t0 = performance.now();
  const game = !STATIC && fs.existsSync(GAME) ? openGame(GAME, MODS, { packedLayer: session.pack?.entries }) : null;
  const indexMs = Math.round(performance.now() - t0);
  if (game) console.log(`Indexed ${game.index.size} game files in ${indexMs} ms`);
  else console.log('No game install mounted: serving static files only');
  const photos = game && workshopMode && artRoot() && fs.existsSync(artRoot()) ? photoStore(artRoot(), stackKey(game, MODS), game) : null;
  let archivedPlanets; // Lazily read the current Universal profile's optional collector catalog.
  const games = { foc: game && { game, fonts: new NativeFonts(game) }, eaw: null, baseFoc: null, baseEaw: null };
  // Pre-captured roster stills: read-only, private to this machine, and scoped to
  // this mount's own profile and revision so a switched or rebuilt profile can
  // never paint a tile with another profile's art.
  const stills = surfaceStillStore(),
    stillMount = () => ({ profile: String(session.profileId || 'local'), revision: String(session.pack?.revision || 'stock') });
  const addonFile = session.profileId && companionFile(stillMount(), session.portraitHome);
  let addon, addonStamp;
  function portraitAddon(refresh) {
    if (addonFile && (refresh || addonStamp === undefined)) {
      const stat = fs.statSync(addonFile, {throwIfNoEntry:false}), stamp = stat ? stat.size+':'+stat.mtimeMs : '';
      if (stamp !== addonStamp) { addon = stamp ? openCompanion(addonFile,stillMount()) : null; addonStamp=stamp; }
    }
    return addon;
  }

// ?base: the install's own file, without the mounted mods (to tell a mod's changed file from a copy of the original)
function baseGameFor(url) {
  const eaw = url.searchParams.get('game') === 'eaw',
    slot = eaw ? 'baseEaw' : 'baseFoc';
  if (!games[slot]) {
    const g = openGame(GAME, [], eaw ? { expansion: false } : undefined);
    games[slot] = { game: g, fonts: null };
  }
  return games[slot];
}
function gameFor(url) {
  if (game && (MODS.length || session.pack) && url.searchParams.has('base')) return baseGameFor(url);
  if (!game || url.searchParams.get('game') !== 'eaw') return games.foc;
  if (!games.eaw) {
    const g = openGame(GAME, MODS, { expansion: false, packedLayer: session.pack?.entries });
    games.eaw = { game: g, fonts: new NativeFonts(g) };
    console.log(`indexed ${g.index.size} files of the original game`);
  }
  return games.eaw;
}
const handle = async (req, res) => {
    // only answer pages on this machine: a site that rebinds its name to 127.0.0.1 can't read the game files or tie up the server
    if (!LOCAL_HOST.test(req.headers.host || '')) return send(res, 403, 'forbidden host');
    if (!STATIC) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    }
    const url = new URL(req.url, 'http://x');
    if (url.searchParams.has('jsprofile')) res.setHeader('Document-Policy', 'js-profiling');
    let p;
    try {
      p = decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, 'bad path');
    }
    // a NUL byte makes fs throw synchronously, which would take the whole server down
    if (p.includes('\0')) return send(res, 400, 'bad path');

    if (session.library && (p === '/' || p === '/index.html')) {
      res.writeHead(302, { Location: '/play.html', 'Cache-Control': 'no-store' }); return res.end();
    }
    if (session.workshop && p.startsWith('/api/title-workshop/')) {
      const host = `127.0.0.1:${session.port}`, origin = `http://${host}`;
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') return send(res,403,'Use the local game window.');
      res.setHeader('Cache-Control','no-store');
      try {
        if (req.method === 'GET' && p === '/api/title-workshop/catalog') return send(res,200,JSON.stringify(session.workshop.catalog()),MIME['.json']);
        const status = /^\/api\/title-workshop\/status\/([1-9]\d{0,19})$/.exec(p);
        if (req.method === 'GET' && status) return send(res,200,JSON.stringify(session.workshop.status(status[1])),MIME['.json']);
        const pic = /^\/api\/title-workshop\/picture\/(\d+)$/.exec(p);
        if (req.method === 'GET' && pic) {
          const file = session.workshop.picture(pic[1]);
          if (!file) return send(res,404,'Preview unavailable.');
          return send(res,200,await fs.promises.readFile(file.file),({'.ico':'image/x-icon','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'})[path.extname(file.file).toLowerCase()] || 'application/octet-stream',{'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=300'});
        }
        if (req.method !== 'POST' || req.headers.origin !== origin) return send(res,403,'Use the Workshop tab.');
        if (p === '/api/title-workshop/titles') return send(res,200,JSON.stringify(await session.workshop.titles()),MIME['.json']);
        if (p === '/api/title-workshop/refresh') return send(res,200,JSON.stringify(session.workshop.catalog(true)),MIME['.json']);
        if (p === '/api/title-workshop/safe-start') return send(res, 200, JSON.stringify({ url: await session.workshop.safeStart() }), MIME['.json']);
        if (['prepare','recover','conflicts','lockfile','diagnostics'].some(v => p === '/api/title-workshop/' + v)) {
          const recovery = p.endsWith('/recover');
          let size=0; const bytes=[];
          for await (const b of req) { if ((size+=b.length)>(recovery ? 8192 : 2048)) return send(res,413,'Playset too large.'); bytes.push(b); }
          const manifest=JSON.parse(Buffer.concat(bytes).toString());
          if (p.endsWith('/conflicts')) return send(res,200,JSON.stringify(session.workshop.conflicts(manifest.ids)),MIME['.json']);
          if (p.endsWith('/diagnostics')) return send(res,200,JSON.stringify(session.workshop.diagnostics(manifest.ids)),MIME['.json']);
          if (p.endsWith('/lockfile')) return send(res,200,JSON.stringify(await session.workshop.lockfile(manifest.ids)),MIME['.json']);
          const url=await (recovery ? session.workshop.recover(manifest) : session.workshop.prepare(manifest.ids));
          return send(res,200,JSON.stringify({url}),MIME['.json']);
        }
      } catch(e) { return send(res,409,e.code ? 'Playset or preview unavailable. Check the local server and try again.' : e.message); }
      return send(res,404,'Unknown Workshop operation.');
    }
    if (session.eras && p === '/api/universal/eras') return send(res, 200, JSON.stringify(session.eras()), MIME['.json'], { 'Cache-Control':'no-store' });
    if (session.atlas && p.startsWith('/api/universal/portraits/')) {
      const id = /^\/api\/universal\/portraits\/([a-f0-9]{64})\.png$/.exec(p)?.[1];
      try { const bytes = req.method === 'GET' && id && session.atlas.portrait(id);
        return bytes ? send(res, 200, bytes, 'image/png', {'Cache-Control':'private, max-age=31536000, immutable'}) : send(res,404,'Unknown preview sheet.');
      } catch { return send(res,404,'Preview sheet unavailable.'); }
    }
    if(session.atlas && p.startsWith('/api/universal/emblems/')) {
      const key=/^\/api\/universal\/emblems\/((?:reference|stock|\d+)\/[a-f0-9]{64})\.svg$/.exec(p)?.[1];
      const bytes=req.method==='GET' && key && session.atlas.emblem(key);
      return bytes?send(res,200,bytes,'image/svg+xml',{'Content-Encoding':'gzip','Cache-Control':'private, max-age=31536000, immutable','Content-Security-Policy':"default-src 'none'; sandbox"}):send(res,404,'Unknown emblem.');
    }
    if (session.atlas && p.startsWith('/api/universal/art/')) {
      const match = /^\/api\/universal\/art\/(stock|\d+)\/(stock|[a-f0-9]{64})\/asset\/(.+)$/i.exec(p);
      if (req.method!=='GET'||!match) return send(res,404,'Unknown preview asset.');
      try { const bytes=session.atlas.picture(match[1],match[2],match[3]);return send(res,bytes?200:204,bytes||'', 'application/octet-stream',{'Cache-Control':'no-store'}); }
      catch {return send(res,409,'Preview art unavailable.');}
    }
    if (session.atlas && p.startsWith('/api/universal/atlas')) {
      const hdr = { 'Cache-Control': 'no-store' };
      try {
        if (p === '/api/universal/atlas/planet-models' && req.method === 'GET') {
          const { atlas, globes } = await session.atlas.get(url.searchParams.get('language') || 0);
          const current = atlas.profiles.find(row => row.id === session.profileId && row.revision === (session.pack?.revision || 'stock'));
          const bytes = zlib.gzipSync(JSON.stringify(current ? globes[current.id] : {}));
          return send(res, 200, bytes, MIME['.json'], { ...hdr, 'Content-Encoding': 'gzip' });
        }
        if (p === '/api/universal/atlas/roster' && req.method === 'GET') {
          const q=url.searchParams, kit=await session.atlas.roster(q.get('profile'),q.get('revision'),q.get('faction'),q.get('domain'),q.get('language')||0);
          return kit ? send(res,200,zlib.gzipSync(JSON.stringify(kit)),MIME['.json'],{...hdr,'Content-Encoding':'gzip'}) : send(res,404,'Roster unavailable.');
        }
        if (p === '/api/universal/atlas/operations' && req.method === 'GET') {
          const {bytes}=await session.atlas.operations(url.searchParams.get('language') || 0);
          return send(res,200,bytes,MIME['.json'],{...hdr,'Content-Encoding':'gzip'});
        }
        if (p === '/api/universal/atlas' && req.method === 'GET') {
          const { bytes } = await session.atlas.get(url.searchParams.get('language') || 0);
          return send(res, 200, bytes, MIME['.json'], { ...hdr, 'Content-Encoding': 'gzip' });
        }
        if (req.method !== 'POST' || req.headers.origin !== `http://127.0.0.1:${session.port}`) return send(res, 403, 'Use the game window.');
        const parts = [];
        let size = 0;
        for await (const b of req) {
          if ((size += b.length) > 4096) return send(res, 413, 'Selection too large.');
          parts.push(b);
        }
        const q = JSON.parse(Buffer.concat(parts).toString());
        if (p === '/api/universal/atlas/start') return send(res, 200, JSON.stringify(await session.atlas.issue(q)), MIME['.json'], hdr);
        if (p === '/api/universal/atlas/consume') {
          const setup = session.atlas.take(session.profileId, session.pack?.revision || 'stock', q.ticket);
          return send(res, 200, JSON.stringify(setup), MIME['.json'], hdr);
        }
        return send(res, 404, 'Unknown catalog request.');
      } catch (e) {
        return send(res, 409, e.message, 'text/plain', hdr);
      }
    }
    if (p.startsWith('/api/universal/stills/')) {
      // Pre-captured roster stills, read-only. The index is small and may gain
      // entries while the game runs, so it is never cached; each PNG is content
      // addressed and immutable, so a reload, a second tab or another client on
      // this machine reads it without any GPU work.
      const match = /^\/api\/universal\/stills\/([0-9a-f]{16})\/(index\.json|[0-9a-f]{16}\.[0-9a-f]{8}\.png)$/.exec(p);
      if (req.method !== 'GET' || !match) return send(res, 404, 'Unknown still.');
      const [, hash, name] = match, pack = portraitAddon(name === 'index.json'), own = stills.owns(hash, stillMount());
      if (name === 'index.json') {
        // A scope this mount does not own answers with an empty library, so the
        // page bakes locally instead of waiting for art it will never be given.
        const packed = pack?.index(hash), loose = own && stills.index(hash);
        const body = packed && loose ? {...packed,entries:{...loose.entries,...packed.entries}} : packed || loose || { v: 1, entries: {} };
        return send(res, 200, zlib.gzipSync(JSON.stringify(body)), MIME['.json'], {
          'Cache-Control': 'no-store',
          'Content-Encoding': 'gzip'
        });
      }
      const packed = pack?.still(hash,name), bytes = packed || (own && stills.still(hash, name));
      return bytes
        ? send(res, 200, bytes, 'image/png', { 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Roster-Source': packed ? 'companion' : 'capture-cache' })
        : send(res, 404, 'Unknown still.');
    }
    if (session.cleanStock && p === '/play.html') {
      const html = fs.readFileSync(path.join(PUBLIC, 'play.html'), 'utf8').replace('</head>', '<meta name="swr-clean-stock" content="1"></head>');
      return send(res, 200, html, MIME['.html'], { 'Cache-Control': 'no-store', 'Document-Policy': 'js-profiling' });
    }
    if (session.universalPlayset && p === '/play.html') {
      // A loose ordered playset is launched from Universal but has its own UI and origin.
      const html = fs.readFileSync(path.join(PUBLIC, 'play.html'), 'utf8')
        .replace('</head>', '<meta name="swr-universal-playset" content="1"></head>');
      return send(res, 200, html, MIME['.html'], { 'Cache-Control': 'no-store', 'Document-Policy': 'js-profiling' });
    }
    if (session.library && p === '/campaign-saves.html') {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Content-Security-Policy', `frame-ancestors ${session.library}`);
      return send(res, 200, `<!doctype html><meta charset="utf-8"><meta name="swr-universal" content="${session.library}"><meta name="save-profile" content="${session.profileId}"><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.js","three/addons/":"./vendor/three/examples/jsm/"}}</script><script type="module" src="./js/game/campaign-save-reader.js"></script>`, MIME['.html'], { 'Cache-Control': 'no-store' });
    }
    if (session.library && p === '/play.html') {
      // A frame navigation on loopback is cross-origin. Only this document is embeddable, by the trusted ancestors below; assets stay same-origin.
      res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
      res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${session.library}`);
      const html = fs.readFileSync(path.join(PUBLIC, 'play.html'), 'utf8')
        .replace('</head>', `<meta name="swr-universal" content="${session.library}"><meta name="swr-mounted-index" content="1"><meta name="swr-still-library" content="1"><meta name="swr-still-scope" content="${session.profileId || 'local'}:${session.pack?.revision || 'stock'}"><script defer src="js/universallaunch.js"></script><link rel="stylesheet" href="universal-modes.css">${session.pack ? `<meta name="swr-pack-revision" content="${session.pack.mounted.workshop}:${session.pack.revision}">` : ''}</head>`);
      return send(res, 200, html, MIME['.html'], { 'Cache-Control':'no-store', 'Document-Policy':'js-profiling' });
    }
    if (req.method === 'GET' && p.startsWith('/api/title-art/')) {
      const key = /^\/api\/title-art\/(rendezvous|solo-command|fleet-command|conquest|resume|story|skirmish|instant|tutorial|archive|internet|lan|network)\.jpg$/.exec(p)?.[1];
      const root = process.env.SWR_TITLE_ART || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'EaWBrowserWorkshop', 'title-art'));
      const file = game && root && key && mediaFile(root, key + '.jpg', 1024 * 1024);
      const bytes = file && await fs.promises.readFile(file.file).catch(() => null);
      return send(res, bytes ? 200 : 204, bytes || '', 'image/jpeg', { 'Cache-Control': 'private, max-age=300' });
    }
    if (game && req.method === 'GET' && p === '/api/title-orbit.jpg') {
      const bytes = await campaignOrbit();
      return send(res, bytes ? 200 : 204, bytes || '', 'image/jpeg', { 'Cache-Control': 'private, no-cache' });
    }
    if (session.atlas && p.startsWith('/api/command-land/') && req.method === 'GET') {
      const bytes = await commandLandArt(p.slice('/api/command-land/'.length));
      return send(res, bytes ? 200 : 204, bytes || '', 'image/jpeg', { 'Cache-Control': bytes ? 'private, max-age=86400' : 'no-store' });
    }
    if (p === '/api/planet-dossier-photo') {
      const q = url.searchParams;
      let shot;
      if (req.method === 'GET' && !q.has('game') && game && session.library && session.profileId) {
        if (archivedPlanets === undefined) archivedPlanets = dossierPhotos(game, session.profileId);
        shot = await archivedPlanets?.(q.get('map'), q.get('kind'), q.get('planet'));
      }
      return shot ? send(res, 200, shot.bytes, 'image/jpeg', { 'X-Map-SHA256': shot.mapSHA, 'Cache-Control':'no-store' }) : send(res, 204, '', undefined, { 'Cache-Control':'no-store' });
    }
    if (p === '/api/battle-photo') {
      res.setHeader('Cache-Control', 'no-store');
      const q = url.searchParams;
      const photo = req.method === 'GET' && !q.has('game') && await photos?.(q.get('map'), q.get('kind'), q.get('planet') || '');
      return photo ? send(res, 200, photo.bytes, 'image/jpeg', { 'X-Map-SHA256': photo.mapSHA }) : send(res, 204, '');
    }
    if (p.startsWith('/asset/')) {
      const which = gameFor(url),
        nativeFonts = which && which.fonts;
      const assets = which && (url.searchParams.has('language') ? which.game.forLanguage(url.searchParams.get('language')) : which.game);
      let key = assets && assets.resolve(p.slice(7));
      // rasterising runs a GDI worker: only for the game's own pages, not a request another site makes
      if (!key && nativeFonts && /^Data\/Fonts\/Raster\//i.test(p.slice(7)) && req.headers['sec-fetch-site'] !== 'cross-site') {
        try {
          const bytes = await nativeFonts.asset(p.slice(7));
          if (bytes)
            return send(res, 200, zlib.gzipSync(bytes), MIME['.json'], { 'Content-Encoding': 'gzip', 'Cache-Control': assetCache });
        } catch (error) {
          console.warn('font raster:', error.message);
        }
      }
      if (!key) return send(res, 204, '');
      const entry = assets.index.get(key);
      try {
        const size = entry.size,
          range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        if (range && (range[1] || range[2])) {
          const a = range[1] ? +range[1] : Math.max(0, size - +range[2]),
            b = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
          if (a > b || a >= size) return send(res, 416, '', 'text/plain', { 'Content-Range': `bytes */${size}` });
          return send(res, 206, assets.readPart(key, a, b - a + 1), mime(key), {
            'Content-Range': `bytes ${a}-${b}/${size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': assetCache
          });
        }
        return send(res, 200, assets.read(key), mime(key), { 'Accept-Ranges': 'bytes', 'Cache-Control': assetCache });
      } catch (error) {
        console.warn('Unavailable asset:', error.message);
        return send(res, entry.readBytes ? 409 : 503, 'Asset unavailable. Restore the install or rebuild the profile.', undefined, { 'Cache-Control': 'no-store' });
      }
    }
    if (session.library && req.method === 'GET' && p === '/api/universal/galactic-sources') {
      try {
        const bytes = mountedGalacticSources(gameFor(url).game);
        return send(res, bytes ? 200 : 204, bytes || '', 'application/octet-stream', { 'Cache-Control': 'no-store' });
      } catch { return send(res, 503, 'Source library unavailable.'); }
    }
    if (session.library && req.method === 'GET' && p === '/api/universal/map-headers') {
      // Use the same resolved edition/pack as /asset. Do not persist headers
      // across mounts; loose files and rebuilt profiles may have changed.
      try { return send(res, 200, JSON.stringify(mountedMapHeaders(gameFor(url).game)), MIME['.json'], { 'Cache-Control': 'no-store' }); }
      catch { return send(res, 503, 'Map list unavailable.'); }
    }
    // the search API runs a caller's regex: only the game's own pages may use it, not another site's
    if (p.startsWith('/api/') && req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, 'forbidden');
    if (p === '/api/find') {
      if (!game) return send(res, 404, 'no game mounted');
      let rx;
      try {
        const q = url.searchParams.get('q') || '.';
        if (q.length > 512) return send(res, 400, 'bad regex');
        rx = new RegExp(q, 'i');
      } catch {
        return send(res, 400, 'bad regex');
      }
      const out = [];
      for (const k of gameFor(url).game.index.keys()) if (rx.test(k)) out.push(k);
      return send(res, 200, JSON.stringify(out.sort()), MIME['.json']);
    }
    if (p === '/api/playlist-manifest' && req.method === 'GET') {
      try {
        playlistRevision ||= import('./tools/playlist-build.mjs').then(m => m.playlistBuild(path.join(PUBLIC, 'js')));
        const mods = session.pack ? [session.pack.mounted] : MODS.map(mountedMod);
        return send(res, 200, JSON.stringify({ build: await playlistRevision, mods }), MIME['.json'], { 'Cache-Control': 'no-store' });
      } catch {
        playlistRevision = null;
        return send(res, 503, 'Game build unavailable.');
      }
    }
    if (p === '/api/mounted') {
      const folders = session.mountedFiles ? [...session.mountedFiles.keys()] : MODS;
      const mods = folders.map(folder => ({ ...mountedMod(folder), files: session.mountedFiles?.get(folder) }));
      return send(res, 200, JSON.stringify(session.pack ? [session.pack.mounted] : mods), MIME['.json']);
    }
    if (p === '/api/modinfo') {
      const e = game && gameFor(url).game.index.get((url.searchParams.get('key') || '').replace(/\//g, '\\').toUpperCase());
      if (session.pack) return send(res, 200, JSON.stringify(e?.packLoose ? session.pack.info : null), MIME['.json']);
      const at = e && e.file && path.resolve(e.file).toLowerCase(),
        root =
          at &&
          MODS.map(r => path.resolve(r))
            .filter(r => at.startsWith(r.toLowerCase() + path.sep))
            .pop();
      return send(res, 200, JSON.stringify(root ? readModInfo(root) : null), MIME['.json']);
    }
    serveStatic(req, res, p === '/' ? 'index.html' : p.slice(1));
};
  const server = http
  .createServer((req, res) =>
    handle(req, res).catch(error => {
      console.warn('request failed:', req.url, error?.message || error);
      if (!res.headersSent) send(res, 500, 'error');
      else res.destroy();
    })
  );
  function release() {
    for (const layer of Object.values(games)) {
      layer?.fonts?.close();
      layer?.game.close();
    }
  }
  try {
    await new Promise((ok, fail) => server.once('error', fail).listen(session.port ?? PORT, '127.0.0.1', ok));
  } catch (e) { release(); throw e; }
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`Game server: ${url}/`);
  return { url: url + '/play.html', indexMs, async close() {
    const stopped = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await stopped;
    release();
  } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (universalMode) {
    const { serveUniversal } = await import('./tools/universal-launcher.mjs');
    await serveUniversal(Number(portArg > 0 ? process.argv[portArg + 1] : process.env.SWR_UNIVERSAL_PORT || 8590), process.argv.includes('--open'), startGame);
  } else if (workshopMode) {
    const { serveWorkshop } = await import('./tools/workshop-launcher.mjs');
    serveWorkshop(Number(process.env.SWR_LAUNCHER_PORT ?? 8490), process.argv.includes('--open'), startGame);
  } else await startGame(process.env.SWR_GAME || path.resolve(HERE, '..', 'Star Wars Empire at War'), defaultMods);
}
