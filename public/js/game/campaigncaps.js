// Tactical limits for battles launched from a galaxy. Zero defers to the mounted game's rules.
// Scales and save keys match Browser Edition (Glenn332, 194bb41); not galactic production capacity.
export const campaignCaps = [
  { key: 'landPopCap', orderKey: 'land', label: 'Land battle limit', max: 1000, step: 5 },
  { key: 'spacePopCap', orderKey: 'space', label: 'Space battle limit', max: 10000, step: 50 }
];
export const capText = n => (n ? n.toLocaleString() : 'Campaign default');
export const validCap = ({ max, step }, n) => Number.isSafeInteger(n) && n >= 0 && n <= max && n % step === 0;

// Keep defaults absent so older saves, native starts and skirmishes need no migration.
export function campaignCapOptions(values) {
  const caps = {};
  for (const spec of campaignCaps) {
    const n = values?.[spec.key];
    if (validCap(spec, n) && n > 0) caps[spec.key] = n;
  }
  return caps;
}

export function restoreCampaignCaps(galaxy, values) {
  for (const { key } of campaignCaps) delete galaxy[key];
  Object.assign(galaxy, campaignCapOptions(values));
}
