import { lineGlyph } from './battleline-actions.js';
import { tileCaption } from './battleline-orders.js';

// Original tiny scene illustrations: a ship and beam, a bomber pass, and a
// generic planetary-defense shot. The native space weapon may supply its own art.
const supportScenes = {
  orbital: [
    'M2 3 22 7 5 8 8 6z M1 21l5-3 5 2 6-1 6 3v1H1z',
    'M15 8h3l-9 12H6z M4 20l3-2 2 1 2-2 2 2-4 2z',
    'M16 9 8 20m-4-5 1 2m5-1 2-2m5 5 3-1'
  ],
  bombing: [
    'M3 3h4l2 4 5 1 6 4-6 1-6-3-4 1L2 9l4-2z M2 21l4-1 5 1 6-2 5 2v2H2z',
    'm9 12 2 1-1 3-2-1z m5 2 2 1-1 3-2-1z m5 2 2 1-1 3-2-1z',
    'M2 13h3m1 3h1m4 4 2-1'
  ],
  space: ['M3 18a11 11 0 0 1 16-3 11 11 0 0 1 3 5v3H1z', 'm11 18 1-4 7-9 3-2-2 5-8 9z', 'M4 8h2m1-5v2m10 6 3 2m-13 7 3-2 3 2']
};

// Give native battle support a small tile without replacing its button, its
// charge widget, or any of its simulation/targeting decisions.
const supportCopy = {
  orbital: ['Orbital', 'Select a point for the orbital strike.'],
  bombing: ['Bombing', 'Select a point for the bombers to strike.'],
  space: ['Special', 'Select a target for this battle-wide weapon when it is ready.']
};

export function markSupport(node, kind) {
  const [caption, help] = supportCopy[kind];
  const glyph = lineGlyph(node, 'deck-support-glyph', supportScenes[kind]);
  const label = tileCaption(node, caption);
  node.dataset.supportArt = kind;
  node.dataset.deckCommandHelp = help;
  node.append(glyph, label);
  return () => {
    delete node.dataset.supportArt;
    delete node.dataset.deckCommandHelp;
    glyph.remove();
    label.remove();
  };
}

export function mountOrbitalSupport(button, charge, rack) {
  const doc = button.ownerDocument;
  const tile = doc.createElement('span');
  tile.className = 'deck-orbital-support';
  const label = button.getAttribute('aria-label'),
    role = button.getAttribute('role'),
    tab = button.getAttribute('tabindex');
  button.setAttribute('aria-label', button.title || 'Orbital bombardment');
  button.setAttribute('role', 'button');
  button.tabIndex = 0;
  const paint = markSupport(button, 'orbital');
  const buttonHome = doc.createComment('native orbital switch');
  const barHome = doc.createComment('native orbital charge');
  button.before(buttonHome);
  charge.before(barHome);
  tile.append(button, charge);
  rack.append(tile);
  return () => {
    buttonHome.replaceWith(button);
    barHome.replaceWith(charge);
    for (const [attr, value] of [
      ['aria-label', label],
      ['role', role],
      ['tabindex', tab]
    ]) {
      if (value === null) button.removeAttribute(attr);
      else button.setAttribute(attr, value);
    }
    paint();
    tile.remove();
  };
}
