import { BUILD } from '../build.js';
import { contentDifferences, contentNow, loadContent } from '../content.js';
import { stageStart } from './transit.js';
import { isPlainObject } from './plainobject.js';

export const REPLAY_FORMAT = 'sw-revival-replay';
export const REPLAY_EXT = '.swrreplay';
const REPLAY_VERSION = 3; // v1: legacy, v2: ramming, v3: ordinary physical motion and projectile contacts
const LOG_TIMEOUT_MS = 5000;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

const plainSetup = setup =>
  JSON.parse(
    JSON.stringify(setup, (key, value) =>
      value && typeof value === 'object' && !Array.isArray(value) && !isPlainObject(value) ? undefined : value
    )
  );

export function replayUnavailableReason(game) {
  if (!game || game.setup?.attract) return 'not in a battle';
  if (game.galactic) return 'galactic campaigns are not recorded';
  if (game.landBattle) return 'land battles are not recorded yet';
  if (game.setup?.net) return 'multiplayer battles are not recorded (see the multiplayer files)';
  if (game.setup?.campaign || game.setup?.linkedTactical) return 'campaign battles are not recorded';
  if (game.setup?.restore) return 'the battle was loaded from a save';
  if (!game.mirror) return 'the battle is not running on the battle thread';
  if (!game.recording) return 'space skirmish recording is switched off in Settings';
  return null;
}

export async function captureReplay(game) {
  if (replayUnavailableReason(game)) return null;
  const log = await Promise.race([game.mirror.replayLog(), new Promise(done => setTimeout(() => done(null), LOG_TIMEOUT_MS))]);
  if (!log?.inputs) return null;
  const { net, restore, replay, ...setup } = game.setup;
  return {
    format: REPLAY_FORMAT,
    version: REPLAY_VERSION,
    build: BUILD,
    saved: new Date().toISOString(),
    content: contentNow(),
    setup: plainSetup(setup),
    until: log.step,
    ...(game.setup.replay?.takeover && !game.replayTakeoverWaiting ? { forkStep: game.setup.replay.until } : {}),
    inputs: log.inputs,
    checks: log.checks,
    timeline: log.timeline || []
  };
}

export function validateReplay(replay) {
  if (!replay || replay.format !== REPLAY_FORMAT) return 'That file is not a battle replay.';
  if (replay.version > REPLAY_VERSION) return 'That replay was made by a newer version of the game.';
  if (!replay.setup || !Array.isArray(replay.inputs) || !Number.isFinite(replay.until) || !Number.isFinite(replay.setup.seed))
    return 'That replay is incomplete.';
  return null;
}

export async function readReplayFile(file) {
  if (!file.name.toLowerCase().endsWith(REPLAY_EXT)) return null;
  if (file.size > MAX_FILE_BYTES) throw new Error('That file is too large to be a replay.');
  let replay;
  try {
    replay = JSON.parse(await file.text());
  } catch {
    throw new Error('That replay could not be read.');
  }
  const why = validateReplay(replay);
  if (why) throw new Error(why);
  return replay;
}

export async function replayContentWarning(replay) {
  const differences = contentDifferences(replay.content, await loadContent());
  if (!differences.length) return null;
  const shown = differences.slice(0, 3).join(', ') + (differences.length > 3 ? ` and ${differences.length - 3} more` : '');
  return `This replay was recorded with a different setup: ${shown}. It will not play back the same. Play it anyway?`;
}

export function startReplay(replay, moment = null) {
  const until = moment ? Math.min(replay.until, Math.max(1, moment.until)) : replay.until;
  const forkStep = replay.forkStep;
  return stageStart({
    ...replay.setup,
    replay: {
      inputs: replay.inputs,
      checks: replay.checks || [],
      until,
      ...(!moment?.takeover && Number.isSafeInteger(replay.until) && replay.until >= 1 ? {
        review: {
          end: replay.until, version: replay.version, build: replay.build, saved: replay.saved, content: replay.content,
          // Export the recorded setup, not the settings normalized by the running game.
          setup: replay.setup,
          ...(Number.isSafeInteger(forkStep) && forkStep >= 1 && forkStep < replay.until ? { forkStep } : {}),
          timeline: replay.timeline || [], bookmarks: Array.isArray(replay.bookmarks) ? replay.bookmarks.slice(0, 24) : [], viewer: moment?.viewer
        }
      } : {}),
      ...(moment ? { focus: { x: moment.x, y: moment.y }, ...(moment.takeover ? { takeover: true } : {}) } : {})
    }
  });
}

export function downloadReplay(replay, name = 'battle-original') {
  const url = URL.createObjectURL(new Blob([JSON.stringify(replay)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name + REPLAY_EXT;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
