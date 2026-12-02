import { iconUrl } from '../icons.js';
import { loadTextureCanvas } from '../dds.js';
import { viewOptions } from './viewpreferences.js';
// Establish a persistent live region before the first message. Removals from the visual
// feed should not be read, and changing this preference must not replay earlier lines.
export function configureMessageReader(box = globalThis.document?.getElementById?.('messages')) {
  if (!box) return;
  box.setAttribute('aria-atomic', 'false');
  box.setAttribute('aria-relevant', 'additions');
  box.setAttribute('aria-live', viewOptions.messageReader ? 'polite' : 'off');
  box.classList.toggle('combat-readable', viewOptions.combatReadability);
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => configureMessageReader(), { once: true });
  else configureMessageReader();
}
// Explicit mission/network timeouts take precedence over the normal message speed.
export function battleMessage(box, text, cls = '', color = '', life = 6000 * viewOptions.messageTime, speaker) {
  if (!text || box.lastElementChild?.lastElementChild?.textContent === text) return;
  box.classList.toggle('combat-readable', viewOptions.combatReadability);
  const d = document.createElement('div'),
    wrap = document.createElement('p');
  d.dataset.alert = cls === 'bad' ? 'Warning: ' : cls === 'good' ? 'Update: ' : 'Notice: ';
  d.textContent = text;
  d.className = cls;
  if (color) d.style.color = color;
  d.style.animationDuration = life + 'ms';
  wrap.style.margin = '0';
  // Only credit a speaker when the announcement supplies one; text and speech IDs
  // alone do not identify a character. The native feed still renders its original line.
  const setPortrait = src => {
    const art = box.ownerDocument.createElement('img');
    art.className = 'deck-comms-speaker';
    art.src = src;
    art.alt = speaker.name || '';
    wrap.setAttribute('data-deck-speaker', '');
    wrap.prepend(art);
  };
  const icon = speaker?.icon,
    atlas = iconUrl(icon);
  if (atlas) setPortrait(atlas);
  else if (icon)
    loadTextureCanvas(icon, { maxEdge: 96 })
      .then(cv => {
        if (cv && wrap.isConnected) setPortrait(cv.toDataURL());
      })
      .catch(() => {}); // A missing Workshop portrait just leaves the droid projection.
  wrap.appendChild(d);
  box.appendChild(wrap);
  while (box.childElementCount > viewOptions.messageCount) box.firstChild.remove();
  setTimeout(() => wrap.remove(), life);
}
