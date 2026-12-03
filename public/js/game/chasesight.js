import { keysOf, keyName } from './keybinds.js';
import { viewOptions } from './viewpreferences.js';

export function createChaseSight(parent) {
  const reticle = document.createElement('div'),
    note = document.createElement('div');
  reticle.className = 'chase-reticle';
  note.className = 'chase-note';
  reticle.innerHTML =
    '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2"><circle cx="17" cy="17" r="9"/><path d="M17 1v9M17 24v9M1 17h9M24 17h9"/><circle cx="17" cy="17" r="1.2" fill="currentColor"/></svg>';
  parent.append(reticle, note);
  return { reticle, note };
}
export const chaseReminder = () =>
  `Mouse to look, wheel to zoom, left button fires at the reticle, ${keyName(keysOf('DIRECT_VIEW')[0] || null)} for the battle view`;
export function pilotPreview(stage) {
  const { reticle, note } = createChaseSight(stage);
  reticle.dataset.state = 'in';
  note.textContent = chaseReminder();
  return {
    caption: 'Tactical direct-control sight',
    update() {
      reticle.style.transform = `scale(${viewOptions.chaseReticle})`;
      note.hidden = !viewOptions.chaseTip;
    }
  };
}
