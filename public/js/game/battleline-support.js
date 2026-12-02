import { lineGlyph } from './battleline-actions.js';

// Original tiny scene illustrations: a ship and beam, a bomber pass, an
// emplaced ion cannon firing, and a generic planetary-defense shot. The native
// space weapon may supply its own art.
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
  space: ['M3 18a11 11 0 0 1 16-3 11 11 0 0 1 3 5v3H1z', 'm11 18 1-4 7-9 3-2-2 5-8 9z', 'M4 8h2m1-5v2m10 6 3 2m-13 7 3-2 3 2'],
  ion: [
    'M3 22h18v1H3z M5 22l2-4 2 .5-2 3.5z M19 22l-2-4-2 .5 2 3.5z M7 22l1.4-3h10.2l1.4 3z M9 19v-2a4.5 4.5 0 0 0 9 0v2z M7.5 15l6-1 1 2-6 1z M10.5 3Q-.9 9 10.5 15L10.9 13.6Q4.3 9 10.9 4.4Z',
    'M9.8 7.8h7.2v2H9.8z M9.3 8.8a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0z M17.2 6.9l2.5-1.8 1.2 1.5-2.5 1.8z M17.2 10.1l2.5 1.8 1.2-1.5-2.5-1.8z M16.9 8.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0z',
    'M20.6 6.8l1.8-1.3-.7 1.5 1.6-.5 M20.6 10.2l1.8 1.3-.7-1.5 1.6.5 M21.8 8.5h1.9'
  ]
};

// The ion cannon is one native space special weapon among several; the mounted
// command keeps only its localized title. Read an explicit
// data-support-weapon="ion" hook when one is set, else that title. Other
// weapons, and the land bombing run, keep the native artwork.
const ionTitle = /(?:^|[^a-z])ion(?:[^a-z]|$)|ionen/i;

export function supportArtKind(node, kind) {
  if (kind !== 'space') return kind;
  const hook = String(node.dataset.supportWeapon || '').trim().toLowerCase();
  if (hook) return hook === 'ion' ? 'ion' : kind;
  const title = [node.title, node.dataset.deckCommandName, node.dataset.swrTip, node.getAttribute('aria-label')]
    .filter(Boolean)
    .join(' ');
  return ionTitle.test(title) ? 'ion' : kind;
}

// Give native battle support a small tile without replacing its button, its
// charge widget, or any of its simulation/targeting decisions.
const supportCopy = {
  orbital: ['Orbital', 'Select a point for the orbital strike.'],
  bombing: ['Bombing', 'Select a point for the bombers to strike.'],
  space: ['Special', 'Select a target for this battle-wide weapon when it is ready.']
};

export function markSupport(node, kind) {
  const art = supportArtKind(node, kind);
  const [caption, help] = supportCopy[kind];
  const glyph = lineGlyph(node, 'deck-support-glyph', supportScenes[art]);
  node.dataset.supportArt = art;
  node.dataset.deckCommandHelp = help;
  if (!node.title && !node.dataset.swrTip) node.dataset.deckCommandName = caption;
  node.append(glyph);
  return () => {
    delete node.dataset.supportArt;
    delete node.dataset.deckCommandHelp;
    delete node.dataset.deckCommandName;
    glyph.remove();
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
