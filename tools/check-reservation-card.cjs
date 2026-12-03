// Runs inside check-surface-garrison's mounted, disposable campaign.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
module.exports = async function checkReservation(page, frame, narrow = false) {
  const pads = await frame.evaluate(() => {
    const s = game.surfaceCommand, rows = s.groundRows.filter(r => r.reservation);
    return rows.map(r => ({key:r.key, kind:s.nodes.get(r.key).dataset.glyph, title:s.nodes.get(r.key).title,
      ids:r.marker.type.list('Marker_For_Specific_Object_Type'),
      visible:document.elementFromPoint(r.x,r.y)?.closest('.sc-pin') === s.nodes.get(r.key)}));
  });
  assert(pads.length && pads.every(p => !p.title && p.kind !== 'foundation'));
  assert(new Set(pads.map(p=>p.kind)).size >= 2, 'different reserved purposes use different ground marks');
  const p = pads.find(p=>p.visible && p.kind==='tower') || pads.find(p=>p.visible) || pads[0];
  const pin=frame.locator(`.sc-pin[data-key="${p.key}"]`), card=frame.locator('.sc-reservation');
  if (p.visible) await pin.hover(); else await pin.focus();
  await card.waitFor();
  await card.locator('.sc-res-model .surface-portrait').first().waitFor();
  const rows=await card.locator('.sc-res-entry').evaluateAll(ns=>ns.map(n=>({ids:n.choice.ids,
    name:n.querySelector('b').textContent,klass:n.querySelector('.sc-res-class').textContent,
    badge:!!n.querySelector('.sc-res-icon > .portrait-insignia'),portrait:n.querySelector('.sc-res-icon img')?.naturalWidth,
    model:n.querySelector('.surface-portrait')?.naturalWidth})));
  assert.deepEqual(rows.flatMap(r=>r.ids).sort(),p.ids.sort());
  assert(rows.some(r=>r.model && r.portrait && r.badge && r.name && r.klass));
  const bounds=await card.boundingBox(), size=page.viewportSize();
  assert(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=size.width+1 && bounds.y+bounds.height<=size.height+1);
  assert.equal(await pin.getAttribute('aria-describedby'),'sc-reservation-card');
  await page.screenshot({path:join(tmpdir(),`surface-reservation-${narrow?'phone':'desktop'}.png`)});
  await page.keyboard.press('Escape'); assert.equal(await card.isVisible(),false);
  await pin.focus(); await pin.press('Enter'); await card.waitFor();
  const ordinary=frame.locator('.sc-pin[data-kind="building"][data-fixed="false"]').first();
  await ordinary.focus(); await card.waitFor({state:'hidden'});
  console.log('Reserved pad:',p.kind,rows.map(r=>[r.name,r.klass,r.ids.length,r.model,r.portrait]));
};
