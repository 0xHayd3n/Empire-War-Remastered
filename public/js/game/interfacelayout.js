// Store only semantic layout choices, never a mount's component names or command bindings.
export const layoutModes = { space: 'Space', land: 'Land', galaxy: 'Galaxy Map' };
const panelPositions = [
  ['original', 'Mod position'],
  ['dock', 'Command dock'],
  ['strip', 'Selection strip']
];
const layoutFields = {
  presentation: [
    ['original', 'Mod interface'],
    ['shared', 'Universal command deck']
  ],
  dock: [
    ['left', 'Upper left'],
    ['right', 'Upper right']
  ],
  radar: [
    ['original', 'Mod position'],
    ['opposite', 'Opposite the command deck']
  ],
  strip: [
    ['right', 'Lower right'],
    ['left', 'Lower left']
  ],
  spacing: [
    ['comfortable', 'Comfortable'],
    ['compact', 'Compact']
  ],
  artwork: [
    ['text', 'Labels'],
    ['icons', 'Mod icons and labels']
  ],
  cardSize: [
    ['standard', 'Standard'],
    ['small', 'Small'],
    ['large', 'Large']
  ],
  heroes: panelPositions,
  activity: panelPositions,
  reserves: panelPositions,
  composition: [
    ['stacked', 'Compact deck'],
    ['battleline', 'Battle line · tactical map']
  ],
  battleTools: [
    ['dock', 'Command dock'],
    ['original', 'Original position']
  ],
  priority: [
    ['map', 'Map controls first'],
    ['mod', 'Mod commands first']
  ]
};
export const widgetLabels = mode => ({
  heroes: 'Hero portraits',
  activity: mode === 'land' ? 'Research and weather' : 'Research sidebar',
  reserves: 'Reinforcement tray',
  battleTools: 'Battle tools'
});
export function layoutFieldKeys(mode) {
  return Object.keys(layoutFields).filter(key =>
    mode === 'galaxy' ? !['activity', 'reserves', 'battleTools', 'composition'].includes(key) : key !== 'priority'
  );
}
const tacticalFields = {
  // Defaults for actual battles, including mounted Workshop playsets. The
  // first choice is also what Settings restores when the player resets a mode.
  presentation: [layoutFields.presentation[1], layoutFields.presentation[0]],
  composition: [layoutFields.composition[1], layoutFields.composition[0]],
  dock: [['bottom', 'Bottom dock'], ...layoutFields.dock],
  radar: [['dock', 'Bottom left dock'], ...layoutFields.radar],
  strip: [['adjacent', 'Beside the minimap'], ...layoutFields.strip],
  heroes: [panelPositions[1], panelPositions[0], panelPositions[2]],
  activity: [panelPositions[1], panelPositions[0], panelPositions[2]],
  reserves: [panelPositions[1], panelPositions[0], panelPositions[2]]
};
export const layoutChoices = (mode, key) => (mode === 'galaxy' ? null : tacticalFields[key]) ?? layoutFields[key];
export const layoutKey = mode => `swr-ui-layout-v1-${mode}`;
const defaultValue = (mode, key) => layoutChoices(mode, key)[0][0];
export function readLayout(mode, storage) {
  const keys = layoutFieldKeys(mode),
    result = Object.fromEntries(keys.map(key => [key, defaultValue(mode, key)]));
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(layoutKey(mode)));
    for (const key of keys) if (layoutChoices(mode, key).some(([value]) => value === saved?.[key])) result[key] = saved[key];
  } catch {
    /* Missing or unreadable preferences use the defaults for this mode. */
  }
  return result;
}
export function saveLayoutField(mode, key, value, storage) {
  if (!Object.hasOwn(layoutModes, mode) || !layoutFieldKeys(mode).includes(key) || !layoutChoices(mode, key).some(([v]) => v === value))
    return;
  try {
    storage ??= localStorage;
    const saved = readLayout(mode, storage);
    saved[key] = value;
    // Keep patches sparse: editing Space's dock must not export unedited defaults.
    const entries = Object.entries(saved).filter(([k, v]) => defaultValue(mode, k) !== v);
    if (entries.length) storage.setItem(layoutKey(mode), JSON.stringify(Object.fromEntries(entries)));
    else storage.removeItem(layoutKey(mode));
  } catch {
    /* The active game can still apply the choice. */
  }
}
