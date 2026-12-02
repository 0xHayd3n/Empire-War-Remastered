// The unit that answers for a selection. Companies and squadron wrappers are
// orders and payloads; their voices come from the bodies inside them, and a
// wrapper without live bodies never answers. Only units the local player owns
// speak: picking an enemy or a neutral pad stays silent.
export function selectionSpeaker(list, mine) {
  for (const entry of list || []) {
    if (!entry || entry.dead) continue;
    if (mine && !mine(entry)) continue;
    // Land squads also carry an empty `fighters` array for generic HUD code.
    const bodies = entry.members?.length ? entry.members : entry.fighters ||
      (entry.isSquad !== false && Array.isArray(entry.members) ? entry.members : null);
    const body = bodies ? bodies.find(u => u?.type && !u.dead) || bodies.find(u => u && !u.dead) || null : entry;
    if (body) return { entry, body };
  }
  return null;
}

// The response event a speaker uses. The body's own type is preferred because
// a company wrapper does not carry the unit's SFXEvent list.
export function selectionVoiceName(speaker) {
  const body = speaker?.body?.type, entry = speaker?.entry?.type;
  return body?.str?.('SFXEvent_Select') || entry?.str?.('SFXEvent_Select') ||
    body?.str?.('SFXEvent_Fleet_Select') || entry?.str?.('SFXEvent_Fleet_Select') || '';
}
