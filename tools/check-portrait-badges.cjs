// Exercise actual mounted settings and portrait art (no screenshots of mocked cards).
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(60000);
    await page.goto('http://127.0.0.1:8590/');
    const f = page.frameLocator('#game'),
      s = f.getByRole('dialog', { name: 'Settings', exact: true }),
      system = f.getByRole('button', { name: 'System menu' });
    let source = system;
    const profiles = await system.evaluate(async () => await (await fetch('/api/universal/eras')).json());
    const {auditPortraitRoster}=await import('./portrait-roster-audit.mjs');
    for (const p of profiles.filter(x => x.ready)) {
      if (p.id !== 'stock') {
        await source.evaluate(
          (_, id) =>
            parent.postMessage(
              { kind: 'universal-select', id, mode: 'profile-play' },
              document.querySelector('meta[name="swr-universal"]').content
            ),
          p.id
        );
        await f.locator(`meta[name="swr-pack-revision"][content^="${p.id}:"]`).waitFor({ state: 'attached' });
        const back = f.locator('.title-menu [data-id="TITLE_BACK"]:visible'),
          native = f.locator('.dlg [data-id="IDC_OPTIONS"]:visible');
        await back.or(native).first().waitFor();
        if (await back.isVisible()) {
          await back.click();
          source = system;
        } else source = native;
      }
      const gameFrame=page.frames().find(frame=>frame.parentFrame()===page.mainFrame());
      const roster=await gameFrame.evaluate(auditPortraitRoster,{js:'/js/', mounted:true});
      console.log('ROSTER',p.name,JSON.stringify(roster));
      await source.click();
      if (source === system) await f.getByRole('button', { name: 'Settings', exact: true }).click();
      const tab = n => s.getByRole('tab', { name: n, exact: true }).click();
      await tab('Gameplay');
      await tab('UI Layout');
      const opt = s.getByRole('checkbox', { name: 'Portrait class symbols' });
      await opt.focus();
      const glyph = s.locator('.us-portrait-samples .portrait-insignia').first();
      await glyph.waitFor();
      const detail = await glyph.evaluate(n => {
        const tile = n.parentNode,
          a = tile.getBoundingClientRect(),
          b = n.getBoundingClientRect();
        return [
          tile.dataset.portraitClass,
          getComputedStyle(tile).backgroundImage !== 'none',
          Math.abs(b.right - a.right),
          Math.abs(b.bottom - a.bottom),
          getComputedStyle(n).pointerEvents
        ];
      });
      assert(detail[0] && detail[1] && detail[2] < 1 && detail[3] < 1 && detail[4] === 'none', JSON.stringify(detail));
      const sample = s.locator('.us-portrait-samples');
      const original = await sample
        .locator('div')
        .first()
        .evaluate(n => n.style.backgroundImage);
      await opt.uncheck();
      assert(!(await glyph.isVisible()));
      assert.equal(
        await sample
          .locator('div')
          .first()
          .evaluate(n => n.style.backgroundImage),
        original
      );
      await opt.check();
      await glyph.waitFor();
      const legend = s.locator('.portrait-key');
      await legend.locator('summary').click();
      assert((await legend.getByText('Infantry', { exact: true }).count()) > 0);
      const art = s.getByRole('combobox', {name: 'Class symbol artwork'});
      const stamps = () => legend.locator('.portrait-insignia').evaluateAll(nodes => nodes.map(n => getComputedStyle(n,n.ownerDocument.documentElement.classList.contains('word-portrait-badges') ? '::after' : null).backgroundImage));
      const modern = await stamps();
      const expected = await legend.evaluate(async () => Object.keys((await import('/js/game/tacticalsymbols.js')).symbols).length);
      assert.equal(await art.inputValue(),'roleDots');
      assert.equal(modern.length,expected); assert.equal(new Set(modern).size,expected);
      assert(await legend.getByText('Heavy walker',{exact:true}).isVisible());
      if (p.id === 'stock') {
        const small = await legend.evaluate(async () => {
          const {portraitStamp}=await import('/js/game/portraitbadge.js');
          const {symbols}=await import('/js/game/tacticalsymbols.js');
          const keys=Object.keys(symbols);
          // Dots sit inside the plate, so scan the interior only: the clear
          // style's white ring is itself a legitimate run along the dash row.
          const runs=(stamp,pick)=>{const g=stamp.getContext('2d'),n=stamp.width,s=n/32,row=g.getImageData(0,27*s,n,1).data,out=[];let first=-1;
            for(let j=Math.ceil(3.5*s);j<29*s;j++){const i=j*4,on=pick(row[i],row[i+1],row[i+2],row[i+3]);
              if(on&&first<0)first=j;if(!on&&first>=0){out.push((first+j)/2/s);first=-1;}}
            if(first>=0)out.push((first+29*s)/2/s);return out;};
          const white=(r,g,b,a)=>a>200&&r>200&&g>200&&b>200;
          const gold=(r,g,b)=>r>155&&r-b>80&&g-b>28;
          for (const key of keys) {
            const {role,grade}=symbols[key];
            const clear=portraitStamp(key,'roleDots'), solid=portraitStamp(key,'roleDotsSolid');
            if(clear.width!==256 || solid.width!==256) throw Error('Expected full-resolution geometry master');
            for (const [style,stamp,pick] of [['roleDots',clear,white],['roleDotsSolid',solid,gold]]) {
              // An unweighted-only role now uses the full height of its face;
              // ink on this row is its symbol, not a row of weight indicators.
              if(style==='roleDots' && !keys.some(k=>symbols[k].role===role && symbols[k].grade))continue;
              const found=runs(stamp,pick);
              if (found.length!==grade || found.some((cx,i)=>Math.abs(cx-(16+7*(i-(grade-1)/2)))>.4)) throw Error(`Unexpected ${style} dot positions on ${key}: ${found}`);
            }
            // Clear default: transparent face, white ring, and the plate never fills.
            const n=clear.width,s=n/32,all=clear.getContext('2d').getImageData(0,0,n,n).data,
              at=(x,y)=>{const i=(((y*s)|0)*n+((x*s)|0))*4;return [all[i],all[i+1],all[i+2],all[i+3]];};
            if(![[2.25,12],[29.75,12]].every(([x,y])=>at(x,y)[3]===0)) throw Error('Clear style filled its face: '+key);
            if(![[16,1],[16,31],[1,16],[31,16]].every(([x,y])=>{const p=at(x,y);return p[3]>250&&p[0]>244&&p[1]>244&&p[2]>244;})) throw Error('Clear style lost its white outline: '+key);
            let l=n,r=0,t=n,b=0;const weighted=keys.some(k=>symbols[k].role===role&&symbols[k].grade);
            for(let y=3*s;y<(weighted?24:29)*s;y++)for(let x=3*s;x<29*s;x++)if(all[(y*n+x)*4+3]>200){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
            if(Math.max((r-l+1)/(26*s),(b-t+1)/((weighted?20.5:26)*s))<.95)throw Error('Padded role picture: '+key);
            if (grade) {
              const icon=clear.getContext('2d').getImageData(0,0,n,24*s).data, base=portraitStamp(role,'roleDots').getContext('2d').getImageData(0,0,n,24*s).data;
              if (icon.some((v,i)=>v!==base[i])) throw Error('Weight changed the role picture: '+key);
            }
          }
          return [9,15,24].map(size => {
            const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');g.imageSmoothingQuality='high';
            return new Set(keys.map(k=>{g.clearRect(0,0,size,size);g.drawImage(portraitStamp(k,'roleDots'),0,0,size,size);return c.toDataURL();})).size;
          });
        });
        assert.deepEqual(small,[expected,expected,expected]);
        await page.setViewportSize({width:390,height:844});
        await legend.getByText('Heavy walker',{exact:true}).scrollIntoViewIfNeeded();
        await page.setViewportSize({width:1280,height:800});
      }
      await art.selectOption('precisionLine');
      const earlier=await stamps(); assert.equal(new Set(earlier).size,expected); assert(earlier.some(v=>!modern.includes(v)));
      await art.selectOption('legacyPolish');
      const originalPolish=await stamps(); assert.equal(new Set(originalPolish).size,expected); assert(originalPolish.every(v=>!modern.includes(v)));
      await art.selectOption('flatDots');
      const flat=await stamps(); assert.equal(new Set(flat).size,expected); assert(flat.every(v=>!modern.includes(v)));
      await art.selectOption('classic');
      const classic = await stamps();
      assert.equal(new Set(classic).size, 19);
      assert(classic.every(v => v.startsWith('url(') && !modern.includes(v)));
      await art.selectOption('remastered');
      const silhouettes=await stamps();assert.equal(new Set(silhouettes).size,19);
      assert(silhouettes.every(v=>!classic.includes(v) && !modern.includes(v)));
      await art.selectOption('tactical');
      const map = await stamps(); assert.equal(new Set(map).size, expected); assert(map.every(v=>!modern.includes(v)));
      await art.selectOption('databank');
      const databank=await stamps(); assert.equal(new Set(databank).size,expected); assert(databank.every(v=>!modern.includes(v)));
      await art.selectOption('words');
      const words=await stamps(); assert.equal(new Set(words).size,expected); assert(words.every(v=>!modern.includes(v)));
      await art.selectOption('roleDotsSolid');
      const solidBlue = await stamps(); assert.equal(new Set(solidBlue).size,expected); assert(solidBlue.every(v=>!modern.includes(v)));
      await art.selectOption('roleDots');
      assert.deepEqual(await stamps(), modern);
      await legend.locator('summary').click();
      await tab('Space');
      await s.getByRole('combobox', { name: 'Presentation', exact: true }).focus();
      await s.locator('.us-guide[data-scene="layout"]').waitFor();
      const bar = s.frameLocator('.us-guide iframe').locator('#cmdbar');
      await bar.locator('canvas.plate').first().waitFor();
      // A mod need not supply previewable command slots for the initial faction.
      const tiles = bar.locator('.hslot.on');
      const n = await tiles.count();
      for (let i = 0; i < n; i++) await tiles.nth(i).locator('.portrait-insignia').waitFor();
      if (p.id === 'stock') await page.screenshot({ path: join(tmpdir(), 'swr-portrait-badges.png') });
      console.log('PASS', p.name, 'mounted portraits, key, toggle;', n, 'command slots');
      await s.getByRole('button', { name: 'Back', exact: true }).click();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
