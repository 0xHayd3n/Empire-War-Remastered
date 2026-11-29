import { db } from '../gamedata.js';
import { iconUrl } from '../icons.js';
import { typeIcon } from './nativepanel.js';
import { markPortrait } from './portraitbadge.js';
import { afterSurfacePaint } from './surface-artqueue.js';

// Same card, whether the record is selectable in orbit or reported on the
// invasion arrow. A missing count means intelligence didn't report strength.
export function fleetCard(type, count, company, { interactive = false, context = '' } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sc-card';
  b.disabled = !interactive;
  const name = type ? db.t(type.str('Text_ID')) || type.name : 'Unidentified contact';
  if (type) {
    b.dataset.type = type.name;
    const icon = typeIcon(type),
      url = icon && iconUrl(icon);
    if (url) {
      const art = document.createElement('img');
      art.alt = '';
      art.draggable = false;
      art.src = url;
      b.append(art);
    }
  }
  if (!b.firstChild) {
    const fallback = document.createElement('span');
    fallback.className = 'sc-missing-icon';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = type ? '◇' : '?';
    b.append(fallback);
  }
  // The card owns its corner: layer the shared class stamp directly rather
  // than reading back and re-encoding an atlas crop during the camera flight.
  if (type) afterSurfacePaint(b, () => markPortrait(b, type));
  if (count > 1) {
    const n = document.createElement('b');
    n.textContent = `×${count}`;
    b.append(n);
  }
  b.dataset.company = String(company);
  b.setAttribute('aria-label', `${name} · ${count ?? 'strength unknown'} in ${context} · ${company ? 'ground company' : 'orbit only'}`);
  b.title = interactive ? `${name} — ${company ? 'deploy one company' : 'orbital unit'}` : name;
  return b;
}
