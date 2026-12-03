// These IDs have built-in handlers. Other names can be bound by a mounted story,
// but are profile-local: the same name need not mean the same thing in two mods.
const tactical = [
  ['c_button00', 'Attack'],
  ['c_button01', 'Attack move'],
  ['c_button02', 'Move'],
  ['c_button03', 'Waypoint'],
  ['c_button04', 'Stop'],
  ['c_button05', 'Guard'],
  ['b_reinforcement', 'Reinforce'],
  ['b_retreat', 'Retreat'],
  ['b_special_weapon', ''],
  ['b_special_weapon2', 'Beacon']
];
export const deckGroups = ['Orders', 'Map', 'Command'];
export const deckBindings = new Map();
function bind(group, entries) {
  entries.forEach(([id, label], order) => deckBindings.set(id, { group, label, order }));
}
bind('Orders', tactical);
bind('Map', [
  ['b_zoom', 'Zoom'],
  ['b_filters0', 'Income'],
  ['b_filters1', 'Structures'],
  ['b_filters2', 'Planet status'],
  ['b_filters3', 'Heroes']
]);
bind('Command', [
  ['b_play_pause_t', 'Pause'],
  ['b_play_pause', 'Pause'],
  ['b_fast_forward_t', 'Speed'],
  ['b_fast_forward', 'Speed'],
  ['b_camera_t', 'Camera'],
  ['b_droid_help_tactical', 'Advisor'],
  ['b_droid_help', 'Advisor'],
  ['b_story_arc_t', 'Objectives'],
  ['b_story_arc_g', 'Objectives'],
  ['b_option_t', 'Menu'],
  ['b_option_g', 'Menu']
]);
