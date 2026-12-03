// Used by check-surface-garrison.cjs inside its disposable mounted campaign.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
module.exports = async function checkSockets(page, frame) {
  await frame.waitForFunction(() => {
    const s=game.surfaceCommand, points=s.groundRows.filter(r=>r.kind==='capture');
    return points.length && points.every(r=>s.field.figures.get(r.key)?.measure);
  });
  const points=await frame.evaluate(()=>{
    const s=game.surfaceCommand;
    return s.groundRows.filter(r=>r.kind==='capture').map(r=>{
      const figure=s.field.figures.get(r.key),pin=s.nodes.get(r.key);
      return [r.purpose,figure.resolvedFile || 'survey beacon',figure.root.visible,pin.tagName,pin.dataset.target];
    });
  });
  assert(points.every(([,file,visible,tag,target])=>file && visible && tag==='SPAN' && target==='false'));
  console.log('Fixed landmarks:',[...new Set(points.map(p=>p.slice(0,2).join(': ')))].join(', '));
  const keys=await frame.evaluate(()=>{
    const s=game.surfaceCommand;
    const source=kind=>s.groundRows.find(r=>r.kind===kind && r.record && !r.site.fixed && s.field.figures.get(r.key)?.measure && document.elementFromPoint(r.x,r.y)?.closest('.sc-pin')===s.nodes.get(r.key)).key;
    return [source('unit'),source('building')];
  });
  const pin=k=>frame.locator(`.sc-pin[data-key="${k}"]`);
  for(const [i,key] of keys.entries()) {
    const b=pin(key),sign=b.locator('.sc-piece > .portrait-insignia');
    await sign.waitFor();
    const state=()=>b.evaluate(n=>({ring:getComputedStyle(n.piece,'::before').opacity,held:n.dataset.held,cover:[...n.querySelectorAll('.sc-glyph,.sc-pad-portrait,.sc-no-model')].some(e=>e.getClientRects().length>0)}));
    await page.mouse.move(1,1);assert.equal((await state()).cover,false);
    await b.hover();assert.equal((await state()).cover,false);
    await b.press('Enter');assert.equal(await b.getAttribute('data-selected'),'true');assert.equal((await state()).cover,false);
    await b.hover();await page.mouse.down();assert.equal((await state()).held,'true');assert.equal((await state()).ring,'1');
    const valid=await frame.locator('.sc-pin[data-target="true"]').evaluateAll(ns=>ns.map(n=>n.dataset.kind));
    assert(valid.length && valid.every(k=>k===(i?'building':'unit')));
    const box=await b.boundingBox();await page.mouse.move(box.x+box.width/2+20,box.y+box.height/2-11,{steps:4});
    await frame.waitForFunction(key=>{const s=game.surfaceCommand,n=s.nodes.get(key);return s.drag?.moving && n?.piece?.style.translate && n.piece.style.translate!=='0px 0px';},key);
    assert.equal((await state()).cover,false);assert(await sign.isVisible());
    if (!i) await page.screenshot({path:join(tmpdir(),'surface-held-company.png')});
    await page.keyboard.press('Escape');await page.mouse.up();
    assert.equal((await state()).held,undefined);assert.equal(await b.evaluate(n=>n.piece.style.translate),'');
    assert.equal(await frame.locator('.sc-pin[data-target="true"]').count(),0);
    if(process.env.SURFACE_OPENING){
      // The ordinary stock opening has actual empty sockets of both kinds.
      await b.hover();await page.mouse.down();
      const target=await frame.evaluate(key=>{
        const s=game.surfaceCommand;window.socketCheckRecord=s.byKey.get(key).record;
        return s.groundRows.find(r=>!r.record && s.nodes.get(r.key)?.dataset.target==='true' && document.elementFromPoint(r.x,r.y)?.closest('.sc-pin')===s.nodes.get(r.key))?.key;
      },key);
      assert(target,'unoccupied compatible socket');
      const dest=await pin(target).boundingBox();
      await page.mouse.move(dest.x+dest.width/2,dest.y+dest.height/2,{steps:7});
      await frame.waitForFunction(key=>game.surfaceCommand.nodes.get(key)?.classList.contains('sc-drop-over'),target);
      await page.mouse.up();
      assert(await frame.evaluate(key=>{const r=game.surfaceCommand.byKey.get(key);return r.record===window.socketCheckRecord && r.record.markerId===r.marker.id;},target));
    }
  }
  await require('./check-reservation-card.cjs')(page,frame);
  const foundation=frame.locator('.sc-pin[data-empty="true"][data-kind="building"][data-fixed="false"]').first();
  assert.equal(await foundation.getAttribute('data-glyph'),'foundation');
  assert.equal(await foundation.evaluate(n=>getComputedStyle(n,'::after').borderRadius),'50%');
  await page.screenshot({path:join(tmpdir(),'surface-placement-sockets.png')});
  if (process.env.SURFACE_OPENING) {
    await page.setViewportSize({width:390,height:844});
    await frame.waitForFunction(()=>game.surfaceCommand.field.w===390);
    assert(await pin(keys[0]).isVisible());
    await require('./check-reservation-card.cjs')(page,frame,true);
    await page.screenshot({path:join(tmpdir(),'surface-placement-sockets-narrow.png')});
  }
};
