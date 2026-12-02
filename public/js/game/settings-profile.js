import { ACTIONS, bindings, MAX_KEYS, setBindings } from './keybinds.js';
import { defaultViewOption, setViewOption, viewChoices, viewOptions } from './viewpreferences.js';
import { configureMessageReader } from './battlemessages.js';

const KEYS = new Set(ACTIONS.map(a => a.id));
const PREFS = [
  'combatReadability',
  'radarShapes',
  'labelOutline',
  'whiteNames',
  'messageReader',
  'messageCount',
  'messageTime',
  'labelScale',
  'captionScale',
  'captionInk',
  'captionPlate',
  'captionPosition',
  'spaceShake',
  'stormFlash',
  'bombardFlash',
  'touchHold',
  'touchSlop',
  'touchRing'
];
const FORMAT = 'swr-controls-access';
const EXT = '.swrsettings';
const code =
  /^(?:(?:Ctrl|Shift|Alt)\+){0,3}(?:Key[A-Z]|Digit[0-9]|Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter)|F(?:[1-9]|1[0-9]|2[0-4])|Arrow(?:Up|Down|Left|Right)|Mouse(?:Left|Middle|Right|Back|Forward)|(?:Control|Shift|Alt|Meta)(?:Left|Right)|Space|Tab|Backspace|Enter|Escape|PageUp|PageDown|Home|End|Insert|Delete|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Backquote|Comma|Period|Slash|CapsLock|ContextMenu|ScrollLock|Pause|PrintScreen|IntlBackslash|WheelUp|WheelDown)(?:\+(?:Key[A-Z]|Digit[0-9]|Space|Mouse(?:Left|Middle|Right))){0,2}$/;
export function readSettingsProfile(v) {
  const object = o => o && typeof o === 'object' && !Array.isArray(o);
  if (v?.format !== FORMAT || v.version !== 1 || !object(v.bindings) || !object(v.access))
    throw Error('Choose a version 1 controls and accessibility profile.');
  const keys = Object.create(null),
    access = Object.create(null);
  for (const [k, list] of Object.entries(v.bindings)) {
    if (!KEYS.has(k) || !Array.isArray(list) || list.length > MAX_KEYS || !list.every(x => typeof x === 'string' && code.test(x)))
      throw Error('The profile contains an unknown or invalid key binding. No settings were changed.');
    keys[k] = [...new Set(list)];
  }
  for (const [k, value] of Object.entries(v.access)) {
    if (!PREFS.includes(k) || !(viewChoices(k)?.includes(value) ?? typeof value === typeof defaultViewOption(k)))
      throw Error('The profile contains an unknown or invalid accessibility option. No settings were changed.');
    access[k] = value;
  }
  return { format: FORMAT, version: 1, bindings: keys, access };
}

const snapshot = () => ({
  format: FORMAT,
  version: 1,
  bindings: bindings(),
  access: Object.fromEntries(PREFS.map(k => [k, viewOptions[k]]))
});
function apply(profile) {
  setBindings({ ...bindings(), ...profile.bindings });
  for (const [k, v] of Object.entries(profile.access)) setViewOption(k, v);
  configureMessageReader();
}
const element = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
export function portableProfile(parent) {
  const root = element('details');
  root.className = 'us-disclosure';
  const status = element(
    'p',
    'Move key bindings and selected readability, captions, shake and touch preferences. Saves, accounts, graphics and multiplayer settings stay put.'
  );
  status.setAttribute('role', 'status');
  const input = element('input');
  input.type = 'file';
  input.accept = EXT;
  input.setAttribute('aria-label', 'Controls and accessibility profile');
  const preview = element('ul');
  const button = (text, f) => {
    const b = element('button', text);
    b.type = 'button';
    b.onclick = f;
    return b;
  };
  let pending,
    undo,
    generation = 0;
  const exportProfile = button('Download controls profile', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }));
    const a = element('a');
    a.href = url;
    a.download = 'universal-controls' + EXT;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const accept = button('Apply previewed settings', () => {
    if (!pending) return;
    undo = snapshot();
    apply(pending);
    pending = null;
    accept.disabled = true;
    revert.disabled = false;
    preview.replaceChildren();
    status.textContent = 'Profile applied. Reopen Settings to refresh its controls, or undo below.';
  });
  const revert = button('Undo profile import', () => {
    if (!undo) return;
    apply(undo);
    undo = null;
    revert.disabled = true;
    status.textContent = 'Previous controls and accessibility choices restored.';
  });
  accept.disabled = revert.disabled = true;
  input.onchange = async () => {
    const turn = ++generation;
    pending = null;
    accept.disabled = true;
    preview.replaceChildren();
    try {
      const file = input.files[0];
      if (!file || !file.name.toLowerCase().endsWith(EXT) || file.size > 32768)
        throw Error('Choose a .swrsettings file no larger than 32 KB.');
      const next = readSettingsProfile(JSON.parse(await file.text()));
      if (turn !== generation) return;
      const now = snapshot();
      for (const [section, values] of [
        ['bindings', next.bindings],
        ['access', next.access]
      ])
        for (const [k, v] of Object.entries(values)) {
          if (JSON.stringify(v) === JSON.stringify(now[section][k])) continue;
          preview.append(
            element('li', `${k}: ${[].concat(now[section][k]).join(', ') || 'Unbound'} → ${[].concat(v).join(', ') || 'Unbound'}`)
          );
        }
      pending = next;
      accept.disabled = !preview.childElementCount;
      status.textContent = preview.childElementCount
        ? `${preview.childElementCount} changes to review. Nothing has been applied.`
        : 'The file matches your current preferences.';
    } catch (e) {
      if (turn === generation) status.textContent = e instanceof SyntaxError ? 'Invalid JSON. No settings were changed.' : e.message;
    }
  };
  root.append(element('summary', 'Portable controls & accessibility'), status, exportProfile, input, preview, accept, revert);
  parent.append(root);
}
