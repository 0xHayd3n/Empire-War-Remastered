// Follow the normal Space Battlefront controls to the nearest ready pad.
// Geometry is read only to choose keys; the fixture never moves the avatar.
const assert = require('node:assert/strict');

exports.walkAndBoard = async ({ page, frame, ui }) => {
  const hangarCard = ui.locator('.ss-ship:visible').filter({ has: ui.getByText('Hangar', { exact: true }) });
  await hangarCard.first().click({ timeout: 50000 });
  await ui.locator('.ss-launch:visible:enabled').click();
  await frame.waitForFunction(() => game.spaceShooter.state === 'foot', undefined, { timeout: 17000 });
  const start = await frame.evaluate(() => {
    const { x, y, P } = game.spaceShooter.foot;
    return { x, y, P };
  });
  for (let n = 0; n < 70; n++) {
    const move = await frame.evaluate(() => {
      const F = game.spaceShooter.foot, H = F.H;
      if (F.near >= 0) return { near: F.near };
      const p = H.slots.filter((_, i) => H.ready(i)).sort((a, b) => Math.hypot(a.x - F.x, a.y - F.y) - Math.hypot(b.x - F.x, b.y - F.y))[0];
      if (!p) return null;
      const dx = p.x - F.x, dy = p.y - F.y, c = Math.cos(F.yaw), s = Math.sin(F.yaw);
      const f = c * dx + s * dy, side = s * dx - c * dy;
      return { key: Math.abs(f) > Math.abs(side) ? f > 0 ? 'w' : 's' : side > 0 ? 'd' : 'a' };
    });
    if (move?.near >= 0) break;
    if (!move) { await page.waitForTimeout(200); continue; }
    await page.keyboard.down(move.key);
    try { await page.waitForTimeout(300); } finally { await page.keyboard.up(move.key); }
  }
  const pad = await frame.evaluate(() => {
    const F = game.spaceShooter.foot;
    return { i: F.near, x: F.x, y: F.y, team: game.human.team.id };
  });
  assert(pad.i >= 0 && Math.hypot(pad.x - start.x, pad.y - start.y) > start.P, JSON.stringify({ start, pad }));
  await page.keyboard.press('e');
  await frame.waitForFunction(i => {
    const s = game.spaceShooter, n = game.spaceNet;
    return s.state === 'fly' && s.home?.i === i && n.own !== null && !!s.me?.obj?.visible && !!(s.me.seenBy & game.world.viewer.bit);
  }, pad.i, { timeout: 25000, polling: 100 });
  return pad;
};
