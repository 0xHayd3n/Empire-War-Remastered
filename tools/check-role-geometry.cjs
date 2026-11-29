// Measure bare coverage, not the painted highlight. The master is 32 units wide.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
(async()=>{
  const b=await chromium.launch({channel:'chrome'});
  try {
    const page=await b.newPage();await page.goto('http://127.0.0.1:8590/');
    const {report,sheet}=await page.frameLocator('#game').locator('body').evaluate(async()=>{
      const {solidRoles,solidMask}=await import('/js/game/solidroles.js');
      const {roles}=await import('/js/game/tacticalsymbols.js');
      const board=document.createElement('canvas');board.width=1280;board.height=900;
      const g=board.getContext('2d');g.fillStyle='#152732';g.fillRect(0,0,1280,900);
      // Filled icon means actual faces, not thicker strokes. Check at the draw
      // boundary as well as checking the raster below (holes are intentional).
      const guard=document.createElement('canvas').getContext('2d');
      guard.stroke=guard.strokeRect=()=>{throw Error('Outline in the solid icon set');};
      for(const draw of Object.values(solidRoles)){guard.save();draw(guard);guard.restore();}
      const pixels=(k,x,y,w,h)=>solidMask(document,k).getContext('2d').getImageData(x*8,y*8,w*8,h*8).data;
      const pod=pixels('landTransport',10,7,12,12);
      for(const k of ['airlift','transport'])if(pixels(k,10,7,12,12).some((v,i)=>v!==pod[i]))throw Error('Transport cargo pod changed: '+k);
      const wings=pixels('fighter',0,0,32,24), combination=pixels('fighterBomber',0,0,32,24);
      if(wings.some((v,i)=>i%4===3 && v>combination[i]))throw Error('Fighter-bomber does not contain the fighter wing base');
      const report=Object.keys(solidRoles).map((key,index)=>{
        const scale=8, cv=solidMask(document,key,scale), w=cv.width,h=cv.height, data=cv.getContext('2d').getImageData(0,0,w,h).data;
        let area=0,err=0,cx=0,cy=0,left=w,right=0,top=h,bottom=0;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const a=data[(y*w+x)*4+3]/255,b=data[(y*w+w-1-x)*4+3]/255;
          area+=a;cx+=a*(x+.5);cy+=a*(y+.5);err+=Math.abs(a-b);
          if(a>.5){left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);}
        }
        const col=index%8,row=Math.floor(index/8),px=col*160+80,py=row*149+65;g.drawImage(cv,px-60,py-45,120,90);
        g.font='17px Arial';g.textAlign='center';g.fillStyle='#f7eedc';g.fillText(roles[key][0].split(' · ')[0],px,py+61);
        return {key,area:area/(scale*scale),reflectError:err/area,cx:cx/area/scale,cy:cy/area/scale,left:left/scale,right:right/scale,top:top/scale,bottom:bottom/scale};
      });
      return {report,sheet:board.toDataURL().split(',')[1]};
    });
    if(process.argv[2])writeFileSync(process.argv[2],Buffer.from(sheet,'base64'));
    if(process.env.UI_GEOMETRY_REPORT)for(const r of report)console.log(r.key,...['area','reflectError','cx','cy','left','right','top','bottom'].map(k=>r[k].toFixed(3)));
    for(const r of report){
      assert(r.reflectError<.025 && Math.abs(16-r.cx)<.06,`Unbalanced role mask: ${JSON.stringify(r)}`);
      assert(r.left>=3 && r.right<=29 && r.top>=2 && r.bottom<=24,`Out of bounds: ${JSON.stringify(r)}`);
      assert(r.area>70 && r.area<240 && Math.abs(13-r.cy)<2.5,`Optical mass outside budget: ${JSON.stringify(r)}`);
    }
    console.log(`PASS: ${report.length} role masks checked for margins, weight, mirrored coverage and center of mass.`);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
