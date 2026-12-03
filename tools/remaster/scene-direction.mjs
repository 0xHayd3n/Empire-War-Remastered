// Art decisions belong to the scene plan; image identities and sources still belong to the place brief.
export const topics = ['landform', 'foliage', 'materials', 'atmosphere', 'transition'];
const scales = ['wide', 'mid', 'close'];
const uses = ['target', 'counterpoint', 'negative'];
const authorities = ['local-setting', 'physical-analogue', 'composition-analogue'];
const fields = ['identity', 'setting', 'climateRange', 'adaptationBudget', 'stopRule', 'tradeoff'];
const lists = ['keep', 'avoid', 'contrasts', 'openQuestions'];

export function directionDraft() {
  return {
    ...Object.fromEntries(fields.map(key => [key, ''])),
    ...Object.fromEntries(lists.map(key => [key, []])),
    cues: ['signature', 'signature', 'open-control'].map(area => ({
      id: '', area, cameras: [], topic: '', evidence: [], confidence: '', treatment: '', inference: '', decision: '', check: ''
    }))
  };
}

function text(value, key) {
  if (typeof value !== 'string' || value.trim().length < 8 || value.trim().length > 400)
    throw Error(`${key} needs a short concrete note`);
  return value.trim();
}

function choice(value, values, label) {
  if (!values.includes(value)) throw Error(`${label} must be ${values.join(', ')}`);
  return value;
}

export function anchorDirection(a, area) {
  const label = `${area} ${a.role} anchor`;
  return {
    use: choice(a.use, uses, `${label} use`),
    scale: choice(a.scale, scales, `${label} scale`),
    authority: choice(a.authority, authorities, `${label} authority`),
    supports: choice(a.supports, topics, `${label} feature`),
    caveat: text(a.caveat, `${label} capture caveat`),
    ...(a.scaleAnchor ? { scaleAnchor: text(a.scaleAnchor, `${label} scale witness`) } : {})
  };
}

export function validateArtDirection(data, areas) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.cues) || data.cues.length !== 3)
    throw Error('Art direction needs exactly three defining cues');
  const out = Object.fromEntries(fields.map(k => [k, text(data[k], k)]));
  for (const k of lists) {
    if (!Array.isArray(data[k]) || data[k].length > 10 || (k !== 'openQuestions' && !data[k].length))
      throw Error(`${k} needs a short list${k === 'openQuestions' ? ' (or an empty array)' : ''}`);
    out[k] = data[k].map(note => text(note, k));
  }
  const ids = new Set();
  out.cues = data.cues.map(row => {
    const id = row?.id;
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,35}$/.test(id) || ids.has(id)) throw Error('Defining cues need distinct lowercase ids');
    ids.add(id);
    const area = areas.find(a => a.id === row.area);
    if (!area || !Array.isArray(row.cameras) || !row.cameras.length || new Set(row.cameras).size !== row.cameras.length ||
        row.cameras.some(v => ![area.low, area.command].includes(v)))
      throw Error(`${id} needs a camera from its own area`);
    const topic = choice(row.topic, topics, `${id} topic`);
    const treatment = choice(row.treatment, ['adapt', 'retain', 'research'], `${id} treatment`);
    const confidence = choice(row.confidence, ['high', 'medium', 'low'], `${id} confidence`);
    if (treatment === 'adapt' && confidence === 'low') throw Error(`${id} has low confidence; retain stock with evidence or keep researching`);
    if (!Array.isArray(row.evidence) || new Set(row.evidence).size !== row.evidence.length || (treatment === 'adapt' && !row.evidence.length))
      throw Error(`${id} needs distinct, applicable target evidence for ${topic}`);
    for (const digest of row.evidence) {
      const anchor = area.anchors.find(a => a.sha256 === digest);
      if (!anchor) throw Error(`${id} cites a reference that is not an anchor in ${area.id}`);
      if (anchor.use !== 'target') throw Error(`${id} cites a ${anchor.use} as target evidence`);
      if (anchor.supports !== topic) throw Error(`${id} anchor does not support ${topic}; inspect that feature specifically`);
    }
    const opposed = area.anchors.some(a => a.use === 'counterpoint' && a.supports === topic);
    if (opposed && treatment !== 'research' && !row.resolution) throw Error(`${id} must resolve the counterpoint or stay in research`);
    return {
      id, area: area.id, topic, cameras: row.cameras.slice(), evidence: row.evidence.slice(), treatment, confidence,
      inference: text(row.inference, `${id} inference`), decision: text(row.decision, `${id} decision`), check: text(row.check, `${id} mounted check`),
      ...(row.resolution ? { resolution: text(row.resolution, `${id} counterpoint resolution`) } : {}),
      ...(treatment === 'retain' ? { stockWitness: text(row.stockWitness, `${id} stock witness`) } : {})
    };
  });
  if (areas.some(a => !out.cues.some(c => c.area === a.id))) throw Error('Defining cues must cover both review areas');
  const targets = areas.flatMap(a => a.anchors).filter(a => a.use === 'target');
  if (scales.some(scale => !targets.some(a => a.scale === scale)) || !targets.some(a => a.scaleAnchor))
    throw Error('Need wide, mid and close target references and one visible scale anchor');
  return out;
}

export function requireResolvedSceneDirection(scene) {
  if (!scene.artDirection) throw Error('Promotion verification needs a scene plan with pinned art direction');
  const unanswered = scene.artDirection.cues.filter(c => c.treatment === 'research');
  if (unanswered.length) throw Error(`Defining cues still in research: ${unanswered.map(c => c.id).join(', ')}. Audition is not approval.`);
}
