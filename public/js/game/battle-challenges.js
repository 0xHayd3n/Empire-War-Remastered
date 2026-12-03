import { contentDifferences } from '../content.js';

export const CHALLENGE_EXT = '.swrchallenge';
const format = 'swr-skirmish-challenge';
const allowed = (value, keys) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(k => keys.includes(k));
const bounded = (n, limit) => Number.isSafeInteger(n) && n >= 0 && n <= limit;
const faction = n => typeof n === 'string' && /^[A-Za-z0-9_ -]{1,96}$/.test(n);
const field = n => typeof n === 'string' && /^[\w .-]{1,120}\.ted$/i.test(n);
const name = n => typeof n === 'string' && n.length > 0 && n.length <= 140;

export function makeChallenge(setup, content) {
  if (
    !setup ||
    setup.campaign ||
    setup.net ||
    setup.restore ||
    setup.replay ||
    setup.instant ||
    setup.spectate ||
    setup.convoyRun ||
    setup.scoutCounters ||
    setup.fighterDrill ||
    setup.holdout ||
    setup.spaceRelays ||
    setup.commanderStyle ||
    setup.skirmishRosters?.length
  )
    return null;
  const { mapFile, credits, popCap, fog, preBuilt, teamFactions, players, planetBattle } = setup;
  const challenge = {
    format,
    version: 1,
    content,
    setup: {
      mode: setup.mode,
      mapFile,
      credits,
      popCap,
      fog: fog !== false,
      preBuilt: preBuilt !== false,
      ...(planetBattle ? { planetBattle: { id: planetBattle.id, authored: !!planetBattle.authored } } : {}),
      teamFactions,
      players: players.map(({ human, team, skirmishFaction, difficulty, color }) => ({
        human: !!human,
        team,
        ...(skirmishFaction ? { skirmishFaction } : {}),
        ...(human ? {} : { difficulty: difficulty || 'medium' }),
        ...(color ? { color } : {})
      }))
    }
  };
  return challengeIssue(challenge) ? null : challenge;
}

export function challengeIssue(card) {
  if (!allowed(card, ['format', 'version', 'content', 'setup']) || card.format !== format || card.version !== 1)
    return 'Not a supported battle challenge.';
  const { content, setup } = card;
  if (
    !allowed(content, ['edition', 'mods']) ||
    !['eaw', 'foc'].includes(content.edition) ||
    !Array.isArray(content.mods) ||
    content.mods.length > 64 ||
    !content.mods.every(
      m =>
        allowed(m, ['name', 'source', 'workshop', 'version', 'packRevision', 'files']) &&
        name(m.name) &&
        ['mounted', 'added'].includes(m.source) &&
        (m.workshop === undefined || (typeof m.workshop === 'string' && /^\d{1,20}$/.test(m.workshop))) &&
        ['version', 'packRevision'].every(k => m[k] === undefined || name(m[k])) &&
        (m.files === undefined || name(m.files) || bounded(m.files, 1e8))
    )
  )
    return 'Invalid game or mod requirements.';
  if (
    !allowed(setup, ['mode', 'mapFile', 'credits', 'popCap', 'fog', 'preBuilt', 'teamFactions', 'players', 'planetBattle']) ||
    (setup.planetBattle !== undefined &&
      (!allowed(setup.planetBattle, ['id', 'authored']) ||
        !faction(setup.planetBattle.id) ||
        typeof setup.planetBattle.authored !== 'boolean')) ||
    setup.mode !== 'space' ||
    !field(setup.mapFile) ||
    !bounded(setup.credits, Number.MAX_SAFE_INTEGER) ||
    !bounded(setup.popCap, Number.MAX_SAFE_INTEGER) ||
    typeof setup.fog !== 'boolean' ||
    typeof setup.preBuilt !== 'boolean' ||
    !Array.isArray(setup.teamFactions) ||
    setup.teamFactions.length !== 2 ||
    !setup.teamFactions.every(faction) ||
    !Array.isArray(setup.players) ||
    setup.players.length < 2 ||
    setup.players.length > 12 ||
    !setup.players.every(
      p =>
        allowed(p, ['human', 'team', 'skirmishFaction', 'difficulty', 'color']) &&
        typeof p.human === 'boolean' &&
        [0, 1].includes(p.team) &&
        (p.skirmishFaction === undefined || faction(p.skirmishFaction)) &&
        (p.human ? p.difficulty === undefined : ['easy', 'medium', 'hard'].includes(p.difficulty)) &&
        (p.color === undefined || (typeof p.color === 'string' && /^#[a-f\d]{6}$/i.test(p.color)))
    ) ||
    setup.players.filter(p => p.human).length !== 1 ||
    new Set(setup.players.map(p => p.team)).size !== 2
  )
    return 'Invalid solo space skirmish setup.';
  return '';
}

export function challengeCompatibility(card, running, maps, factions, selected) {
  const issue = challengeIssue(card);
  if (issue) return issue;
  if (!running) return 'The mounted game requirements could not be read.';
  const diff = contentDifferences(card.content, running);
  if (diff.length) return diff.join(' · ');
  if (
    card.setup.planetBattle?.authored &&
    (selected?.file !== card.setup.mapFile || selected.world?.id !== card.setup.planetBattle.id || !selected.authored)
  )
    return `Select the authored battlefield before opening this challenge: ${card.setup.mapFile}`;
  if (!maps.includes(card.setup.mapFile)) return `Battlefield unavailable: ${card.setup.mapFile}`;
  if ([...card.setup.teamFactions, ...card.setup.players.map(p => p.skirmishFaction).filter(Boolean)].some(f => !factions.includes(f)))
    return 'A required faction is unavailable.';
  return '';
}

export async function readChallenge(file) {
  if (file.size > 64 * 1024) throw Error('Battle challenge is too large.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw Error('Could not read this battle challenge.');
  }
  const issue = challengeIssue(data);
  if (issue) throw Error(issue);
  return data;
}

export function downloadChallenge(card) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'battle-challenge' + CHALLENGE_EXT;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
