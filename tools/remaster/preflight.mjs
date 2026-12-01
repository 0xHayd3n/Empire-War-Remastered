// Read-only intake preflight over the artifacts `plan` and `prep` already print. No mount,
// capture, cook or write: every finding names the record that is wrong, and coverage names what
// this run could not inspect so a cleared cache never reads as a passing check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fingerprint, pairId } from './survey.mjs';

const hex = id => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id);
const painted = slot => Number.isSafeInteger(slot?.vertices) && slot.vertices > 0;
// TED holes, an empty art name and the 255 padding cell mean "nothing authored here". They are
// editor sentinels, not missing files, so they are counted as coverage instead of findings.
const sentinelSlot = n => n === -1 || n === 255;
const clip = (s, n = 220) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
// TED layer names are byte strings. Show an unprintable name with its original bytes so a
// corrupted stock reference can be recognised rather than read as a missing donor.
const artLabel = art => {
  const name = art?.name ?? '(none)';
  return [...name].some(c => c.charCodeAt(0) > 126)
    ? `${JSON.stringify(name)} (bytes ${Buffer.from(name, 'latin1').toString('hex')})`
    : JSON.stringify(name);
};
const readJson = file => {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) {
    return { error: e.code === 'ENOENT' ? 'not found' : e.message };
  }
};

/**
 * Check the printed plan, the job records it names and an optional prep packet against the same
 * schemas that produced them. Repeated art across slots and sentinel slot values are coverage,
 * never duplicates. Throws only when an input the check depends on cannot be read.
 */
export function preflight({ plan: planFile = null, packet: packetFile = null, job: jobId = null, home } = {}) {
  if (!planFile && !packetFile && !jobId) throw Error('Give --plan <printed-plan.json>, --job <id> or --packet <prep/packet.json>');
  if (jobId && !hex(jobId)) throw Error('--job needs the 64-hex id printed by plan');
  const cache = path.resolve(home ?? path.join(os.tmpdir(), 'universal-map-remaster-v1')),
    findings = [],
    coverage = [],
    notes = [],
    aliases = [],
    multiscope = [],
    pairsOf = new Map(),
    queueRows = [],
    summary = {
      scopes: 0,
      jobs: 0,
      slots: 0,
      paintedSlots: 0,
      holeSlots: 0,
      emptySlots: 0,
      unresolvedSlots: 0,
      queueRows: 0,
      errors: 0,
      warnings: 0
    },
    fail = (severity, code, where, message) => findings.push({ severity, code, where, message }),
    error = (code, where, message) => fail('error', code, where, message),
    warn = (code, where, message) => fail('warning', code, where, message);

  // Declared job ids and the scope that selected each one. A job listed by two scopes is a
  // legitimate second mount of the same record; only a repeat inside one scope is a duplicate.
  const planIds = new Set(),
    scopeOf = new Map(),
    wanted = new Map(),
    want = (id, where) => {
      if (!wanted.has(id)) wanted.set(id, []);
      wanted.get(id).push(where);
    };

  if (planFile) {
    const file = path.resolve(planFile),
      plan = readJson(file);
    if (plan.error) throw Error(`Plan report unreadable (${planFile}): ${plan.error}`);
    if (!Array.isArray(plan.value?.scopes) || !Array.isArray(plan.value.queue))
      throw Error(`Not a plan report: ${planFile} must have scopes and a queue`);
    summary.scopes = plan.value.scopes.length;
    for (const [i, entry] of plan.value.scopes.entries()) {
      const key = entry?.scope?.key ?? `scopes[${i}]`,
        seen = new Map();
      if (!Array.isArray(entry?.jobs)) {
        warn('plan.scope-no-jobs', key, 'scope row has no job ids; run plan (not catalog) to get an intake queue');
        continue;
      }
      for (const [n, id] of entry.jobs.entries()) {
        if (!hex(id)) {
          error('plan.job-id', key, `jobs[${n}] is not a 64-hex job id: ${clip(JSON.stringify(id), 80)}`);
          continue;
        }
        if (seen.has(id)) {
          error('plan.duplicate-job', key, `job ${id} is listed at jobs[${seen.get(id)}] and jobs[${n}]; one row per selected map`);
          continue;
        }
        seen.set(id, n);
        planIds.add(id);
        if (!scopeOf.has(id)) scopeOf.set(id, new Set());
        scopeOf.get(id).add(key);
        want(id, key);
      }
    }
    const rows = plan.value.queue,
      pairs = new Map();
    summary.queueRows = rows.length;
    queueRows.push(...rows);
    for (const [i, row] of rows.entries()) {
      const where = `queue[${i}]`;
      if (typeof row?.pair !== 'string' || !row.pair) error('plan.queue-pair', where, 'row has no source pair');
      else if (pairs.has(row.pair)) error('plan.duplicate-pair', where, `source pair ${row.pair} repeats queue[${pairs.get(row.pair)}]`);
      else pairs.set(row.pair, i);
      const seen = new Set();
      for (const id of Array.isArray(row?.jobs) ? row.jobs : []) {
        if (seen.has(id)) {
          error('plan.duplicate-job', where, `queue row names job ${id} twice`);
          continue;
        }
        seen.add(id);
        if (!planIds.has(id)) error('plan.queue-unknown-job', where, `queue row names job ${id}, which no scope selected`);
      }
      if (row?.sample !== undefined && !planIds.has(row.sample))
        error('plan.queue-unknown-job', where, `sample job ${row.sample} is not selected by any scope`);
    }
    for (const [i, f] of (Array.isArray(plan.value.failures) ? plan.value.failures : []).entries())
      warn(
        'plan.failure',
        `failures[${i}]`,
        `${f?.scope ?? f?.path ?? 'scope'} could not be planned: ${clip(f?.error ?? 'no reason recorded')}`
      );
    coverage.push({
      status: 'checked',
      input: file,
      detail: `${summary.scopes} scopes, ${planIds.size} declared jobs, ${summary.queueRows} queue rows`
    });
  }

  let packet = null,
    packetPath = null;
  if (packetFile) {
    packetPath = path.resolve(packetFile);
    const r = readJson(packetPath);
    if (r.error) throw Error(`Prep packet unreadable (${packetFile}): ${r.error}`);
    packet = r.value;
    if (packet?.kind !== 'scouting-only') throw Error(`Not a prep packet: ${packetFile}`);
    if (jobId && jobId !== packet.job) error('packet.job-mismatch', 'packet', `packet names ${packet.job}, not requested job ${jobId}`);
    if (!hex(packet.job)) error('packet.job', 'packet', `packet has no 64-hex job id: ${clip(JSON.stringify(packet.job), 80)}`);
    else {
      want(packet.job, 'packet');
      if (planFile && !planIds.has(packet.job))
        error('packet.job-unknown', 'packet', `packet was scouted for job ${packet.job}, which this plan does not select`);
    }
    if (packet.state === 'blocked' || packet.reason)
      error('packet.blocked', 'packet', `prep packet is blocked: ${clip(packet.reason ?? 'no reason recorded')}`);
    else if (packet.state !== 'needs-inspection')
      warn('packet.state', 'packet', `state ${JSON.stringify(packet.state)} is not needs-inspection`);
  }
  if (jobId) want(jobId, 'requested job');

  const dirs = [];
  if (planFile) dirs.push(path.join(path.dirname(path.resolve(planFile)), 'jobs'));
  dirs.push(path.join(cache, 'jobs'));
  const usable = [...new Set(dirs)].filter(d => fs.existsSync(d) && fs.statSync(d).isDirectory());
  if (!usable.length && wanted.size)
    throw Error(
      `Job records unavailable: no jobs/ directory beside the plan or in ${path.join(cache, 'jobs')}. Re-run plan, or pass --home with the cache that produced it.`
    );

  const jobs = new Map(),
    readFrom = new Set();
  for (const [id, places] of wanted) {
    const where = places.join(', '),
      file = usable.map(d => path.join(d, id + '.json')).find(f => fs.existsSync(f));
    if (!file) {
      error('job.missing', where, `job ${id} is named by the plan/packet, but no record exists in ${usable.join(' or ')}`);
      continue;
    }
    const r = readJson(file);
    if (r.error) {
      error('job.unreadable', where, `${file}: ${r.error}`);
      continue;
    }
    if (!r.value?.identity || !Array.isArray(r.value.slots)) {
      error('job.invalid', where, `${file}: missing identity or slot records`);
      continue;
    }
    jobs.set(id, r.value);
    readFrom.add(path.dirname(file));
    checkJob(r.value, id, places);
  }
  summary.jobs = jobs.size;
  // `batch` reads a row's sample job for the slot; a row whose job does not carry that pair is
  // a stale receipt, not a material decision.
  for (const [i, row] of queueRows.entries()) {
    if (typeof row?.pair !== 'string' || !row.pair) continue;
    for (const id of new Set([...(Array.isArray(row.jobs) ? row.jobs : []), ...(row.sample ? [row.sample] : [])])) {
      if (pairsOf.has(id) && !pairsOf.get(id).has(row.pair))
        warn('plan.queue-pair-mismatch', `queue[${i}]`, `job ${id.slice(0, 12)}… does not carry the row's source pair`);
    }
  }
  if (aliases.length === 1) notes.push(aliases[0]);
  else if (aliases.length > 1)
    notes.push(`${aliases.length} job records reuse diffuse sources across slots; repeated art is an alias, not a duplicate id`);
  if (multiscope.length === 1) notes.push(`${multiscope[0]}; that is one record mounted twice, not a duplicate`);
  else if (multiscope.length > 1)
    notes.push(`${multiscope.length} job records are selected by more than one scope; that is one record mounted twice, not a duplicate`);

  function checkJob(job, id, places) {
    const tag = id.slice(0, 12) + '…',
      where = `${places.join(', ')} job ${tag}`;
    if (job.id !== id) error('job.id', where, `record holds id ${clip(JSON.stringify(job.id), 80)}, plan expects ${id}`);
    if (!job.identity || !hex(job.id) || fingerprint(job.identity) !== job.id)
      error('job.identity', where, 'identity pins no longer hash to the job id (record edited or stale)');
    const slots = Array.isArray(job.slots) ? job.slots : [],
      pins = Array.isArray(job.identity?.slots) ? job.identity.slots : [];
    if (!slots.length) warn('job.slots', where, 'record has no slot records');
    if (pins.length !== slots.length) error('job.slots', where, `job.slots has ${slots.length} records, identity.slots has ${pins.length}`);
    const indexes = new Map(),
      artUses = new Map(),
      unnamed = [];
    for (const [i, slot] of slots.entries()) {
      summary.slots++;
      const n = slot?.index,
        at = `slot ${n ?? i}`;
      if (sentinelSlot(n)) {
        notes.push(`${tag} ${at}: editor sentinel slot skipped (no authored material expected)`);
        continue;
      }
      if (!Number.isInteger(n) || n < 0) {
        error('job.slot.index', where, `slots[${i}] has an invalid index`);
        continue;
      }
      if (indexes.has(n)) error('job.duplicate-slot-index', where, `${at} repeats slots[${indexes.get(n)}]`);
      else indexes.set(n, i);
      const pin = pins[i];
      const expected = [n, slot.texture?.key ?? null, slot.texture?.hash ?? null, slot.bump?.key ?? null, slot.bump?.hash ?? null];
      if (!Array.isArray(pin) || pin.length !== 5 || pin.some((v, k) => v !== expected[k]))
        error('job.slot.identity-mismatch', where, `${at}: slot record and identity pins disagree`);
      if (slot.hole) {
        summary.holeSlots++;
        continue;
      }
      const used = painted(slot);
      if (used) summary.paintedSlots++;
      // An unpainted editor slot with no art is an unused slot, not a broken reference: `prep`
      // reports it undecided and the research worksheet may leave it blank.
      if (!used && !slot.texture && !slot.bump) summary.emptySlots++;
      for (const [role, art] of [
        ['diffuse', slot.texture],
        ['bump', slot.bump]
      ]) {
        if (typeof art?.name === 'string' && !art.name.trim()) continue;
        if (!art) {
          // A painted layer with no art name is unresolved paint, not a missing file: the
          // renderer borrows a neighbouring named slot and the job carries no donor pair.
          if (role === 'diffuse' && used) unnamed.push(n);
          continue;
        }
        if (!art.hash)
          fail(
            used ? 'error' : 'warning',
            'job.slot.missing-asset',
            where,
            `${at}: ${role} ${artLabel(art)} is not mounted (${art.key ?? 'no virtual path'}); ${used ? 'the slot is drawn' : 'the slot is unpainted but paintable'}`
          );
      }
      if (slot.texture?.hash) artUses.set(slot.texture.hash, (artUses.get(slot.texture.hash) ?? 0) + 1);
      const expectedPair = pairId(slot.texture, slot.bump);
      if ((slot.pair ?? null) !== expectedPair)
        error('job.slot.pair-mismatch', where, `${at}: pair ${slot.pair ?? 'null'} should be ${expectedPair ?? 'null'} for these hashes`);
    }
    if (unnamed.length) {
      summary.unresolvedSlots += unnamed.length;
      const listed = unnamed.slice(0, 8).join(', ') + (unnamed.length > 8 ? '…' : '');
      warn(
        'job.slot.unnamed-paint',
        where,
        `${unnamed.length} painted slot(s) name no diffuse (${listed}); the renderer borrows a neighbouring named slot, so no donor pair can be bound for them`
      );
    }
    pairsOf.set(id, new Set(slots.filter(s => painted(s) && !s.hole && s.pair).map(s => s.pair)));
    const reused = [...artUses.values()].filter(n => n > 1);
    if (reused.length)
      aliases.push(
        `${tag}: ${reused.reduce((a, b) => a + b, 0)} slots reuse ${reused.length} diffuse source(s); repeated art across slots is an alias, not a duplicate id`
      );
    const scopes = scopeOf.get(id);
    if (scopes?.size > 1) multiscope.push(`${tag}: selected by ${scopes.size} scopes (${[...scopes].join(', ')})`);
    if (scopes && job.scope?.key && !scopes.has(job.scope.key))
      error('job.scope-mismatch', where, `job scope ${job.scope.key} is not the scope that selected it (${[...scopes].join(', ')})`);
    if (
      job.scope &&
      job.identity &&
      (job.scope.edition !== job.identity.edition || JSON.stringify(job.scope.order ?? []) !== JSON.stringify(job.identity.order ?? []))
    )
      error('job.scope-mismatch', where, 'job scope edition/order and identity pins disagree (record edited or stale)');
  }

  if (packet) {
    const job = hex(packet.job) ? jobs.get(packet.job) : null,
      list = Array.isArray(packet.slots) ? packet.slots : [],
      seen = new Map(),
      dir = path.dirname(packetPath),
      missing = [];
    if (!list.length) warn('packet.slots', 'packet', 'packet has no slot worksheet');
    for (const [i, ps] of list.entries()) {
      const n = ps?.slot;
      if (sentinelSlot(n)) {
        notes.push(`packet slots[${i}]: editor sentinel slot skipped`);
        continue;
      }
      if (!Number.isInteger(n) || n < 0) {
        error('packet.slot.index', 'packet', `slots[${i}] has an invalid index`);
        continue;
      }
      if (seen.has(n)) {
        error('packet.duplicate-slot', 'packet', `slot ${n} repeats slots[${seen.get(n)}]`);
        continue;
      }
      seen.set(n, i);
      const slot = job?.slots?.find(s => s?.index === n);
      if (!slot) {
        error('packet.unknown-slot', 'packet', `slot ${n} is not in job ${packet.job}`);
        continue;
      }
      const expected = {
          texture: slot.texture?.name ?? null,
          vertices: slot.vertices ?? null,
          diffuseHash: slot.texture?.hash ?? null,
          bumpHash: slot.bump?.hash ?? null
        },
        actual = {
          texture: ps.texture ?? null,
          vertices: ps.vertices ?? null,
          diffuseHash: ps.diffuseHash ?? null,
          bumpHash: ps.bumpHash ?? null
        },
        differ = Object.keys(expected).filter(k => actual[k] !== expected[k]);
      if (differ.length)
        error('packet.slot-mismatch', 'packet', `slot ${n}: ${differ.join(', ')} differ from the job record (stale worksheet?)`);
    }
    if (job)
      for (const slot of job.slots ?? [])
        if (slot && !slot.hole && painted(slot) && !seen.has(slot.index))
          warn(
            'packet.slot-unlisted',
            'packet',
            `slot ${slot.index} is painted in the TED but absent from the worksheet; confirm the fresh capture drew it`
          );
    const refs = [
      ['packet board', packet.board],
      ['stock capture receipt', typeof packet.stock === 'string' && packet.stock ? path.join(packet.stock, 'report.json') : null],
      ['reference board', packet.references],
      ['scene reference plan', packet.scene],
      ['top-down play-space board', packet.playSpace?.board],
      ['play-space review', packet.playSpace?.review]
    ];
    for (const [i, img] of (Array.isArray(packet.library?.images) ? packet.library.images : []).entries())
      refs.push([`library image ${img?.image ?? i}`, typeof img?.image === 'string' ? path.join(dir, img.image) : null]);
    for (const [what, p] of refs) {
      if (typeof p !== 'string' || !p) continue;
      if (!fs.existsSync(path.isAbsolute(p) ? p : path.join(dir, p))) missing.push(`${what} (${p})`);
    }
    if (missing.length) {
      warn(
        'packet.path-missing',
        'packet',
        `${missing.length} referenced private file(s) are no longer on disk; re-run prep if they are still needed: ${clip(missing.join('; '))}`
      );
      coverage.push({ status: 'unavailable', input: 'packet evidence', detail: `${missing.length} referenced private file(s) absent` });
    }
    coverage.push({ status: 'checked', input: packetPath, detail: `${list.length} worksheet slots, ${seen.size} distinct` });
  }

  coverage.push({
    status: 'checked',
    input: 'job records',
    detail: `${summary.jobs} read from ${[...readFrom].join(' or ') || 'none'}; ${summary.slots} slots: ${summary.paintedSlots} painted, ${summary.holeSlots} hole, ${summary.emptySlots} empty, ${summary.unresolvedSlots} unnamed paint`
  });
  if (!planFile)
    coverage.push({
      status: 'skipped',
      input: 'plan',
      detail: 'no --plan given; queue, scope and declared-job references were not checked'
    });
  if (!packet)
    coverage.push({
      status: 'skipped',
      input: 'packet',
      detail: 'no --packet given; worksheet slot hashes and private evidence files were not checked'
    });
  coverage.push({
    status: 'skipped',
    input: 'live mount and placed objects',
    detail: 'checked persisted terrain pins and record IDs only; no asset bytes, object IDs or gameplay inspected'
  });
  summary.errors = findings.filter(f => f.severity === 'error').length;
  summary.warnings = findings.length - summary.errors;
  return {
    ok: summary.errors === 0,
    inputs: { plan: planFile ? path.resolve(planFile) : null, packet: packetPath, job: jobId ?? packet?.job ?? null },
    summary,
    findings,
    coverage,
    notes
  };
}

export function formatReport(r) {
  const errors = r.findings.filter(f => f.severity === 'error'),
    warnings = r.findings.filter(f => f.severity !== 'error'),
    lines = ['Map remaster preflight (read-only)', ''];
  lines.push(`inputs    plan ${r.inputs.plan ?? '—'} · packet ${r.inputs.packet ?? '—'} · job ${r.inputs.job ?? '—'}`);
  lines.push(
    `read      ${r.summary.scopes} scopes · ${r.summary.jobs} jobs · ${r.summary.slots} slots (${r.summary.paintedSlots} painted, ${r.summary.holeSlots} hole, ${r.summary.emptySlots} empty, ${r.summary.unresolvedSlots} unnamed paint) · ${r.summary.queueRows} queue rows`
  );
  lines.push('', `findings  ${r.findings.length} (${errors.length} blocking, ${warnings.length} advisory)`);
  if (!r.findings.length) lines.push('  none');
  for (const f of [...errors, ...warnings])
    lines.push(`  ${f.severity === 'error' ? 'error  ' : 'warning'}  ${f.code}  [${f.where}] ${f.message}`);
  if (r.coverage.length) {
    lines.push('', 'coverage');
    for (const c of r.coverage) lines.push(`  ${c.status.padEnd(10)} ${c.input}: ${c.detail}`);
  }
  if (r.notes.length) {
    lines.push('', 'notes');
    for (const n of r.notes) lines.push('  ' + n);
  }
  lines.push(
    '',
    errors.length
      ? `FAILED — ${errors.length} blocking finding(s); fix, re-plan or exclude those jobs before scouting.`
      : warnings.length
        ? 'PASSED with advisories — no blocking finding.'
        : 'PASSED — no blocking finding and no advisory.',
    'Exit 0 clean or warnings only · 1 blocking findings · 2 unreadable input.'
  );
  return lines.join('\n');
}

export const preflightExit = r => (r.summary.errors ? 1 : 0);
