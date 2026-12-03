/**
 * Private scene review (evidence and panels only).
 *
 * One scene review answers one question: in the signature area and in the open
 * control, do the pinned reference crops agree with the captured low and command
 * frames? This module reopens cached reference bytes, crops them for inspection,
 * and lays the captured states side by side. It approves nothing, registers no
 * art, fetches no remote resource and writes no file; callers own the paths.
 *
 * Review file schema (JSON):
 *   { job: <exact job.id>, areas: [
 *     { id: 'signature', title, low, command, anchors: [
 *       { sha256, crop: [left, top, width, height], // normalized fractions
 *         role: 'landform'|'foliage'|'materials'|'atmosphere', cue, avoid }] },
 *     { id: 'open-control', ... } ] }
 *
 * Both areas need their own registered-looking low and command view ids (four
 * distinct), and two or three distinct anchors each. An anchor may be reused
 * across areas. Captured frames live under `dir` as `<view>-<suffix>.png`, where
 * a suffix is a key of `states` (for example original, remaster, ground,
 * silhouette) and its value is the visible label.
 *
 * Public API:
 *   readSceneReview(file, job, brief) -> validated manifest
 *   scenePanels(scene, brief, home, dir, states) -> private HTML string
 *   sceneCss -> shared styles for parent boards
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { anchorDirection, validateArtDirection } from './scene-direction.mjs';

export const FORMAT = 1;
export const AREA_IDS = Object.freeze(['signature', 'open-control']);
export const ROLES = Object.freeze(['landform', 'foliage', 'materials', 'atmosphere']);

const JOB = /^[0-9a-zA-Z._:-]{1,128}$/;
const PIN = /^[a-f0-9]{64}$/;
// Registered-looking capture ids: lowercase tokens joined by single hyphens.
const VIEW = /^(?=.{2,48}$)[a-z][a-z0-9]*(?:-[a-z0-9]+){0,6}$/;
const STATE = /^(?=.{1,32}$)[a-z][a-z0-9]*(?:-[a-z0-9]+){0,3}$/;

export class SceneReviewError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SceneReviewError';
    this.code = code;
    this.details = details;
  }
}

const hex = value => typeof value === 'string' && PIN.test(value);
const prose = (value, min = 8, max = 400) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
const num = value => Number(value.toFixed(5)).toString();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Same header sniffing as the reference intake; no image dependency is added.
function imageInfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { type: 'png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buffer.length) {
      if (buffer[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buffer[i + 1];
      if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (i + 4 > buffer.length) break;
      const length = buffer.readUInt16BE(i + 2);
      if (length < 2) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return { type: 'jpeg', height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
      }
      i += 2 + length;
    }
    return { type: 'jpeg', width: null, height: null };
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buffer.toString('ascii', 12, 16);
    if (kind === 'VP8X') {
      return { type: 'webp', width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    }
    return { type: 'webp', width: null, height: null };
  }
  return null;
}

function jobIdOf(job) {
  const id = typeof job === 'string' ? job : job?.id;
  if (typeof id !== 'string' || !JOB.test(id))
    throw new SceneReviewError('SCENE_REVIEW_JOB', 'A job id is required to bind a scene review');
  return id;
}

/** Pinned views are the only references a review may cite. */
function pinnedViews(jobId, brief) {
  if (!brief || typeof brief !== 'object')
    throw new SceneReviewError('SCENE_REVIEW_BRIEF', 'A reviewed brief with pinned views is required');
  if (brief.job !== undefined && brief.job !== jobId)
    throw new SceneReviewError('SCENE_REVIEW_JOB', 'The brief belongs to another job', {
      expected: jobId,
      found: brief.job ?? null
    });
  if (!Array.isArray(brief.views) || !brief.views.length)
    throw new SceneReviewError('SCENE_REVIEW_BRIEF', 'The brief needs at least one pinned view');
  const pins = new Map();
  for (const view of brief.views) {
    if (!hex(view?.sha256)) throw new SceneReviewError('SCENE_REVIEW_PIN', 'Each pinned view needs a SHA-256 hex digest');
    if (pins.has(view.sha256))
      throw new SceneReviewError('SCENE_REVIEW_PIN', 'The same pinned view is listed twice', {
        sha256: view.sha256
      });
    let page = null;
    try {
      page = new URL(view.page);
    } catch {
      page = null;
    }
    if (!page || page.protocol !== 'https:')
      throw new SceneReviewError('SCENE_REVIEW_PIN', 'Each pinned view needs an HTTPS source page', {
        sha256: view.sha256
      });
    if (!prose(view.visible, 4, 300))
      throw new SceneReviewError('SCENE_REVIEW_PIN', 'Each pinned view needs what is visible in it', {
        sha256: view.sha256
      });
    pins.set(view.sha256, { sha256: view.sha256, page: page.href, visible: view.visible.trim() });
  }
  return pins;
}

function viewIdOf(value, areaId, which) {
  if (typeof value !== 'string' || !VIEW.test(value))
    throw new SceneReviewError(
      'SCENE_REVIEW_VIEW',
      `${areaId} needs a registered-looking lowercase ${which} view id (for example signature-${which})`,
      { area: areaId, view: value ?? null }
    );
  return value;
}

function cropOf(value, areaId) {
  if (!Array.isArray(value) || value.length !== 4)
    throw new SceneReviewError('SCENE_REVIEW_CROP', `${areaId} needs a crop of [left, top, width, height] as normalised fractions`, {
      area: areaId
    });
  const [left, top, width, height] = value;
  if (![left, top, width, height].every(n => typeof n === 'number' && Number.isFinite(n)))
    throw new SceneReviewError('SCENE_REVIEW_CROP', `${areaId} crop values must be finite numbers`, {
      area: areaId
    });
  if (left < 0 || top < 0 || left >= 1 || top >= 1 || !(width > 0) || !(height > 0))
    throw new SceneReviewError('SCENE_REVIEW_CROP', `${areaId} crop must start inside the image and have a positive size`, {
      area: areaId
    });
  if (left + width > 1.000001 || top + height > 1.000001)
    throw new SceneReviewError('SCENE_REVIEW_CROP', `${areaId} crop runs past the image edge`, {
      area: areaId
    });
  return [left, top, width, height];
}

function anchorsOf(input, pins, areaId, directed) {
  if (!Array.isArray(input) || input.length < 2 || input.length > 3)
    throw new SceneReviewError('SCENE_REVIEW_ANCHORS', `${areaId} needs two or three distinct pinned anchors`, { area: areaId });
  const seen = new Set();
  return input.map(anchor => {
    if (!anchor || typeof anchor !== 'object')
      throw new SceneReviewError('SCENE_REVIEW_ANCHORS', `${areaId} has an anchor that is not an object`, {
        area: areaId
      });
    if (!hex(anchor.sha256))
      throw new SceneReviewError('SCENE_REVIEW_PIN', `${areaId} has an anchor without a SHA-256 digest`, {
        area: areaId
      });
    if (seen.has(anchor.sha256))
      throw new SceneReviewError('SCENE_REVIEW_ANCHORS', `${areaId} pins the same reference twice`, {
        area: areaId,
        sha256: anchor.sha256
      });
    seen.add(anchor.sha256);
    const pin = pins.get(anchor.sha256);
    if (!pin)
      throw new SceneReviewError('SCENE_REVIEW_PIN', `${areaId} cites a reference that is not pinned in the brief`, {
        area: areaId,
        sha256: anchor.sha256
      });
    if (!ROLES.includes(anchor.role))
      throw new SceneReviewError('SCENE_REVIEW_ROLE', `${areaId} anchor needs a landform, foliage, materials or atmosphere role`, {
        area: areaId
      });
    if (!prose(anchor.cue, 12, 400))
      throw new SceneReviewError('SCENE_REVIEW_CUE', `${areaId} anchor needs the cue a player can see there`, {
        area: areaId
      });
    if (!prose(anchor.avoid, 8, 400))
      throw new SceneReviewError('SCENE_REVIEW_CUE', `${areaId} anchor needs what must stay out of it`, {
        area: areaId
      });
    return {
      sha256: anchor.sha256,
      crop: cropOf(anchor.crop, areaId),
      role: anchor.role,
      cue: anchor.cue.trim(),
      avoid: anchor.avoid.trim(),
      ...(directed ? anchorDirection(anchor, areaId) : {}),
      // Source context always comes from the reviewed brief, never from the review file.
      page: pin.page,
      visible: pin.visible
    };
  });
}

function areasOf(review, pins) {
  if (!Array.isArray(review.areas) || review.areas.length !== 2)
    throw new SceneReviewError('SCENE_REVIEW_AREAS', 'Name exactly the signature and open-control areas');
  const ids = new Set();
  const areas = review.areas.map(area => {
    if (!area || typeof area !== 'object' || !AREA_IDS.includes(area.id))
      throw new SceneReviewError('SCENE_REVIEW_AREAS', 'Each area id must be signature or open-control', { area: area?.id ?? null });
    if (ids.has(area.id)) throw new SceneReviewError('SCENE_REVIEW_AREAS', `${area.id} is named twice`, { area: area.id });
    ids.add(area.id);
    if (!prose(area.title, 3, 120))
      throw new SceneReviewError('SCENE_REVIEW_AREA', `${area.id} needs a short visible title`, {
        area: area.id
      });
    const low = viewIdOf(area.low, area.id, 'low');
    const command = viewIdOf(area.command, area.id, 'command');
    if (low === command)
      throw new SceneReviewError('SCENE_REVIEW_VIEW', `${area.id} low and command must be different views`, {
        area: area.id
      });
    return {
      id: area.id,
      title: area.title.trim(),
      low,
      command,
      anchors: anchorsOf(area.anchors, pins, area.id, review.artDirection !== undefined)
    };
  });
  if (AREA_IDS.some(id => !ids.has(id)))
    throw new SceneReviewError('SCENE_REVIEW_AREAS', 'Both signature and open-control areas are required');
  const views = areas.flatMap(area => [area.low, area.command]);
  if (new Set(views).size !== 4)
    throw new SceneReviewError('SCENE_REVIEW_VIEW', 'The low and command views must be four distinct registered view ids', { views });
  return AREA_IDS.map(id => areas.find(area => area.id === id));
}

function manifestOf(review, jobId, pins) {
  if (!review || typeof review !== 'object' || Array.isArray(review))
    throw new SceneReviewError('SCENE_REVIEW_FILE', 'A scene review is a JSON object');
  if (review.approval !== undefined && review.approval !== false)
    throw new SceneReviewError('SCENE_REVIEW_APPROVAL', 'A scene review records observations, never an approval');
  if (review.job !== jobId)
    throw new SceneReviewError('SCENE_REVIEW_JOB', 'This scene review belongs to another job', {
      expected: jobId,
      found: review.job ?? null
    });
  const areas = areasOf(review, pins);
  return {
    format: FORMAT,
    kind: 'scene-review',
    approval: false,
    note: 'Private scene comparison for human review. Not an approval, not registered art, and not shipped.',
    job: jobId,
    areas,
    ...(review.artDirection !== undefined ? { artDirection: validateArtDirection(review.artDirection, areas) } : {})
  };
}

/**
 * Validate one review file against its job and reviewed brief.
 *
 * @param {string} file path to the scene review JSON
 * @param {{id:string}|string} job parent workbench job
 * @param {{job?:string, views:Array<{sha256:string, page:string, visible:string}>}} brief
 * @returns {object} validated manifest with brief page/visible merged into each anchor
 */
export function readSceneReview(file, job, brief) {
  const jobId = jobIdOf(job);
  const pins = pinnedViews(jobId, brief);
  if (typeof file !== 'string' || !file.trim()) throw new SceneReviewError('SCENE_REVIEW_FILE', 'A scene review file path is required');
  let review;
  try {
    review = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new SceneReviewError('SCENE_REVIEW_FILE', `Cannot read the scene review: ${error.message}`, {
      file
    });
  }
  return manifestOf(review, jobId, pins);
}

function stateLabels(states) {
  if (!states || typeof states !== 'object' || Array.isArray(states))
    throw new SceneReviewError('SCENE_REVIEW_STATE', 'States map a filename suffix to a visible label');
  const entries = Object.entries(states);
  if (!entries.length || entries.length > 8) throw new SceneReviewError('SCENE_REVIEW_STATE', 'Name between one and eight captured states');
  return entries.map(([suffix, label]) => {
    if (typeof suffix !== 'string' || !STATE.test(suffix))
      throw new SceneReviewError('SCENE_REVIEW_STATE', `${JSON.stringify(suffix)} is not a safe state filename suffix`, { suffix });
    if (!prose(label, 1, 40)) throw new SceneReviewError('SCENE_REVIEW_STATE', `${suffix} needs a short visible label`, { suffix });
    return { suffix, label: label.trim() };
  });
}

function readHead(file, length) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(length);
    const read = fs.readSync(fd, head, 0, length, 0);
    return head.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function referenceBytes(root, sha256) {
  const file = path.join(root, 'references', 'reviewed-images', sha256);
  let bytes;
  try {
    bytes = fs.readFileSync(file);
  } catch {
    throw new SceneReviewError('SCENE_REVIEW_REFERENCE', `No cached reference bytes for pinned ${sha256.slice(0, 12)}…`, { file, sha256 });
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw new SceneReviewError('SCENE_REVIEW_REFERENCE', `Cached reference bytes changed for pinned ${sha256.slice(0, 12)}…`, {
      file,
      sha256
    });
  const info = imageInfo(bytes);
  if (!info)
    throw new SceneReviewError('SCENE_REVIEW_REFERENCE', `Cached reference for ${sha256.slice(0, 12)}… is not a readable image`, {
      file,
      sha256
    });
  return {
    href: pathToFileURL(file).href,
    sha256,
    width: info.width,
    height: info.height,
    type: info.type
  };
}

function shotFrames(dir, areas, states) {
  const frames = new Map();
  const views = [...new Set(areas.flatMap(area => [area.low, area.command]).filter(Boolean))];
  for (const view of views)
    for (const state of states) {
      const name = `${view}-${state.suffix}.png`;
      const file = path.join(dir, name);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch {
        throw new SceneReviewError('SCENE_REVIEW_FRAME', `Missing captured frame ${name}`, { file });
      }
      if (!stat.isFile() || stat.size <= 0) throw new SceneReviewError('SCENE_REVIEW_FRAME', `Empty captured frame ${name}`, { file });
      const head = readHead(file, 32);
      if (head.length < 24 || head.toString('hex', 0, 8) !== '89504e470d0a1a0a')
        throw new SceneReviewError('SCENE_REVIEW_FRAME', `${name} is not a PNG capture`, { file });
      frames.set(name, pathToFileURL(file).href);
    }
  return frames;
}

/**
 * A normalized crop maps onto an aspect-ratio box exactly when the source size is
 * known. Otherwise fall back to a containing treatment that keeps the image's own
 * aspect (slice) so a review crop is approximate but never distorted.
 */
function clipStyle(crop, reference) {
  const [left, top, width, height] = crop;
  const known = Number.isFinite(reference?.width) && Number.isFinite(reference?.height) && reference.width > 0 && reference.height > 0;
  return {
    exact: known,
    viewBox: `${num(left)} ${num(top)} ${num(width)} ${num(height)}`,
    preserve: known ? 'none' : 'xMidYMid slice',
    style: known
      ? `--scene-clip-aspect:${(width * reference.width).toFixed(2)}/${(height * reference.height).toFixed(2)}`
      : `--scene-clip-aspect:${(width / height).toFixed(4)}`
  };
}

function refFigure(area, anchor, reference) {
  const clip = clipStyle(anchor.crop, reference);
  const size = reference.width && reference.height ? `${reference.width}×${reference.height}` : 'size unread';
  return `<figure class="scene-ref">
        <div class="scene-clip${clip.exact ? '' : ' scene-clip-approximate'}" style="${esc(clip.style)}">
          <svg viewBox="${esc(clip.viewBox)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(
            `${anchor.role} reference for ${area.title}: ${anchor.cue}`
          )}">
            <image href="${esc(reference.href)}" x="0" y="0" width="1" height="1" preserveAspectRatio="${esc(clip.preserve)}"></image>
          </svg>
        </div>
        <figcaption>
          <span class="scene-chip ${esc(anchor.role)}">${esc(anchor.role)}</span>${
            clip.exact ? '' : '<span class="scene-chip scene-chip-approximate">crop approximate</span>'
          }
          ${anchor.use ? `<p class="scene-ref-context"><b>${esc({target: 'Target', counterpoint: 'Counterpoint · resolve before adapting', negative: 'Negative example · not a target'}[anchor.use])}</b> · ${esc(anchor.scale)} · ${esc(anchor.authority)} · ${esc(anchor.supports)}</p>` : ''}
          <p class="scene-cue">${anchor.use ? 'Observed: ' : ''}${esc(anchor.cue)}</p>
          <p class="scene-avoid">Keep out: ${esc(anchor.avoid)}</p>
          <p class="scene-visible">${esc(anchor.visible)}</p>
          <p class="scene-source"><a href="${esc(anchor.page)}" target="_blank" rel="noreferrer">Full source</a> · <code>${esc(
            anchor.sha256.slice(0, 12)
          )}…</code> · ${esc(size)}</p>${anchor.use ? `
          <p class="scene-visible">Capture caveat: ${esc(anchor.caveat)}${anchor.scaleAnchor ? ` · Scale: ${esc(anchor.scaleAnchor)}` : ''}</p>
          <details><summary>Show full cached reference</summary><img class="scene-full-ref" loading="lazy" src="${esc(reference.href)}" alt="Uncropped reference"></details>` : ''}
        </figcaption>
      </figure>`;
}

function viewShots(area, view, kind, labels, frames) {
  const shots = labels
    .map(state => {
      const name = `${view}-${state.suffix}.png`;
      const href = frames.get(name);
      return `<figure class="scene-shot">
            <a href="${esc(href)}"><img loading="lazy" src="${esc(href)}" alt="${esc(`${area.title} · ${view} · ${state.label}`)}"></a>
            <figcaption>${esc(state.label)} · <code>${esc(name)}</code></figcaption>
          </figure>`;
    })
    .join('');
  return `<div class="scene-view">
        <h3>${esc(kind)} · <code>${esc(view)}</code></h3>
        <div class="scene-shots">${shots}</div>
      </div>`;
}

function directionSummary(direction) {
  if (!direction) return '<p class="scene-meta">Legacy scene plan: no pinned art-direction decisions.</p>';
  const list = rows => rows.length ? `<ul>${rows.map(row => `<li>${esc(row)}</li>`).join('')}</ul>` : 'None recorded';
  return `<section class="scene-direction"><h2>Art direction</h2><p><strong>${esc(direction.identity)}</strong></p>
    <dl><dt>Governing setting</dt><dd>${esc(direction.setting)}</dd><dt>Keep from stock</dt><dd>${list(direction.keep)}</dd>
    <dt>Do not add</dt><dd>${list(direction.avoid)}</dd><dt>Contrasts</dt><dd>${list(direction.contrasts)}</dd>
    <dt>Climate range</dt><dd>${esc(direction.climateRange)}</dd><dt>Allowed adaptation</dt><dd>${esc(direction.adaptationBudget)}</dd>
    <dt>Stop rule</dt><dd>${esc(direction.stopRule)}</dd><dt>Non-negotiable</dt><dd>${esc(direction.tradeoff)}</dd>
    <dt>Open questions</dt><dd>${list(direction.openQuestions)}</dd></dl></section>`;
}

function areaPanel(area, labels, references, frames, direction) {
  const decisions = (direction?.cues || []).filter(c => c.area === area.id).map(c => {
    const observations = c.evidence.map(digest => {
      const a = area.anchors.find(a => a.sha256 === digest);
      return `<li>${esc(a.cue)} · <code>${esc(digest.slice(0, 12))}…</code></li>`;
    }).join('');
    return `<article class="scene-cue-decision"><h3>${esc(c.id)} · ${esc(c.treatment)} · ${esc(c.confidence)} confidence</h3>
      ${observations ? `<p>Observed target evidence:</p><ul>${observations}</ul>` : ''}
      <p><b>Inference:</b> ${esc(c.inference)}</p>
      ${c.resolution ? `<p><b>Counterpoint:</b> ${esc(c.resolution)}</p>` : ''}
      ${c.stockWitness ? `<p><b>Stock witness:</b> ${esc(c.stockWitness)}</p>` : ''}
      <p><b>Decision:</b> ${esc(c.decision)}</p><p><b>Check at ${esc(c.cameras.join(' / '))}:</b> ${esc(c.check)}</p></article>`;
  }).join('');
  const refs = area.anchors.map(anchor => refFigure(area, anchor, references.get(anchor.sha256))).join('');
  return `<section class="scene-area" id="${esc(area.id)}">
      <h2>${esc(area.title)} <code>${esc(area.id)}</code></h2>
      <div class="scene-refs">${refs}</div>
      ${decisions ? `<div class="scene-decisions">${decisions}</div>` : ''}
      <div class="scene-views">
        ${area.low ? viewShots(area, area.low, 'Low', labels, frames) : ''}
        ${area.command ? viewShots(area, area.command, 'Command', labels, frames) : ''}
      </div>
    </section>`;
}

export const sceneCss = `
  :root { color-scheme: dark; --scene-bg:#101215; --scene-panel:#181c21; --scene-line:#2c333c; --scene-ink:#e8edf2; --scene-muted:#98a4b3; --scene-accent:#e7b04a; }
  .scene-review { margin:0; padding:24px; background:var(--scene-bg); color:var(--scene-ink); font:15px/1.5 system-ui,sans-serif; }
  .scene-review h1 { margin:0 0 4px; font-size:24px; }
  .scene-review h2 { margin:28px 0 10px; font-size:18px; }
  .scene-review h3 { margin:0 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--scene-muted); }
  .scene-review code { font:12px ui-monospace,monospace; color:#b9c7d8; }
  .scene-review a { color:#9ecbff; }
  .scene-review .scene-warning { border-left:3px solid var(--scene-accent); background:#211c12; padding:10px 14px; margin:14px 0; }
  .scene-review .scene-meta { color:var(--scene-muted); font-size:12px; margin:0 0 16px; }
  .scene-review .scene-area { display:block; border-top:1px solid var(--scene-line); padding-top:8px; }
  .scene-review .scene-refs, .scene-review .scene-shots { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:14px; }
  .scene-review .scene-ref { margin:0; background:var(--scene-panel); border:1px solid var(--scene-line); border-radius:8px; overflow:hidden; }
  .scene-review .scene-clip { aspect-ratio:var(--scene-clip-aspect,16/10); background:#0b0d10; }
  .scene-review .scene-clip-approximate { outline:1px dashed #4a3b16; outline-offset:-1px; }
  .scene-review .scene-clip svg { display:block; width:100%; height:100%; }
  .scene-review .scene-ref figcaption { padding:10px 12px 12px; }
  .scene-review .scene-chip { display:inline-block; font-size:11px; padding:2px 7px; border-radius:999px; background:#25303b; margin:0 4px 6px 0; }
  .scene-review .scene-chip.landform { background:#24382b; color:#c6f0cf; }
  .scene-review .scene-chip.foliage { background:#1d3a2a; color:#a8f0c2; }
  .scene-review .scene-chip.materials { background:#33304a; color:#d9d1ff; }
  .scene-review .scene-chip.atmosphere { background:#2a3742; color:#b8e2ff; }
  .scene-review .scene-chip-approximate { background:#4a3b16; color:#ffe2a8; }
  .scene-review .scene-cue { margin:0 0 6px; }
  .scene-review .scene-avoid { margin:0 0 6px; color:#ffb3a7; font-size:12px; }
  .scene-review .scene-visible, .scene-review .scene-source { margin:0 0 6px; color:var(--scene-muted); font-size:12px; }
  .scene-review .scene-direction { display:block; }
  .scene-review .scene-direction dt { font-weight:650; }
  .scene-review .scene-direction dd { margin:0 0 8px; }
  .scene-review .scene-direction ul { margin:0; }
  .scene-review .scene-full-ref { display:block; width:100%; height:auto; }
  .scene-review .scene-decisions { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:12px; margin-top:16px; }
  .scene-review .scene-cue-decision { padding:12px; border:1px solid var(--scene-line); background:var(--scene-panel); }
  .scene-review .scene-cue-decision p { margin:6px 0 0; }
  .scene-review .scene-views { display:grid; gap:16px; margin:16px 0 8px; }
  .scene-review .scene-shot { margin:0; }
  .scene-review .scene-shot img { display:block; width:100%; height:auto; background:#0b0d10; border:1px solid var(--scene-line); border-radius:6px; }
  .scene-review .scene-shot figcaption { color:var(--scene-muted); font-size:12px; padding-top:4px; }
`;

/**
 * Render the private review panel for one validated scene manifest.
 *
 * @param {object} scene validated manifest (revalidated here before rendering)
 * @param {object} brief reviewed brief with pinned views
 * @param {string} home workbench home; reference bytes are read from home/references/reviewed-images
 * @param {string} dir directory holding `<view>-<suffix>.png` captures
 * @param {Record<string,string>} states filename suffix -> visible label
 * @param {object} options use fragment inside an existing board that includes sceneCss
 * @returns {string} private HTML (local file resources and source links only)
 */
export function scenePanels(scene, brief, home, dir, states, { fragment = false, views } = {}) {
  const jobId = jobIdOf(scene?.job);
  const manifest = manifestOf(scene, jobId, pinnedViews(jobId, brief));
  const labels = stateLabels(states);
  if (typeof home !== 'string' || !home.trim())
    throw new SceneReviewError('SCENE_REVIEW_HOME', 'A workbench home is required to reopen reference bytes');
  if (typeof dir !== 'string' || !dir.trim())
    throw new SceneReviewError('SCENE_REVIEW_DIR', 'A capture directory is required for low and command frames');
  const root = path.resolve(home);
  const shots = path.resolve(dir);
  const references = new Map();
  for (const area of manifest.areas)
    for (const anchor of area.anchors)
      if (!references.has(anchor.sha256)) references.set(anchor.sha256, referenceBytes(root, anchor.sha256));
  const captureAreas = views ? manifest.areas.map(a => ({...a,
    low: views.includes(a.low) ? a.low : null, command: views.includes(a.command) ? a.command : null
  })).filter(a => a.low || a.command) : manifest.areas;
  const frames = shotFrames(shots, captureAreas, labels);
  const panels = directionSummary(manifest.artDirection) + captureAreas.map(area => areaPanel(area, labels, references, frames, manifest.artDirection)).join('');
  if (fragment) return `<div class="scene-review" data-approval="false">${panels}</div>`;
  const stateLine = labels.map(state => `${esc(state.label)} (<code>${esc(state.suffix)}</code>)`).join(' · ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scene review · ${esc(manifest.job)}</title>
<style>${sceneCss}</style>
</head>
<body class="scene-review" data-approval="false">
<h1>Scene review</h1>
<p class="scene-warning"><b>Private comparison, not an approval.</b> Pinned reference crops above the captured low and
command frames for the same area. Nothing here is registered, shipped or applied; inspect the pixels and the scene in play.</p>
<p class="scene-meta">Job <code>${esc(manifest.job)}</code> · states ${stateLine} · frames from <code>${esc(shots)}</code></p>
<main>
    ${panels}
</main>
</body>
</html>
`;
}

// Small, documented exports for fixtures and future adapters.
export const internals = Object.freeze({ imageInfo, pinnedViews, manifestOf, clipStyle, areaIds: AREA_IDS, roles: ROLES });
