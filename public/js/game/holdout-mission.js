import { db } from '../gamedata.js';
import { orderAttack } from './orders.js';
import { action, element, field } from './operationsetup.js';
import { makeChallenge, challengeIssue, challengeCompatibility } from './battle-challenges.js';

export const holdoutTypes = { Empire: 'Tartan_Patrol_Cruiser', Rebel: 'Corellian_Corvette' };
const durationChoices = [45, 75, 120],
  waveChoices = [1, 2, 3, 4];
export const readHoldoutRules = v =>
  v && Object.keys(v).length === 2 && durationChoices.includes(v.duration) && waveChoices.includes(v.waves)
    ? { duration: v.duration, waves: v.waves }
    : null;
export function missionIssue(data) {
  if (!data || Object.keys(data).length !== 3 || data.format !== 'swr-holdout-1' || !readHoldoutRules(data.rules))
    return 'Not a supported Holdout mission.';
  return challengeIssue(data.battle);
}
export async function readMission(file) {
  if (file.size > 64 * 1024) throw Error('Mission file is too large.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw Error('Could not read this mission.');
  }
  const issue = missionIssue(data);
  if (issue) throw Error(issue);
  return data;
}
export function missionBuilder({ setup, eligible, mount, maps, factions, selected, start }) {
  const root = element('details', 'us-disclosure');
  const title = element('summary', '', 'Mission builder · Holdout');
  const status = element('p', 'op-origin');
  status.setAttribute('role', 'status');
  let duration = 75,
    waves = 3,
    imported;
  const build = async () => {
    const draft = setup();
    if (!eligible(draft)) throw Error('Choose stock FoC Abregado Rae with one Rebel and one Empire seat.');
    const battle = makeChallenge(draft, await mount());
    if (!battle) throw Error('Invalid battle setup.');
    return { format: 'swr-holdout-1', battle, rules: { duration, waves } };
  };
  const launch = async data => {
    const issue = challengeCompatibility(data.battle, await mount(), maps(), factions, selected());
    if (issue || !eligible(data.battle.setup)) throw Error(issue || 'Select stock FoC Abregado Rae first.');
    if (root.isConnected && !root.closest('.op-setup')?.inert) start({ ...data.battle.setup, holdout: data.rules });
  };
  const run = fn => async () => {
    try {
      await fn();
    } catch (error) {
      status.textContent = error.message;
    }
  };
  const load = element('input');
  load.type = 'file';
  load.accept = '.swrmission';
  load.setAttribute('aria-label', 'Open Holdout mission');
  const playFile = action(
    'Play imported mission',
    run(() => launch(imported))
  );
  playFile.disabled = true;
  load.onchange = run(async () => {
    imported = null;
    playFile.disabled = true;
    const file = load.files?.[0];
    if (!file) return;
    const data = await readMission(file);
    if (load.files?.[0] !== file) return;
    imported = data;
    status.textContent = `Imported: ${data.rules.duration}s, ${data.rules.waves} waves. Select the matching battlefield before launch.`;
    playFile.disabled = false;
  });
  root.append(
    title,
    element('p', 'op-origin', 'Defend your station until the timer expires. Losing it ends the mission.'),
    field(
      'Survival time',
      durationChoices.map(n => [n, `${n} seconds`]),
      duration,
      n => (duration = +n)
    ),
    field(
      'Enemy waves',
      waveChoices.map(n => [n, `${n} waves`]),
      waves,
      n => (waves = +n)
    ),
    action(
      'Play Holdout',
      run(async () => launch(await build()))
    ),
    action(
      'Download Holdout mission',
      run(async () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(await build())], { type: 'application/json' }));
        const link = element('a');
        link.href = url;
        link.download = 'holdout.swrmission';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })
    ),
    load,
    playFile,
    status
  );
  return root;
}

export function holdoutResult(dead, elapsed, duration) {
  return dead ? 'lost' : elapsed >= duration ? 'won' : null;
}
export class Holdout {
  constructor(game, rules) {
    this.game = game;
    this.rules = rules;
    const w = game.world;
    this.enemy = w.players.find(p => p.id >= 0 && p.team !== game.human.team);
    this.station = game.human.station;
    this.at = this.enemy.spawn || this.enemy.team.spawnPoints[0];
    if (!this.station || !this.at) throw Error('Holdout requires both authored bases.');
    this.start = w.time;
    this.sent = 0;
    w.aiSuspended = true;
    w.scenarioVictory = true;
  }
  mount(parent) {
    this.node = element('div', 'convoy-run-readout');
    parent.append(this.node);
    this.paint(0);
  }
  paint(elapsed) {
    if (!this.node) return;
    const text = `Holdout · Protect your station · ${Math.max(0, Math.ceil(this.rules.duration - elapsed))}s · Wave ${this.sent}/${this.rules.waves}`;
    if (this.node.textContent !== text) this.node.textContent = text;
  }
  step() {
    if (this.outcome) return;
    const g = this.game,
      w = g.world,
      elapsed = w.time - this.start;
    // A native station upgrade replaces the entity; only destruction fails the objective.
    const current = g.human.station;
    if (current && current !== this.station && !current.dead) {
      const previous = this.station;
      this.station = current;
      for (const u of w.units) if (u.player === this.enemy && u.order.target === previous && !u.dead) orderAttack([u], current);
    }
    this.outcome = holdoutResult(this.station.dead, elapsed, this.rules.duration);
    if (this.outcome) {
      w.winner = this.outcome === 'won' ? g.human.team : this.enemy.team;
      g.gameOver(w.winner, true);
      return;
    }
    if (this.sent < this.rules.waves && elapsed >= ((this.sent + 1) * this.rules.duration) / (this.rules.waves + 1)) {
      this.sent++;
      const h = Math.atan2(this.station.y - this.at.y, this.station.x - this.at.x);
      const type = db.type(holdoutTypes[this.enemy.factionName]);
      for (const i of [-1, 1]) {
        const u = w.spawn(type, this.enemy, this.at.x - 280 * i * Math.sin(h), this.at.y + 280 * i * Math.cos(h), h, { hyperspace: true });
        if (u) orderAttack([u], this.station);
      }
    }
    this.paint(elapsed);
  }
  destroy() {
    this.node?.remove();
  }
}
