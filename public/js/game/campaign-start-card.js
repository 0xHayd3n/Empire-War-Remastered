const format = 'swr-campaign-start';
import { appearances } from './appearancechoices.js';
import { campaignCaps } from './campaigncaps.js';

const options = new Set([
  'frontier',
  'relief',
  'convoy',
  'envoy',
  'recovery',
  'heroRescue',
  'fractal',
  'canonUnits',
  'expedition',
  'flagship',
  'mercenaries',
  'fighterSupport',
  'supplyLanes',
  'orbitalRecon',
  'rebuild',
  'raids',
  'veteranCrews',
  'fightingRetreat',
  'blockades',
  'frontTruce',
  'payAsYouGo',
  'transportLosses',
  'buildTime',
  'opening',
  'progressive',
  'treasury',
  'politics',
  ...campaignCaps.map(c => c.key),
  ...Object.keys(appearances)
]);
const identity = v => typeof v === 'string' && v.length > 0 && v.length <= 180 && !/[\x00-\x1f]/.test(v);
export function startCard(profile, choice) {
  if (
    !identity(profile.id) ||
    !identity(profile.revision) ||
    !identity(choice.row) ||
    !identity(choice.target) ||
    !identity(choice.difficulty)
  )
    throw Error('Invalid campaign identity.');
  const variant = { row: choice.row, target: choice.target, difficulty: choice.difficulty };
  for (const [k, v] of Object.entries(choice))
    if (options.has(k) && (typeof v === 'boolean' || Number.isFinite(v) || identity(v))) variant[k] = v;
  variant.settings = {};
  for (const k of ['credits', 'tech', 'autoResolve'])
    if (Number.isSafeInteger(choice.settings?.[k])) variant.settings[k] = choice.settings[k];
  return { format, version: 1, profile: profile.id, revision: profile.revision, variant };
}
export function readStartCard(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    throw Error('Could not read the campaign start card.');
  }
  if (!v || v.format !== format || v.version !== 1 || !v.variant || typeof v.variant !== 'object')
    throw Error('Not a supported campaign start card.');
  return startCard({ id: v.profile, revision: v.revision }, v.variant);
}
export function matchStartCard(card, profiles) {
  return profiles.find(p => p.id === card.profile && p.revision === card.revision) || null;
}
export function exportJson(data, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function campaignStartCards(desk, exportCard, profiles, launch) {
  const root = document.createElement('details');
  root.className = 'us-disclosure';
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const file = make('input', '');
  file.type = 'file';
  file.accept = '.swrstart';
  file.setAttribute('aria-label', 'Open campaign start card');
  const share = make('button', 'Download current campaign start');
  share.type = 'button';
  const go = make('button', 'Launch card as new campaign');
  go.type = 'button';
  go.disabled = true;
  const note = make('p', 'Cards store setup only, not an ongoing campaign.');
  note.setAttribute('role', 'status');
  let card,
    ticket = 0;
  share.onclick = () => {
    try {
      exportJson(exportCard(), 'campaign.swrstart');
    } catch (e) {
      note.textContent = e.message;
    }
  };
  file.onchange = async () => {
    const marker = ++ticket,
      f = file.files[0];
    go.disabled = true;
    card = null;
    if (!f) return;
    try {
      if (f.size > 16 * 1024) throw Error('That campaign card is too large.');
      const value = readStartCard(await f.text());
      if (marker !== ticket) return;
      const profile = matchStartCard(value, profiles());
      if (!profile) throw Error('This card needs its original profile revision. Nothing was launched.');
      card = value;
      note.textContent = `${profile.name} · ${value.variant.row} → ${value.variant.target} · ${value.variant.difficulty}`;
      go.disabled = false;
    } catch (e) {
      if (marker === ticket) note.textContent = e.message;
    }
  };
  go.onclick = () => {
    if (card) launch(card);
  };
  root.append(make('summary', 'Campaign start cards'), share, file, go, note);
  desk.append(root);
}
