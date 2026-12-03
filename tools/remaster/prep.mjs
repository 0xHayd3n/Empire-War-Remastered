// A work packet, not a recipe. Reuse source bytes, never another map's decisions.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { parseDDS } from '../../public/js/dds.js';
import { decodeDXT } from '../../public/js/ddsdecode.js';
import { placeInputs, briefDraft } from './reference-worklist.mjs';
import { directionDraft } from './scene-direction.mjs';
import { prepPlaySurvey } from './play-space-survey.mjs';
const here = fileURLToPath(new URL('./', import.meta.url)),
  art = path.resolve(here, '../../public/art'),
  compositionStudy = path.resolve(here, '../../docs/swtor-environment-observations.md');
const read = f => JSON.parse(fs.readFileSync(f)),
  write = (f, data) => fs.writeFileSync(f, JSON.stringify(data, null, 2) + '\n');
const sha = b => createHash('sha256').update(b).digest('hex'),
  token = /^[a-z0-9][a-z0-9_-]*$/;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const url = f => esc(pathToFileURL(f).href),
  link = (f, s) => `<a href="${url(f)}">${esc(s)}</a>`;

// Native scan candidates from actual four-channel ledgers. Decode flat albedo, not a ball or height alpha.
// An unrelated broken pack is a flagged library miss, not a reason to invent a substitute.
function swatches(out) {
  const { PNG } = createRequire(import.meta.url)('pngjs'),
    seen = new Set(),
    images = [],
    misses = [];
  const ledger = path.join(here, 'terrain');
  for (const file of fs
    .readdirSync(ledger)
    .filter(n => /^[a-f0-9]{64}\.json$/.test(n))
    .sort()) {
    const r = read(path.join(ledger, file));
    if (r.policy !== 'polyhaven-2k' || !token.test(r.pack)) continue;
    for (const f of r.families) {
      const pack = f.reuse || r.pack,
        key = `${pack}/${f.id}`;
      if (seen.has(key)) continue;
      try {
        if (![pack, f.id, f.asset].every(k => token.test(k))) throw Error('Invalid identifier');
        const dir = path.join(art, pack),
          source = read(path.join(art, r.pack, 'sources.json'))[f.asset];
        if (
          source?.page !== `https://polyhaven.com/a/${f.asset}` ||
          !['color', 'height', 'normal', 'roughness'].every(k => /^[a-f0-9]{64}$/.test(source.inputs[k]?.sha256))
        )
          throw Error('Missing input lock');
        const index = read(path.join(dir, 'materials.json'));
        if (pack === 'endor-terrain') index.push(read(path.join(dir, 'paving.json')));
        const row = index.find(m => m.id === f.id && m.asset === f.asset);
        if (!row) throw Error('Missing cooked pair');
        let mip;
        for (const k of ['color', 'surface']) {
          const bytes = fs.readFileSync(path.join(dir, `${f.id}-${k}.dds`));
          if (sha(bytes) !== row[k + 'Hash'] || bytes.toString('ascii', 84, 88) !== 'DXT5') throw Error(`Changed ${k}`);
          const d = parseDDS(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
          if (d.width !== 2048 || d.height !== 2048 || d.mipmaps.length !== 12) throw Error('Incomplete mip chain');
          if (k === 'color') mip = d.mipmaps.find(m => m.width === 256);
        }
        const png = new PNG({ width: 256, height: 256 });
        png.data = Buffer.from(decodeDXT(mip.data, 256, 256, 5));
        for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
        const name = `${pack}-${f.id}.png`;
        fs.writeFileSync(path.join(out, name), PNG.sync.write(png));
        images.push({
          pack,
          id: f.id,
          asset: f.asset,
          tileMeters: row.tileMeters,
          page: source.page,
          image: name,
          colorHash: row.colorHash,
          surfaceHash: row.surfaceHash
        });
        seen.add(key);
      } catch (e) {
        misses.push({ key, reason: e.message });
      }
    }
  }
  return { images, misses };
}
export function draftSlots(job, r) {
  if (r.job !== job.id || r.state !== 'baseline-only' || r.trial || r.errors?.length || r.unreadable?.length || !r.inventory?.slots?.length)
    throw Error('Need fresh, readable, mounted original inventory');
  const slots = r.inventory.slots;
  if (
    slots.length !== r.activeSlots.length ||
    new Set(slots.map(s => s.slot)).size !== slots.length ||
    !r.activeSlots.every(i => slots.some(s => s.slot === i))
  )
    throw Error('Incomplete drawn slot inventory');
  return slots.map(s => {
    const j = job.slots[s.slot],
      pin = job.identity.slots[s.slot];
    if (
      !j?.texture?.hash ||
      j.texture.hash !== pin?.[2] ||
      s.texture !== j.texture.name ||
      s.vertices !== j.vertices ||
      (j.bump?.hash ?? null) !== (pin[4] ?? null) ||
      (j.bump?.name || null) !== (s.bump || null)
    )
      throw Error('Changed inventory: ' + s.slot);
    return { ...s, diffuseHash: pin[2], bumpHash: pin[4], family: null, use: null, reason: null };
  });
}
function compositionDraft(job) {
  const region = title => `## ${title}\n\n- Mounted location and existing landmark:\n- Authored route and space that must stay clear:\n- Ground-height and wide anchor image hashes (label any composition analogue):\n- Cues to reproduce: landform, landmark and path, foliage height/density/gaps, and material/light contrast:\n- Foreground detail → midground transition → distant silhouette; hand-placed anchors and density zones:\n- Reference / stock / remaster / restored comparison at squad and command zoom:\n- Verdict for each defining cue: match / adapted with reason / rework; identify any release blocker:\n- Ground layout: annotated overhead view with dominant, secondary and accent substrates, rough area shares, placement and edge rules, and supporting reference cues/hashes:\n- Material relationship visible in this area, close-pan capture, and accept/rework: compare planned vs drawn coverage and check physical grain, projection and displayed mip/tier:\n- Foliage by layer (canopy, understory, groundcover): reference cue/hash, target range or density and gap class, stock vs mounted cover, what to add, thin, retain or leave absent, and accept/rework:\n- Rooted 3D grass mesh-on/mesh-off captures with ground unchanged (or why this area stays open):\n- Painted density field in this area: zone ids, density and feather, intended irregular edge, keep-clear polygons, and the deliberately open control:\n- Grass realism: matched reference / substrate-only / combined views; grade the ground grain and blade shape separately at squad and command zoom:\n- Grass pattern check: command view across several repeats and low pan; hexes, grid or stamped patches with blades off/on, responsible layer, correction and accept/rework (or evidenced absence):\n- Bare-stone boundary: close pan showing where blades and trunks stop and which exposed rock, masonry or soil pocket supports that decision:\n- Tree grouping: reference hash, supporting soil, crown size, spacing, open gaps and landmark sightline in low and wide views (or evidenced absence):\n- Same roots and far silhouette: seed and spacing, one clump through reload and zoom, and the detail/silhouette handover:\n- Unit scale control in this area: pinned standing unit, p90ToUnit and maxToUnit ratios, boots and roots visible:\n- Mounted clear and rain-gust captures of the same roots (authored cloud drift and weather phase/level), plus original and restored rollback:\n- Infantry scale evidence: standing model and foot-to-head world height; typical and maximum planted-height ratios; same-depth squad-view capture with boots and roots visible (or no planting):\n`;
  return `# Landscape composition · ${job.file}\n\nJob: ${job.id}\n\nScouting worksheet, not an approval. Fill the design lines before choosing detail assets. Complete the capture and review lines against the composed battle. Before default-on, record accept, rework, or evidenced not present for material layout, grass, landforms, foliage density and sky/weather.\n\n## Ground material review\n\n- Inspected reference cues and hashes; dominant ground color, support color and local accent:\n- Contrast to keep, color to avoid, and what comes from light rather than the substrate:\n- For each visible material: close grain, command-scale pattern, relief and roughness, and reason for its placement:\n- Competing treatment at the risk camera and why one reads better:\n- Approved material or area to preserve; matched before/after control (if any):\n- Authored clear and wet/dry controls where present; any flat, tinted or repeating areas to rework:\n\n## Landform and mountaintop review\n\n- Battlefield feature and reference hashes/cues: crest and saddle profile, slope breaks and crest-to-foot zoning (or evidenced absence):\n- Isolated silhouette and close pan: what needs work in the render-only form, surface projection/blend, or grounded rock dressing, in that order:\n- Matched low oblique and command original/remaster/restored views; troop contact and route check; correction and accept/rework:\n\n## Sky and weather art direction\n\n- Wide reference hashes/cues: horizon, clouds, light, haze and supported weather; recurring climate vs transient conditions:\n- Authored sky and real phases; retain or retune the rendered look, why, and pinned dependencies if changed:\n- Matched original/candidate/restored at the same phase(s); sky-only and composed squad/command views; transition, horizon, unit readability and reflection check where applicable; accept/rework:\n\n## 3D plant and scenery donors\n\n- Poly Haven model and license, intended scale and zone, and input/output pins (or documented 3D alternative/absence):\n\n## Painted grass zones\n\n- Grass paint zones: id, irregular polygon intent, density and feather, and the reference evidence hash/cue per zone:\n- Full-map turf-to-blade comparison: all visible grass has roots and a far silhouette; list uncovered turf, plant roots on stone or paving, and the correction for each:\n- Separate visual verdicts: accept or rework for grass substrate, blade shape, grass coverage, bare-stone boundaries and tree placement:\n- Keep-clear polygons and the mounted view confirming each erased route, built pad or apron, deployment/exit, water/shoreline and exposed rock:\n- Height apart from density: minimum and maximum blade height in world units, spacing and grade limit:\n- Unit scale control: pinned standing unit, its foot-to-head world height, and the p90ToUnit and maxToUnit ratios:\n- Same roots and cheap far silhouette: seed, one clump through reload and zoom, and the detail/silhouette handover:\n- Mounted clear and rain-gust captures of the same roots (authored cloud drift and weather phase/level), plus original and restored rollback:\n- Render-only confirmation: no TED or simulation edit, no collision, cover, pathing, fog, weather-clock or save change, and no new setting:\n\n## Retained stock scenery materials\n\n- For each retained stock model and material slot: surface type and native 2K Poly Haven donor, or unresolved gap:\n- UV/projection, physical repeat and channel set; source and cooked pins:\n- Close oblique and command views, before/after/restored, and mapping verdict:\n\n${region('Primary approach')}\n${region('Contrasting area / open control')}`;
}
export async function prepare(job, home, capture, refs) {
  const root = path.join(home, 'prep', job.id);
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'run-'));
  const start = performance.now(),
    packet = { kind: 'scouting-only', job: job.id, startedAt: new Date().toISOString(), state: 'blocked', stages: {} };
  const timed = async (key, fn) => {
    const t = performance.now();
    try {
      return await fn();
    } finally {
      packet.stages[key] = +(0.001 * (performance.now() - t)).toFixed(2);
    }
  };
  try {
    const stages = await Promise.allSettled([
      timed('mountedStock', capture),
      timed('references', refs),
      timed('localLibrary', () => swatches(dir))
    ]);
    if (stages[0].status === 'fulfilled') packet.stock = stages[0].value;
    if (stages[1].status === 'fulfilled') packet.references = stages[1].value.paths.board;
    const failures = stages.flatMap((s, i) =>
      s.status === 'rejected' ? [['stock', 'references', 'library'][i] + ': ' + s.reason.message] : []
    );
    if (failures.length) throw Error(failures.join('; '));
    const [folder, reference, library] = stages.map(s => s.value),
      r = read(path.join(folder, 'report.json')),
      slots = draftSlots(job, r);
    packet.stock = folder;
    packet.references = reference.paths.board;
    packet.library = library;
    packet.slots = slots;
    packet.inventory = { props: r.inventory.props, foot: r.inventory.foot, sites: r.inventory.sites };
    if (r.inventory.playSpace) packet.playSpace = prepPlaySurvey(dir, job, r);
    const photos = placeInputs(job, reference, home);
    packet.photoCount = photos.length;
    write(path.join(dir, 'place-candidates.json'), photos);
    write(path.join(dir, 'brief-draft.json'), briefDraft(job, reference.planet?.name || job.planet));
    packet.composition = path.join(dir, 'composition-notes.md');
    fs.writeFileSync(packet.composition, compositionDraft(job));
    const scene = (packet.scene = path.join(dir, 'scene-review.json'));
    const anchor = () => ({ sha256: '', crop: [0, 0, 1, 1], role: '', cue: '', avoid: '', use: 'target', scale: '', authority: '', supports: '', caveat: '', scaleAnchor: '' });
    write(scene, { job: job.id, artDirection: directionDraft(), areas: ['signature', 'open-control'].map(id => ({
      id, title: '', low: '', command: '', anchors: [anchor(), anchor()]
    })) });
    packet.environments = job.environments;
    packet.outskirts = job.outskirtsIntake;
    packet.board = path.join(dir, 'prep.html');
    const fig = (f, title) =>
      `<figure><a href="${url(f)}"><img loading="lazy" src="${url(f)}" alt="${esc(title)}"></a><figcaption>${esc(title)}</figcaption></figure>`;
    const grid = contents => `<section>${contents.join('')}</section>`;
    fs.writeFileSync(
      packet.board,
      `<!doctype html><meta charset="utf-8"><title>Scout · ${esc(job.file)}</title><style>body{font:16px system-ui;margin:24px;color:#eee;background:#242628}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:12px}figure{margin:0}img{width:100%;max-height:260px;object-fit:contain}a{color:#afe0fd}td,th{padding:3px 12px;text-align:left}small{color:#ddd}</style><h1>${esc(job.file)} · scout</h1><p>${link(packet.references, 'Inspect location references')} · ${link(path.join(dir, 'packet.json'), 'Slot worksheet, source hashes and timing')} · ${link(path.join(folder, 'report.json'), 'Fresh mounted stock receipt')}</p><p>Candidate sources, no chosen families or release approval. Inspect the places and compare the grain at physical scale before choosing any cook.</p>` +
        grid(
          Object.keys(r.views)
            .map(v => fig(path.join(folder, v + '-original.png'), v))
            .concat(fig(path.join(folder, 'painted-sources.png'), 'Drawn original diffuse, indexed by TED slot'))
        ) +
        (packet.playSpace ? `<h2>Play-space survey</h2><p>${link(packet.playSpace.board, 'Top-down stock overlay')} · ${link(packet.playSpace.review, 'Editable survey notes and risk decisions')}. Review the markers alongside the actual stock shots; measured slots and proposed routes are different kinds of evidence.</p>` : '') +
        `<h2>Landscape composition</h2><p>${link(packet.composition, 'Two-area composition worksheet')} · ${link(scene, 'Scene reference plan (draft)')} · ${link(compositionStudy, 'SWTOR environment study')}. Mark the landmark and open route. Use the references to set material coverage, foliage density, landform and sky/weather targets before choosing assets.</p>` +
        `<h2>Drawn slots</h2><table><tr><th>Slot</th><th>Original diffuse / bump</th><th>Vertices</th><th>Grade p10 / median / p90</th><th>TED tilt (rad)</th></tr>${slots.map(s => `<tr><td>${s.slot}</td><td>${esc(s.texture)} / ${esc(s.bump || '—')}</td><td>${s.vertices}</td><td>${s.grade?.map(n => n.toFixed(2)).join(' / ') || 'not painted'}</td><td>${Number(s.tilt || 0).toFixed(2)}</td></tr>`).join('')}</table><p>Grade is rise/run, not an inferred art role. Actual construction requires a receipt.</p>` +
        `<h2>Props and authored skies</h2><p>${r.inventory.props.map(p => `${p.count} × ${esc(p.model)} @ ${esc(p.example.join(', '))}`).join(' · ')}</p><p>${job.environments.map(e => esc(`${e.name}: ${e.weather || 'no weather scenario'}`)).join(' · ')}</p>` +
        `<h2>Location research</h2><p>${link(path.join(dir, 'place-candidates.json'), 'Source URLs, verified hashes and local files')} · ${link(path.join(dir, 'brief-draft.json'), 'Empty brief with authored skies')}. Inspect suitable places individually. Earth analogues describe physical conditions, not fictional architecture.</p>` +
        grid(photos.map((p, i) => fig(p.localFile, `${i + 1}. ${p.type} · ${new URL(p.page).pathname}`))) +
        `<h2>Available flat scans</h2>` +
        grid(library.images.map(d => fig(path.join(dir, d.image), `${d.asset} · ${d.tileMeters} m · ${d.pack}/${d.id}`))) +
        `<p>${esc(library.misses.map(x => `${x.key}: ${x.reason}`).join('; '))}</p>`
    );
    packet.state = 'needs-inspection';
    return packet;
  } catch (e) {
    packet.reason = e.message;
    throw Error(`${e.message} (packet: ${dir})`, { cause: e });
  } finally {
    packet.seconds = +(0.001 * (performance.now() - start)).toFixed(2);
    write(path.join(dir, 'packet.json'), packet);
  }
}
