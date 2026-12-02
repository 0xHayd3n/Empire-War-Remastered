// A selected land squad keeps its selection ring and team anchor only while the model it stands for is on the
// field. Scripts hide a unit without clearing selection (`Hide` in scripts.js, DEPLOY_TROOPERS in landabilities)
// by setting `scriptHidden`; fog and net replacement conceal it through `seen === false` and `netHidden`. Hiding
// the model used to leave its ring floating on an empty patch of ground, and a concealed member of a partly
// visible squad pulled the team anchor off its visible members. Presentation only: selection flags and
// simulation state stay untouched, and the ring follows the visible members and returns on reveal.
import assert from 'node:assert/strict';

const { LandGame } = await import('../public/js/game/landgame.js');

const END = Symbol('rings end');
const unit = (x, flags = {}) => ({
  x,
  y: 100,
  z: 0,
  side: 0,
  aimZ: 2,
  type: { num: (n, f) => f, str: () => '' },
  ...flags
});

// Run only the selection-ring pass of drawMarks and collect the x of every submitted ring. `end()` throws its
// own sentinel so the rest of drawMarks (bolts, shadows) never runs; anything else is a real failure.
function ringsFor(world, me = 0) {
  const xs = [];
  const state = {
    world: { ally: (side, me) => side === me, ...world },
    me,
    terrain: { size: 2, heights: [0, 0, 0, 0] },
    teamMark: LandGame.prototype.teamMark,
    teamRing: LandGame.prototype.teamRing,
    drawHighlights: LandGame.prototype.drawHighlights,
    drawHealRanges: LandGame.prototype.drawHealRanges,
    selRings: {
      begin() {},
      add(x) {
        xs.push(x);
      },
      end() {
        throw END;
      }
    }
  };
  try {
    LandGame.prototype.drawMarks.call(state);
  } catch (e) {
    if (e !== END) throw e;
  }
  return xs;
}

const squad = (members, selected = true) => ({ selected, _teamType: { num: (name, fallback) => name === 'Select_Box_Scale' ? 50 : fallback }, members });

// The reported case: a standalone, script-hidden unit that is still selected, beside a selected squad that hides
// one of its two members. The hidden standalone unit must not draw, and the squad anchor must sit on its visible
// member instead of between the visible and the concealed one.
{
  const standalone = unit(40, { scriptHidden: true, holder: { visible: false } }),
    visible = unit(100),
    hidden = unit(240, { scriptHidden: true, holder: { visible: false } });
  standalone.squad = squad([standalone], true);
  standalone.squad._teamType = null;
  visible.squad = hidden.squad = squad([visible, hidden]);
  const world = { units: [standalone, visible, hidden] };
  assert.deepEqual(ringsFor(world), [100], 'a hidden unit draws no ring and its squad anchors on visible members');
  assert.deepEqual(ringsFor(world), [100], 'redraw is stable, no accumulation');
  assert.equal(standalone.squad.selected, true, 'selection is retained while the unit is script-hidden');
  assert.equal(standalone.scriptHidden, true, 'drawMarks does not clear the hide');
}

// A lone script-hidden selected unit: nothing on the ground until it is revealed, then its ring returns without
// another selection click.
{
  const u = unit(40);
  u.squad = { selected: true, _teamType: null, members: [u] };
  const world = { units: [u] };
  u.scriptHidden = true;
  u.holder = { visible: false };
  assert.deepEqual(ringsFor(world), [], 'no ring for a concealed lone unit');
  u.scriptHidden = false;
  u.holder.visible = true;
  assert.deepEqual(ringsFor(world), [40], 'ring returns on reveal');
  u.scriptHidden = true;
  assert.deepEqual(ringsFor(world), [], 'ring hides again on a repeat hide');
}

// Fog concealment and net replacement conceal the model the same way; both follow the same gate.
{
  const u = unit(40);
  u.squad = { selected: true, _teamType: null, members: [u] };
  const world = { units: [u] };
  u.seen = false;
  assert.deepEqual(ringsFor(world), [], 'no ring while fog says unseen');
  u.seen = undefined;
  assert.deepEqual(ringsFor(world), [40], 'seen undefined is ordinary visibility');
  u.netHidden = true;
  assert.deepEqual(ringsFor(world), [], 'no ring while the net replaced the model');
  u.netHidden = false;
  assert.deepEqual(ringsFor(world), [40], 'ring returns when the model returns');
}

// Fully concealed squad: no anchor at all; revealing one member puts the anchor on it; revealing both averages
// over the members that are actually on the field. A visible ally still draws, and an unselected squad stays off.
{
  const a = unit(100),
    b = unit(240);
  a.squad = b.squad = squad([a, b]);
  const world = { units: [a, b] };
  a.scriptHidden = b.scriptHidden = true;
  assert.deepEqual(ringsFor(world), [], 'all hidden draws nothing');
  a.scriptHidden = false;
  assert.deepEqual(ringsFor(world), [100], 'anchor follows the one visible member');
  b.scriptHidden = false;
  assert.deepEqual(ringsFor(world), [170], 'anchor averages visible members only');
  a.squad.selected = b.squad.selected = false;
  assert.deepEqual(ringsFor(world), [], 'unselected squads draw nothing');
  a.squad.selected = b.squad.selected = true;
  const ally = unit(300);
  ally.squad = { selected: true, _teamType: null, members: [ally] };
  world.units.push(ally);
  assert.deepEqual(ringsFor(world), [170, 300], 'a normal selected ally still draws its own ring');
  assert.equal(ally.seen, undefined, 'drawMarks does not write visibility state');
}
