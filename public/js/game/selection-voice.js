// The unit that answers for a selection. Companies and squadron wrappers are
// orders and payloads; their voices come from the bodies inside them, and a
// wrapper without live bodies never answers. Only units the local player owns
// speak: picking an enemy or a neutral pad stays silent.
export function selectionSpeaker(list, mine) {
  for (const entry of list || []) {
    if (!entry || entry.dead) continue;
    if (mine && !mine(entry)) continue;
    const bodies = entry.isSquad === false ? null : entry.members || entry.fighters;
    const body = bodies ? bodies.find(u => u && !u.dead) || null : entry;
    if (body) return { entry, body };
  }
  return null;
}

// The response event a speaker uses. The body's own type is preferred because
// a company wrapper does not carry the unit's SFXEvent list.
export function selectionVoiceName(speaker) {
  const name = (speaker?.body?.type || speaker?.entry?.type)?.str?.('SFXEvent_Select');
  return name || '';
}
