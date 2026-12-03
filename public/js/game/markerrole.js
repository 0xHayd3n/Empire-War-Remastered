// A Workshop variant can rename a marker while retaining the role declared by its XML parent.
// Match complete type identities, never player-visible text, substrings or proximity to a base.
const normalized = s =>
  s
    .toUpperCase()
    .replace(/[_\s]+/g, ' ')
    .trim();
export function isMarkerRole(type, role) {
  const want = normalized(role);
  for (let t = type; t; t = t.parent) if (normalized(t.name) === want) return true;
  return false;
}
