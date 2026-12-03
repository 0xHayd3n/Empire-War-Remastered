// Production-byte check. UV origin is the first row of the uploaded DDS, not the DCC viewport.
import fs from 'node:fs';
import { parseDDS } from '../../public/js/dds.js';
import { decodeDXT } from '../../public/js/ddsdecode.js';
export function normalHeightAgreement(color, surface, size = 256) {
  function plane(bytes) {
    const d = parseDDS(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
      m = d.mipmaps.find(m => m.width === size && m.height === size);
    if (!m) throw Error('Missing registration mip');
    return decodeDXT(m.data, size, size, 5);
  }
  const h = plane(color),
    n = plane(surface),
    m = size - 1,
    at = (x, y) => h[4 * ((y & m) * size + (x & m)) + 3];
  const xy = [0, 0],
    xx = [0, 0],
    yy = [0, 0];
  let heightLo = 255,
    heightHi = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = at(x, y);
      heightLo = Math.min(v, heightLo);
      heightHi = Math.max(v, heightHi);
      for (let k = 0; k < 2; k++) {
        const slope = k ? at(x, y - 1) - at(x, y + 1) : at(x - 1, y) - at(x + 1, y),
          normal = n[(y * size + x) * 4 + k] - 127.5;
        xy[k] += slope * normal;
        xx[k] += slope * slope;
        yy[k] += normal * normal;
      }
    }
  return { heightSpan: heightHi - heightLo, normalCorrelation: xy.map((s, k) => s / Math.max(1, Math.sqrt(xx[k] * yy[k]))) };
}
// TED surface mode, not a planet-name heuristic. Lava and ice use other optics.
export function shoreBranch(mode) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 3) throw Error('Unknown mounted water mode');
  return ['dry','liquid','lava','ice'][mode];
}
export function checkShorePair({sheet,bed,restored}) {
  for (const k of ['camera','guard','level','phase','hud']) {
    if (sheet?.[k]===undefined || JSON.stringify(sheet[k])!==JSON.stringify(bed?.[k]) || JSON.stringify(sheet[k])!==JSON.stringify(restored?.[k]))
      throw Error('Unmatched shore '+k);
  }
  if (sheet.hud!==true || sheet.visible!==true || bed.visible!==false || restored.visible!==true || !Number.isFinite(sheet.level))
    throw Error('Missing liquid on/off/restored evidence');
}
export function shoreLeads({changed,tested,mirror,bands,seam}) {
  const findings=[];
  const add=(code,note)=>findings.push({code,note});
  if(seam?.bed)add('seam-in-bed','Inspect the discontinuity on the bed before changing the water optics.');
  else if(seam?.sheet)add('seam-with-sheet','Inspect the sheet and mirror response at the marked seam.');
  if(tested?.['dry-bank']>=12&&changed?.['dry-bank']/tested['dry-bank']>.20)add('dry-bank-change','Check the projected dry-bank witnesses for overlap, near geometry, or a water spill.');
  if(['bed','shallows','wet-band','dry-bank'].some(k=>!(bands?.[k]>0)))add('shore-band-missing','One or more classes were not witnessed by the sampled bank.');
  if(mirror?.hidden>0)add('false-mirror','A reflection pass submitted while the sheet was hidden.');
  else if(!(mirror?.shown>0))add('mirror-not-observed','No mirror pass was observed; cannot judge reflection alignment.');
  return findings;
}
export function auditDonors(rows) {
  const out = {};
  for (const row of rows) {
    const mats = ['color', 'surface'].map(k =>
      fs.readFileSync(new URL(`../../public/art/${row.pack || 'endor-terrain'}/${row.id}-${k}.dds`, import.meta.url))
    );
    const r = (out[row.id] = normalHeightAgreement(...mats));
    if (r.heightSpan < 2 || Math.min(...r.normalCorrelation) < -0.12)
      throw Error(`Invalid height/normal registration: ${row.id} ${JSON.stringify(r)}`);
  }
  return out;
}
