// A decision is a reviewer's material note, not permission to apply a map overhaul.
import fs from 'node:fs';
import path from 'node:path';
import { fingerprint } from './survey.mjs';
import { hashBytes, hashJson, readJson } from './release-review.mjs';

export function sceneChoice(report, review) {
  if (report.kind !== 'scene-experiment' || report.comparison?.state !== 'matched' || report.comparison.subset ||
      !report.experiment?.alternative || report.look?.views?.length !== 4)
    throw Error('A scene decision needs a matched full two-area experiment');
  const treatments = ['bound', report.experiment.alternative.id];
  if (!treatments.includes(review?.selected) || !treatments.includes(review.rejected) || review.selected === review.rejected)
    throw Error('Select and reject different treatments');
  for (const key of ['reason', 'stockWin', 'reopen']) {
    if (typeof review[key] !== 'string' || review[key].trim().length < 16 || review[key].length > 1000)
      throw Error('Give a visible reason, stock win and condition to reopen');
  }
  return {kind:'scene-choice',state:'iteration-only',job:report.job,stamp:report.experiment.stamp,experiment:hashJson(report),
    selected:review.selected,rejected:review.rejected,reason:review.reason.trim(),stockWin:review.stockWin.trim(),reopen:review.reopen.trim()};
}
export function recordSceneChoice(reportFile, reviewFile) {
  const report = readJson(reportFile), review = readJson(reviewFile), result = sceneChoice(report, review);
  const dir = path.dirname(path.resolve(reportFile));
  for (const view of report.look.views) {
    if (!/^[a-z][a-z0-9-]{1,47}$/.test(view)) throw Error('Invalid experiment camera');
    for (const state of ['original', 'remaster', 'alternative', 'restored']) {
      const f = `${view}-${state}.png`;
      if (hashBytes(fs.readFileSync(path.join(dir, f))) !== report.look.imageHashes?.[f]) throw Error('Changed experiment capture: ' + f);
    }
  }
  const file = path.join(dir, `scene-choice-${hashJson(result).slice(0,16)}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n', {flag:'wx'});
  return file;
}

export function learn(job, report, decision, note) {
  if (
    fingerprint(job.identity) !== job.id ||
    report.job !== job.id ||
    report.state !== 'trial-needs-visual-review' ||
    report.errors?.length ||
    !['webgl', 'webgpu'].includes(report.backend)
  )
    throw Error('Needs a successful mounted trial for this exact job');
  if (!['candidate', 'avoid'].includes(decision) || typeof note !== 'string' || note.trim().length < 16 || note.length > 1000)
    throw Error('Give candidate/avoid and a specific visual reason');
  const pin = report.donorPin,
    slot = report.trial?.slot,
    s = job.identity.slots.find(row => row[0] === slot);
  if (
    !s ||
    !s[2] ||
    !pin ||
    pin.id !== report.trial.donor ||
    !report.activeSlots.includes(slot) ||
    report.unreadable.includes(slot) ||
    report.views.surface?.trial <= 32 ||
    !Number.isFinite(report.views.surface?.trial)
  )
    throw Error('Missing visible source/donor evidence');
  for (const v of ['surface', 'squad', 'command'])
    if (!Number.isInteger(report.views[v]?.restored) || report.views[v].restored > 32) throw Error('Missing matched rollback');
  return {
    format: 1,
    pair: `${s[2]}:${s[4] || '-'}`,
    decision,
    donor: pin,
    reason: note.trim(),
    example: {
      job: job.id,
      path: job.identity.path,
      edition: job.identity.edition,
      order: job.identity.order,
      slot,
      backend: report.backend,
      environment: report.environment,
      revision: report.revision
    }
  };
}
export function annotate(job, notes, pins) {
  for (const s of job.slots) {
    const source = job.identity.slots.find(row=>row[0]===s.index);
    const pair = source?.[2] && (!source[3] || source[4]) ? `${source[2]}:${source[4]||'-'}` : null;
    s.reviews = notes
      .filter(
        n =>
          pair && s.pair===pair && n.pair===pair &&
          n.example?.edition===job.identity.edition &&
          JSON.stringify(n.example.order)===JSON.stringify(job.identity.order) &&
          (n.example.job===job.id ? n.example.slot===s.index : n.decision==='candidate') &&
          pins.some(
            p =>
              p.id === n.donor.id &&
              p.colorHash === n.donor.colorHash &&
              p.surfaceHash === n.donor.surfaceHash &&
              p.tileMeters === n.donor.tileMeters
          )
      )
      .map(n => n.example.job===job.id
        ? { decision:n.decision, donor:n.donor.id, reason:n.reason, example:n.example.job }
        : { state:'research-only', donor:n.donor.id, example:n.example.job });
  }
  return job;
}
