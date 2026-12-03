export const fields = { space: '_Space_Planet_AbregadoRae_01.ted', land: '_Land_Planet_Kuat_02.ted' };
export const warCards = [
  ['draft', 'Fleet Budget Draft', 'space', 'Draft up to 12 points of Imperial ships and defeat a fixed Rebel fleet.'],
  ['duel', 'Flagship Duel', 'space', 'A Star Destroyer and a Mon Calamari cruiser, with no reinforcements. Destroy the opposing flagship.'],
  [
    'silent',
    'Silent Insertion',
    'land',
    'Move infantry to the relay and back to your lines. Enemy observation fills an alarm meter; breaking contact lets it fall.'
  ],
  ['rolling', 'Rolling Front', 'land', 'Capture and hold the first marked sector, then push forward and hold the next.'],
  ['rush', 'Resource Rush', 'space', 'Bank 24 salvage by holding the marked sites. Uncontested sites earn one salvage per second.'],
  [
    'endurance',
    'Endurance Gauntlet',
    'space',
    'Defeat three successive waves with the same fleet. There are no replacements between waves.'
  ],
  [
    'uncharted',
    'Uncharted Front',
    'space',
    'Survey three points in succession. The next point only appears when the current survey is done.'
  ],
  ['standoff', 'Three-Way Standoff', 'space', 'Empire, Rebels and Consortium fight independently. Be the last fleet standing.'],
  ['swap', 'Side-Swap Series', 'space', 'Fight the same two fleets from both sides. Your series score counts wins across both legs.'],
  [
    'weekly',
    'Weekly War Game',
    'space',
    'Play the rotating UTC-week challenge. Everyone using this build gets the same roster, seed and objective for that week.'
  ]
].map(([id, title, mode, brief]) => ({ id, title, mode, brief }));

export const drafts = [
  { type: 'Star_Destroyer', title: 'Star Destroyer', cost: 8 },
  { type: 'Tartan_Patrol_Cruiser', title: 'Tartan patrol cruiser', cost: 3 },
  { type: 'TIE_Fighter_Squadron', title: 'TIE fighter squadron', cost: 2 },
  { type: 'TIE_Bomber_Squadron', title: 'TIE bomber squadron', cost: 2 }
];
export const draftLimit = 12;
export const draftCost = counts => counts.reduce((sum, n, i) => sum + n * drafts[i].cost, 0);
export function validDraft(counts) {
  return (
    Array.isArray(counts) &&
    counts.length === drafts.length &&
    counts.every(n => Number.isInteger(n) && n >= 0 && n <= 3) &&
    draftCost(counts) > 0 &&
    draftCost(counts) <= draftLimit
  );
}
export const defaultDraft = [1, 0, 1, 1];

const weekLength = 7 * 86400000;
export const weeklyEpoch = Date.UTC(2024, 0, 1);
export const weekAt = (now = Date.now()) => Math.max(0, Math.floor((now - weeklyEpoch) / weekLength));
export const weekLabel = week => new Date(weeklyEpoch + week * weekLength).toISOString().slice(0, 10);
const cycle = ['duel', 'rush', 'endurance', 'uncharted'];
export const alive = u => u && !u.dead && !u.retreated;
export const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const sectorRadius = 290;
export const salvageGoal = 24;

export function canOfferWarGame(setup, { stock, foc }) {
  return (
    stock &&
    foc &&
    !!setup &&
    !!fields[setup.mode] &&
    fields[setup.mode].toUpperCase() === setup.mapFile?.toUpperCase() &&
    !setup.custom &&
    !setup.net &&
    !setup.replay &&
    !setup.restore &&
    !setup.attract &&
    !setup.campaign &&
    !setup.instant &&
    !setup.spectate &&
    !setup.skirmishRosters?.some(Boolean) &&
    setup.players?.filter(p => p.human).length === 1
  );
}

export function warGameSetup(id, options = {}) {
  const card = warCards.find(c => c.id === id);
  if (!card) return null;
  const state = { id };
  if (id === 'draft') {
    const counts = options.counts ?? defaultDraft;
    if (!validDraft(counts)) return null;
    state.counts = [...counts];
  }
  if (id === 'weekly') {
    const week = options.week ?? weekAt();
    if (!Number.isInteger(week) || week < 0 || week > 10000) return null;
    state.week = week;
  }
  if (id === 'swap') {
    const leg = options.leg ?? 0;
    if ((leg !== 0 && leg !== 1) || (leg === 1 && options.first !== 'won' && options.first !== 'lost')) return null;
    state.leg = leg;
    if (leg) state.first = options.first;
  }
  const teamFactions = id === 'standoff' ? ['Empire', 'Rebel', 'Underworld'] : ['Empire', 'Rebel'];
  const human = state.leg ?? 0;
  return {
    warGame: state,
    mode: card.mode,
    mapFile: fields[card.mode],
    preBuilt: card.mode === 'land',
    seed: (0x3364ed1 + (state.week === undefined ? warCards.indexOf(card) : state.week * 7919)) >>> 0,
    credits: 0,
    popCap: 60,
    fog: true,
    teamFactions,
    players: teamFactions.map((_, team) => ({
      team,
      human: team === human,
      auto: false,
      ...(team !== human ? { difficulty: 'Normal' } : {})
    })),
    ...(card.mode === 'land' ? { soloBattlefront: { enabled: false } } : {})
  };
}

export function readWarGame(setup, context) {
  if (!canOfferWarGame(setup, context)) return null;
  const state = setup.warGame;
  const spec = warGameSetup(state?.id, state);
  if (
    !spec ||
    spec.mode !== setup.mode ||
    spec.players.length !== setup.players.length ||
    spec.teamFactions.length !== setup.teamFactions?.length ||
    !spec.teamFactions.every(
      (f, i) =>
        f === setup.teamFactions[i] &&
        spec.players[i].human === setup.players[i].human &&
        i === setup.players[i].team &&
        !setup.players[i].skirmishFaction
    )
  )
    return null;
  const card = warCards.find(c => c.id === state.id);
  const kind = state.id === 'weekly' ? cycle[spec.warGame.week % cycle.length] : state.id;
  return { card, setup: spec, kind, state: spec.warGame };
}

const empire = ['Star_Destroyer', 'Tartan_Patrol_Cruiser', 'TIE_Fighter_Squadron'];
const rebel = ['Calamari_Cruiser', 'Corellian_Corvette', 'A_Wing_Squadron'];
export const waves = [[rebel[1], rebel[2]], [rebel[0]], [rebel[1], rebel[1], rebel[2]]];
export function scenarioFleets(spec) {
  switch (spec.kind) {
    case 'draft':
      return [drafts.flatMap((d, i) => Array(spec.state.counts[i]).fill(d.type)), [rebel[0], rebel[2]]];
    case 'duel':
      return [[empire[0]], [rebel[0]]];
    case 'standoff':
      return [empire, rebel, ['Vengeance_Frigate', 'Crusader_Gunship', 'Crusader_Gunship']];
    case 'endurance':
      return [[...empire, empire[1]], []];
    case 'rush':
      return [
        [empire[1], empire[1], empire[2]],
        [rebel[1], rebel[1], rebel[2]]
      ];
    case 'uncharted':
      return [
        [empire[1], empire[2]],
        [rebel[1], rebel[2]]
      ];
    default:
      return [empire, rebel];
  }
}

export function bankSalvage(totals, occupants, dt) {
  for (const at of occupants) if (at.size === 1) totals[at.values().next().value] += dt;
  const a = totals[0],
    b = totals[1];
  return Math.max(a, b) >= salvageGoal && a !== b ? (a > b ? 0 : 1) : null;
}

export function seriesText(first, won) {
  const wins = Number(first === 'won') + Number(won);
  return wins === 2 ? 'Series won · 2–0' : wins === 1 ? 'Series drawn · 1–1' : 'Series lost · 0–2';
}
