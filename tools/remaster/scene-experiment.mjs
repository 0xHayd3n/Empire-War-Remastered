// Local, opt-in comparison. An experimental image is never release evidence.
const fields = ['mount', 'backend', 'tier', 'sky', 'phase', 'time', 'units', 'camera'];
const note = (value, min = 12) => typeof value === 'string' && value.trim().length >= min && value.length <= 400;

export function matchExperimentFrames(a, b) {
  const different = fields.filter(k => a?.[k] == null || b?.[k] == null || JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return { state: different.length ? 'unmatched' : 'matched', fields: different };
}

export function validateExperiment(plan, job, recipe, scene) {
  if (!plan || plan.job !== job.id || typeof plan.stamp !== 'string' || plan.stamp !== recipe.stamp)
    throw Error('Scene experiment needs this exact job and binding');
  const v = plan.alternative, channels = recipe.composition?.channels || [];
  if (!note(plan.question) || !v || !/^[a-z][a-z0-9-]{2,24}$/.test(v.id) || ['bound', 'stock', 'restored'].includes(v.id) ||
      !note(v.label, 3) || v.label.length > 40 || !note(v.notes)) throw Error('Name one art question and one distinct alternative');
  if (!Array.isArray(v.from) || !v.from.length || v.from.length > 3 || new Set(v.from).size !== v.from.length || v.from.includes(v.to) ||
      [...v.from, v.to].some(n => !Number.isInteger(n) || !channels.includes(n) || recipe.slots[n]?.use !== 'natural'))
    throw Error('Use distinct bound natural material channels');
  if (v.profile !== undefined && v.profile !== 'rooted-shoulder') throw Error('Unknown experiment profile');
  const r = v.rect, width = r?.[2] - r?.[0], height = r?.[3] - r?.[1];
  if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite) || r[0] < 0 || r[1] < 0 ||
      !Number.isFinite(job.width) || !Number.isFinite(job.height) || r[2] > (job.width-1)*20 || r[3] > (job.height-1)*20 ||
      width < 80 || height < 80 || width > 1200 || height > 1200 || !(v.share >= .15 && v.share <= 1))
    throw Error('Alternative needs a bounded rectangle and a material share between 0.15 and 1');
  if (v.profile === 'rooted-shoulder') {
    const approach = recipe.composition?.approach, scope = approach?.rect;
    if (job.file !== '_MP_LAND_DANTOOINE.TED' || !recipe.detail?.grassPaint ||
        !(approach?.trail?.length >= 2) || !(approach?.halfWidth > 0) || !scope ||
        r[0] < scope[0] || r[1] < scope[1] || r[2] > scope[2] || r[3] > scope[3] ||
        v.from.length !== 1 || v.from[0] !== 24 || v.to !== 14)
      throw Error('Rooted shoulder needs the bound Dantooine approach, loam and worn trail');
  }
  return {
    job: job.id, stamp: recipe.stamp, question: plan.question.trim(),
    areas: scene.areas.map(a => ({ id: a.id, views: [a.low, a.command] })),
    alternative: { id: v.id, label: v.label.trim(), notes: v.notes.trim(), rect: r.slice(), from: v.from.slice(), to: v.to, share: v.share, ...(v.profile ? { profile: v.profile } : {}) }
  };
}
