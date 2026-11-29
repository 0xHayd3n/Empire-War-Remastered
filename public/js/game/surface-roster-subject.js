// One recipe for the offline portrait extension and the tiles that consume it.
// A transported company shows its ground member; a squadron shows one mounted
// hull, not a ground transport or a model guessed from the icon name.
import { db } from '../gamedata.js';
import { surfaceModelBody, surfaceSubject } from './surface-models.js';
import { poseRig } from './surface-placement-pose.js';

// Reservation diagrams are intentionally unowned: keep their preview paint
// separate from any faction's installed structure.
export const reservationPaint = [0.72, 0.74, 0.76];

// Identify the declared hero, not every unit in the vehicle's class. Some mods
// put the flag on the company, others on its operator or the unique vehicle.
const heroCache = new WeakMap();
function rosterHero(type) {
  if (!type) return null;
  if (heroCache.has(type)) return heroCache.get(type);
  const seen = new Set();
  const find = t => {
    if (!t || seen.has(t)) return null;
    seen.add(t);
    if (t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero')) return t;
    for (const name of [...t.list('Company_Units'), t.str('Unique_Ground_Unit').trim()]) {
      const hero = name && find(db.type(name));
      if (hero) return hero;
    }
    return null;
  };
  const hero = find(type);
  heroCache.set(type, hero);
  return hero;
}

export function heroProfile(type, domain, subject, member) {
  if (domain === 'space') return rosterHero(type) || rosterHero(member);
  if (domain !== 'unit' || subject.kind === 'infantry') return null;
  const body = surfaceModelBody(type, domain, subject.file);
  if (!body || !(/vehicle|walker|tracked|wheeled|hover|flying/i.test(`${body.tag} ${body.str('MovementClass')}`) ||
    ['VEHICLE', 'VEHICLEHERO'].some(cat => body.categories().has(cat)))) return null;
  return rosterHero(type) || rosterHero(member) || rosterHero(body);
}

export function rosterSubject(type, domain, siteFile = '') {
  if (domain === 'space') {
    const hull = t => {
      const file = t?.str('Space_Model_Name').trim();
      return file && !/^(?:none|null)$/i.test(file) ? file : '';
    };
    const file = hull(type) || type?.list('Squadron_Units').map(n => hull(db.type(n))).find(Boolean) || '';
    return { file, kind: 'ship' };
  }
  const subject = surfaceSubject(type, domain), file = siteFile || subject.file;
  return { file, kind: subject.kind, rig: poseRig(surfaceModelBody(type, domain, file)) };
}
