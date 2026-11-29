// Real campaign and real rendering in the mounted Universal window. Compare the
// submitted frame with and without each occupied miniature, not just scene nodes.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    if (!process.env.SURFACE_GPU) await page.addInitScript(()=>sessionStorage.setItem('swr-webgpu-dropped','1'));
    await page.goto('http://127.0.0.1:8590/');
    const ui=page.frameLocator('#game');
    for (const id of ['TITLE_PLAY','IDC_MAIN_MENU_SINGLE_PLAYER_GAMES','IDC_CUSTOM_CAMPAIGN_BUTTON']) await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board=ui.locator('.uc-atlas');await board.getByRole('button',{name:/Equal Footing/}).click();await board.locator('.uc-start').click();
    const frame=page.frames().find(f=>f.parentFrame()===page.mainFrame());
    await frame.waitForFunction(()=>window.game?.story&&game.view,null,{timeout:120000});
    const planet=await frame.evaluate(async overflow=>{
      game.storyDialog?.close();game.userPaused=game.paused=true;
      const ps=game.galaxy.planets,home=ps.find(p=>p.owner===game.me&&p.groundStructures.length&&p.garrison.length&&p.type.str('Land_Tactical_Map'));
      let p=home;
      if (overflow) {
        const {loadMapLayoutHeader}=await import('/js/ted.js'),{layoutMarkerGroups}=await import('/js/game/baselayoutdata.js');
        p=ps.find(p=>['Naboo','Endor','Bestine','Eriadu','Bonadan','Taris'].includes(p.type.name));
        const n=layoutMarkerGroups((await loadMapLayoutHeader(p.type.str('Land_Tactical_Map'))).markers).units.length;
        if (!n||n>=10) throw Error('Expected a real stock battlefield with fewer than ten sites.');
        const {db}=await import('/js/gamedata.js');
        p.owner=game.me;p.garrison=Array.from({length:n+1},(_,i)=>({type:i===n ? db.type('General_Veers_Team') : i===1 ? db.type('Mon_Mothma_Team') : home.garrison[i%home.garrison.length].type,owner:game.me}));
      }
      game.zoomIn(p.index);return p.type.name;
    },!process.env.SURFACE_OPENING);
    await frame.waitForFunction(()=>game.surfaceCommand?.field?.relief.mesh);
    await frame.evaluate(()=>game.surfaceCommand.setGround(true));
    await frame.waitForFunction(()=>game.surfaceCommand.field.blend>=1&&game.surfaceCommand.groundRows.some(r=>r.record));
    await frame.waitForFunction(()=>[...game.surfaceCommand.field.figures.values()].some(f=>f.measure));
    const results=await frame.evaluate(async()=>{
      const {Raycaster,Vector3}=await import('three');
      const s=game.surfaceCommand,f=s.field,p=s.planet,renderer=game.renderer;
      await f.prepareDetail();
      const cv=document.createElement('canvas');cv.width=renderer.domElement.width;cv.height=renderer.domElement.height;
      const ctx=cv.getContext('2d',{willReadFrequently:true});
      async function shot(){const gpu=renderer.readNext?.();f.render(renderer);renderer.endFrame?.();if(gpu)return (await gpu).data;ctx.drawImage(renderer.domElement,0,0);return ctx.getImageData(0,0,cv.width,cv.height).data;}
      await shot();await renderer.settle?.();const full=await shot(),rows=[];
      for(const r of s.groundRows.filter(r=>r.record)){
        const fig=f.figures.get(r.key),at=r.marker.pos,ray=new Raycaster(new Vector3(at[0],at[1],100000),new Vector3(0,0,-1));
        const z=ray.intersectObject(f.relief.mesh,false)[0]?.point.z;
        let pixels=0;
        if(fig?.measure){
          fig.root.visible=false;const without=await shot();fig.root.visible=true;
          const x=r.x*cv.width/innerWidth,y=r.y*cv.height/innerHeight, reach=(r.kind==='building'?80:45)*cv.height/innerHeight;
          for(let yy=Math.max(0,Math.floor(y-reach));yy<Math.min(cv.height,y+reach);yy++) for(let xx=Math.max(0,Math.floor(x-reach));xx<Math.min(cv.width,x+reach);xx++) {
            const i=4*(yy*cv.width+xx);if(Math.abs(full[i]-without[i])+Math.abs(full[i+1]-without[i+1])+Math.abs(full[i+2]-without[i+2])>15)pixels++;
          }
        }
        const pin=s.nodes.get(r.key), fallback=pin?.querySelector('.sc-pad-portrait,.sc-no-model');
        const marked=pin?.getAttribute('aria-label')?.includes(r.label) && fallback?.getBoundingClientRect().width>0 && +getComputedStyle(fallback).opacity>0 && (fallback.tagName!=='IMG'||fallback.naturalWidth>0);
        rows.push({kind:r.kind,type:r.record.type.name,file:r.file,pixels,marked,z:at[2],ground:z});
      }
      return {rows,missing:p.garrison.filter(u=>u.owner===p.owner&&!s.groundRows.some(r=>r.record===u)).map(u=>u.type.name)};
    });
    console.log(planet,JSON.stringify(results));
    assert.deepEqual(results.missing,[]);assert(results.rows.every(r=>r.type==='Mon_Mothma_Team' ? !r.file && r.marked : r.pixels>=8),'Each figure must draw at its own position, or have a visible named fallback if its ground model does not exist.');
    await require('./check-placement-sockets.cjs')(page, frame);
    if (!process.env.SURFACE_OPENING) {
      const moved=await frame.evaluate(()=>{
        const s=game.surfaceCommand,get=u=>s.groundRows.find(r=>r.record===u),
          original=s.groundRows.find(r=>r.site?.shared), unit=original.record,
          other=s.groundRows.find(r=>r.kind==='unit'&&r.record&&r.marker.id!==original.marker.id);
        const before=s.planet.garrison.length;
        s.choose(original.key);s.choose(other.key);
        const after=get(unit),ok=after.marker.id===other.marker.id && unit.markerId===other.marker.id && s.planet.garrison.length===before;
        return ok && s.groundRows.filter(r=>r.kind==='unit').every(r=>s.nodes.get(r.key)?.isConnected) && !s.nodes.has(original.key);
      });
      assert(moved,'shared company swaps to the selected real tactical marker without losing its neighbors or leaving a stale pin');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
