// Mounted stock + every ready mod. Launch via the same exact atlas ticket and
// parent navigation as the chooser; never load a stand-alone play.html.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs'), {join} = require('node:path');
async function run(){
  const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const base=process.env.BASE_URL || 'http://127.0.0.1:8590/';
    const discover=await browser.newPage();await discover.goto(base);
    await discover.frameLocator('#game').locator('[data-id="TITLE_PLAY"]').waitFor({timeout:90000});
    const plans=await discover.frames().find(f=>f.parentFrame()===discover.mainFrame()).evaluate(async()=>{
      const {profiles}=await(await fetch('/api/universal/atlas?language=0')).json();
      return profiles.map(p=>{const rows=p.rows.filter(r=>!r.scripted && r.variants.some(v=>p.maps[v.map].worlds.length>1));
        const row = rows.find(r=>r.id==='KnownSmall_Era_1_Rebel') || rows.find(r=>/Equal_Footing/i.test(r.id)) || rows[0] || p.rows.find(r=>r.variants.length);
        return {profile:p.id,name:p.name,row:row.id,target:(row.variants[row.initial]||row.variants[0]).id};});
    });
    await discover.close();
    const requested=process.argv.slice(2);
    for(const plan of plans.filter(p=>!requested.length || requested.includes(p.profile))){
      const page=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce'});
      try {
        page.setDefaultTimeout(120000); await page.goto(base);
        await page.frameLocator('#game').locator('[data-id="TITLE_PLAY"]').waitFor();
        const frame=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
        await frame().evaluate(async plan=>{
          const r=await fetch('/api/universal/atlas/start',{method:'POST',body:JSON.stringify({...plan,language:0,difficulty:'medium',settings:{}})});
          if(!r.ok)throw Error(await r.text());const {ticket}=await r.json();
          parent.postMessage({kind:'universal-start',id:plan.profile,ticket},new URL(document.referrer).origin);
        },plan);
        await page.frameLocator('#game').locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor();
        const f=frame();await f.waitForFunction(()=>window.game?.screenText && game.planetViews?.some(x=>x?.inst));
        const summary=page.frameLocator('#game').locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible');
        if(await summary.isVisible())await summary.click();
        const result=await f.evaluate(async()=>{
          const {setViewOption,viewOptions}=await import('/js/game/viewpreferences.js');
          const g=game, st=g.screenText;g.setUserPaused(true);
          const id=document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0] || 'stock';
          const current=viewOptions.galaxyAnnotations;
          const req={id:'__overlay_check',text:'STANDING STATUS',duration:-1,teletype:false};
          const task={id:'__task_check',text:'Mission prompt',kind:'TASK',duration:20,teletype:false};
          await st.bitmap?.ensure(req.text+task.text);st.show(req);st.show(task);
          const state = m => {setViewOption('galaxyAnnotations',m);st.update(0);g.drawNames(0);
            return {dashboard:st.rows.some(r=>r.id===req.id && !r.el.hidden),task:st.rows.some(r=>r.id===task.id && !r.el.hidden),
              ids:[...g.lastSpots,...g.lastSurfaceSpots].map(s=>s.p),rings:g.ringComp.texture,labels:g.nameHits.length,routes:g.routes.length};};
          const full=state('full');
          g.select(-1);
          const unselected=state('clean');
          if(full.ids.length)g.select(full.ids[0]);
          const clean=state('clean');
          st.show({id:req.id,remove:true});st.show({id:task.id,remove:true});
          return {id,current,full:full.ids.length,clean:clean.ids.length,checks:[full.dashboard,full.task,!clean.dashboard,clean.task,
            JSON.stringify(full.ids)===JSON.stringify(unselected.ids),JSON.stringify(full.ids)===JSON.stringify(clean.ids),full.labels===clean.labels,full.routes===clean.routes],persistent:st.rows.filter(r=>r.indefinite && r.el.hidden).length};
        });
        console.log(plan.name, plan.target,JSON.stringify(result));assert.equal(result.id,plan.profile);assert.equal(result.current,'clean');assert(result.checks.every(Boolean));
        if(process.env.GALAXY_SHOTS){mkdirSync(process.env.GALAXY_SHOTS,{recursive:true});await page.screenshot({path:join(process.env.GALAXY_SHOTS,plan.profile+'-clean.jpg'),quality:88});}
      }finally{await page.close();}
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
