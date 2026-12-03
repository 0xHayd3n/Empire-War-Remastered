// Live companion to the fixed-tick Kuat check. This issues only pointer input;
// the accepted order and position are read back from the space worker's mirror.
const assert = require('node:assert/strict');
const id = 53;
const readout = 'Now: Move · 0 queued';
const limits = { pick: 40, displacement: 300, idleSeconds: 10, closest: 125 };

exports.checkLiveMove = async function checkLiveMove(page, frame, old, preset) {
  const offset = old ? { x: 0, y: 0 } : await page.locator('#game').boundingBox();
  assert(offset, 'The mounted game frame is not visible');
  const click = (point, button = 'left') => page.mouse.click(offset.x + point.x, offset.y + point.y, { button });
  await frame.locator('#cmdbar:visible').waitFor();

  const opening = await frame.evaluate(
    ({ id, type }) => {
      const { human, world: w, mirror, ui } = game;
      const u = w.squads.find(q => q.id === id && !q.dead && !q.hyper && q.player === human && q.type.name === type);
      if (!u || u.order.kind !== 'idle' || ui.selection.length) throw Error('The pinned opening squadron is not idle and unselected');
      const workerId = mirror.toW.get(u);
      if (workerId === undefined) throw Error('The opening squadron has no worker ID');
      const box = document.querySelector('#minimap').getBoundingClientRect();
      return {
        workerId,
        minimap: {
          x: box.left + ((u.x - w.min.x) / (w.max.x - w.min.x)) * box.width,
          y: box.top + ((w.max.y - u.y) / (w.max.y - w.min.y)) * box.height
        }
      };
    },
    { id, type: preset.type }
  );
  await click(opening.minimap); // recenter only; the move is ordered on the battlefield

  const aim = await frame
    .waitForFunction(
      id => {
        const g = game,
          u = g.world.squads.find(q => q.id === id);
        if (!u) return false;
        const p = g.ui.screenOf(u);
        return !p.behind && document.elementFromPoint(p.x, p.y) === g.renderer.dom && g.ui.pick(p.x, p.y) === u && p;
      },
      id,
      { timeout: 6000 }
    )
    .then(h => h.jsonValue());
  await click(aim);
  await frame.waitForFunction(id => game.ui.selection.length === 1 && game.ui.selection[0].id === id, id, { timeout: 5000 });

  const start = await frame.evaluate(target => {
    const g = game,
      [u] = g.ui.selection;
    const goal = g.renderer.project(...target, 0, {});
    if (goal.behind || document.elementFromPoint(goal.x, goal.y) !== g.renderer.dom || g.ui.pick(goal.x, goal.y))
      throw Error('The pinned destination is not open space on the battlefield canvas');
    return { goal, pos: [u.x, u.y], time: g.world.time, records: g.mirror.stats.records };
  }, preset.target);
  assert(Math.hypot(start.pos[0] - preset.origin[0], start.pos[1] - preset.origin[1]) <= 120, 'The squadron left the pinned opening area');
  await click(start.goal, 'right');

  const motion = await frame.evaluate(
    async ({ workerId, start, idleLimit, readout }) => {
      const g = game,
        mirror = g.mirror;
      const node = document.querySelector('.space-order-readout');
      const deadline = performance.now() + 25000;
      let order, idle, hud;
      let closest = Infinity;
      return new Promise((resolve, reject) => {
        const sample = () => {
          try {
            const u = mirror.byW.get(workerId),
              { time } = g.world,
              records = mirror.stats.records;
            if (!u || u.dead || g.ui.selection.length !== 1 || u !== g.ui.selection[0]) throw Error('Lost the selected squadron');
            if (!order && u.order.kind === 'move' && records > start.records) order = { x: u.order.x, y: u.order.y, time, records };
            if (order) {
              if (!node?.hidden && node?.querySelector('[role="status"]')?.textContent === readout) hud = readout;
              if (u.order.kind === 'idle') {
                idle ??= { x: u.x, y: u.y, time, records };
                closest = Math.min(closest, Math.hypot(u.x - order.x, u.y - order.y));
                if (time >= idle.time + 1) {
                  resolve({
                    order,
                    idle,
                    closest,
                    records,
                    hud,
                    hiddenAfterIdle: node?.hidden,
                    frameCount: g.renderer.renderer.fiberFrames
                  });
                  return;
                }
              } else if (idle || u.order.kind !== 'move') throw Error(`Unexpected order: ${u.order.kind}`);
            }
            if (!order && time > start.time + 2) throw Error('The worker did not acknowledge a move');
            if (order && !idle && time > order.time + idleLimit) throw Error('The order did not return to idle in time');
            if (performance.now() > deadline) throw Error('The worker or renderer stopped advancing during the move');
            requestAnimationFrame(sample);
          } catch (error) {
            reject(error);
          }
        };
        requestAnimationFrame(sample);
      });
    },
    { workerId: opening.workerId, start, idleLimit: limits.idleSeconds, readout }
  );

  const { order, idle } = motion;
  const pickError = Math.hypot(order.x - preset.target[0], order.y - preset.target[1]);
  const displacement = Math.hypot(idle.x - start.pos[0], idle.y - start.pos[1]);
  assert(pickError <= limits.pick, `The worker accepted a destination ${pickError} units from the pinned click`);
  assert(idle.records > order.records && motion.records > idle.records, 'Worker records did not advance through the idle transition');
  assert(displacement >= limits.displacement, `The squadron only traveled ${displacement} units`);
  assert(motion.closest <= limits.closest, `The squadron stayed ${motion.closest} units from the accepted destination`);
  if (!old) {
    assert.equal(motion.hud, readout, 'The movement order was not shown in the HUD');
    assert.equal(motion.hiddenAfterIdle, true, 'The movement readout did not clear after idle');
  }
  return { unit: { id, type: preset.type, workerId: opening.workerId }, start, ...motion, pickError, displacement };
};
