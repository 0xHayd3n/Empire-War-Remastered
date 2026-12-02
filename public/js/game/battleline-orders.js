import { actionIllustration, actionImage } from './battleline-actions.js';

const orders = new Map([
  ['c_button00', ['attack', 'attack', 'Attack', 'Choose an enemy for the selected units to attack.']],
  ['c_button01', ['attack', 'attack-move', 'Atk-Mv', 'Choose a destination. Your units engage enemies along the way.']],
  ['c_button02', ['move', 'move', 'Move', 'Send the selected units to a destination.']],
  ['c_button03', ['move', 'waypoint', 'Waypt', 'Add a destination to the current route.']],
  ['c_button04', ['attack', 'stop', 'Stop', 'Cancel the selected units’ current orders.']],
  ['c_button05', ['move', 'guard', 'Guard', 'Guard a friendly unit or a location.']],
  ['b_reinforcement', ['support', 'reinforce', 'Reinf.', 'Open the reserve roster. Nothing deploys until you choose a unit and place it.']],
  ['b_retreat', ['attack', 'retreat', 'Retreat', 'Withdraw your forces from this battle.']],
  ['b_special_weapon', ['support', 'weapon', 'Special', 'When ready, select a target for the battle-wide weapon.']],
  ['b_special_weapon2', ['support', 'beacon', 'Beacon', 'Mark a location with a beacon.']]
]);
export function orderTile(node, id, teamPing = false) {
  const spec = teamPing
    ? ['support', 'beacon', 'Ping', 'Mark a location for your teammates. This does not move any units.']
    : orders.get(id);
  if (!spec) return null;
  node.dataset.orderTone = spec[0];
  const cell = [
    'c_button02',
    'c_button01',
    'c_button03',
    'c_button00',
    'b_reinforcement',
    'b_retreat',
    'b_special_weapon',
    'b_special_weapon2'
  ].indexOf(id);
  if (cell >= 0) node.style.setProperty('--order-cell', `${Math.floor(cell / 2) + 1} / ${(cell % 2) + 1}`);
  const glyph = actionIllustration(node, 'deck-order-glyph', spec[1]);
  const label = tileCaption(node, spec[2]);
  node.dataset.deckCommandHelp = spec[3];
  const previousLabel = node.getAttribute('aria-label');
  if (teamPing) {
    node.dataset.deckCommandName = 'Team Ping';
    node.setAttribute('aria-label', 'Team Ping');
  }
  node.append(glyph, label);
  return {
    remove() {
      glyph.remove();
      label.remove();
      delete node.dataset.deckCommandHelp;
      delete node.dataset.deckCommandName;
      if (teamPing) {
        if (previousLabel === null) node.removeAttribute('aria-label');
        else node.setAttribute('aria-label', previousLabel);
      }
    }
  };
}

export function tileCaption(node, text) {
  const label = node.ownerDocument.createElement('span');
  label.className = 'deck-action-caption';
  label.setAttribute('aria-hidden', 'true');
  label.textContent = text;
  return label;
}

const utilities = new Set(['hold', 'escort', 'screen', 'hold-fire', 'resume-fire', 'route', 'aim', 'pickup']);

// These owners may replace textContent to update their status. Keep the SVG
// in CSS so the live button label and handlers belong entirely to its owner.
export function utilityTile(node, kind) {
  if (!node || !utilities.has(kind)) return () => {};
  const label = node.title;
  node.title ||= node.textContent.trim();
  node.dataset.utilityTile = kind;
  node.style.setProperty('--utility-illustration', actionImage(kind));
  return () => {
    delete node.dataset.utilityTile;
    node.style.removeProperty('--utility-illustration');
    node.title = label;
  };
}

// Disclosure only: opening or cancelling never clicks the contained controls.
export function commandPicker(doc, name, kind) {
  const picker = doc.createElement('details'),
    opener = doc.createElement('summary'),
    choices = doc.createElement('div'),
    count = doc.createElement('span');
  picker.className = `deck-command-picker deck-${kind}-picker`;
  opener.className = `deck-${kind}-toggle`;
  opener.setAttribute('aria-label', name);
  opener.title = name;
  opener.dataset.orderTone = 'move';
  count.className = 'deck-choice-count';
  count.setAttribute('aria-hidden', 'true');
  opener.append(actionIllustration(opener, 'deck-order-glyph', kind), count);
  choices.className = `deck-picker-choices deck-${kind}-orders`;
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', name);
  picker.append(opener, choices);
  picker.addEventListener('keydown', e => {
    if (e.key === 'Escape' && picker.open) {
      e.preventDefault();
      e.stopPropagation();
      picker.open = false;
      opener.focus();
    }
  });
  return { picker, opener, choices, count };
}

export function positionPicker(doc) {
  const { picker, choices, opener, count } = commandPicker(doc, 'Position orders', 'position');
  opener.dataset.deckCommandHelp = 'Stop the current order, or guard a unit or location.';
  choices.addEventListener('click', e => {
    const order = e.target.closest('[data-deck-action]');
    if (!order || order.classList.contains('dis')) return;
    picker.open = false;
    opener.focus({ preventScroll: true });
  });
  return { picker, choices, count };
}
