import assert from 'node:assert/strict';
import test from 'node:test';
import { SpaceRecorder } from '../public/js/game/spacerecord.js';
import { SpaceMirror } from '../public/js/game/spacemirror.js';

const hull = (id, player) => {
  const unit = { id, player, hardpoints: [] };
  unit.hardpoints = Array.from({ length: 2 }, () => ({ unit, alive: true }));
  return unit;
};

test('a squadron hardpoint order survives the worker mirror, including retargeting on the same hull', () => {
  const teams = [{ id: 0, factionName: 'Empire' }, { id: 1, factionName: 'Rebel' }];
  const players = teams.map(team => ({ id: team.id, team, factionName: team.factionName }));
  const target = hull(6, players[1]), shown = hull(16, players[1]);
  const squad = { id: 1, isSquad: true, player: players[0], fighters: [], dogKey: -1 };
  const copy = { ...squad };
  const rec = new SpaceRecorder({ units: [target], squads: [squad], teams, players });
  const mirror = SpaceMirror.headless({ world: { teams, players } });
  mirror.match(1, copy);
  mirror.match(6, shown);
  const step = () => {
    rec.writeProps();
    mirror.applyProps({ props: rec.props });
    return rec.props.some(([id]) => id === squad.id);
  };
  squad.order = { kind: 'attack', target, hp: target.hardpoints[0] };
  assert.equal(step(), true);
  assert.equal(copy.order.target, shown);
  assert.equal(copy.order.hp, shown.hardpoints[0]);
  assert.equal(step(), false, 'unchanged orders do not send duplicate props');
  squad.order = { ...squad.order, hp: target.hardpoints[1] };
  assert.equal(step(), true, 'a different part is a different order even on the same hull');
  assert.equal(copy.order.hp, shown.hardpoints[1]);
  target.hardpoints[1].alive = false;
  assert.equal(step(), true, 'destroying the target part clears the tracked hardpoint');
  assert.equal(copy.order.hp, undefined);
  squad.order = { kind: 'move', x: 20, y: 50 };
  assert.equal(step(), true);
  assert.equal(copy.order.kind, 'move');
  assert.equal(copy.order.hp, undefined);
});