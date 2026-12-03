export function declaredRequirements(info) {
  const list = info?.requiredWorkshopItems;
  if (!Array.isArray(list)) return null;
  return [...new Set(list.slice(0, 64).filter(id => typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id)))];
}

// Report only explicit local declarations. A collection is not a dependency list,
// and unversioned names/descriptions aren't evidence that a dependency is met.
export function dependencyIssues(ids, known) {
  const issues = [];
  const position = new Map(ids.map((id, i) => [id, i]));
  const checked = new Set(),
    active = new Set();
  function visit(id) {
    if (active.has(id)) {
      issues.push(`Cycle involving Workshop ${id}.`);
      return;
    }
    if (checked.has(id) || checked.size + active.size >= 128) return;
    active.add(id);
    const m = known(id);
    if (!m?.installed) issues.push(`Workshop ${id} is missing, ambiguous, or not ready.`);
    if (!m?.requirements) issues.push(`Workshop ${id}: no local dependency declaration.`);
    for (const req of m?.requirements || []) {
      if (!position.has(req)) issues.push(`Workshop ${id} requires ${req}, which is not in the working order.`);
      else if (position.get(req) < position.get(id)) issues.push(`Workshop ${id} should be above required base ${req} (first item wins).`);
      visit(req);
    }
    active.delete(id);
    checked.add(id);
  }
  for (const id of ids) visit(id);
  return issues.slice(0, 100);
}
