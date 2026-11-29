// The chart is typeset separately. Every badge is the actual mounted HUD stamp.
const { chromium } = require('playwright-core');
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
(async () => {
  const b = await chromium.launch({channel:'chrome'});
  try {
    const p=await b.newPage(); await p.goto('http://127.0.0.1:8590/');
    const result=await p.frameLocator('#game').locator('body').evaluate(async()=>{
      const {portraitStamp}=await import('/js/game/portraitbadge.js');
      const {symbols,roles,grades}=await import('/js/game/tacticalsymbols.js');
      await document.fonts.load('500 60px Oswald');
      const ordered=Object.entries(roles), groups=[...new Set(ordered.map(([,r])=>r[1]))];
      const features=['droid','carrier','station'], transport=new Set(['landTransport','airlift','transport']);
      const graded=ordered.filter(([,r])=>r[5]), plain=ordered.filter(([k,r])=>!r[5] && !features.includes(k));
      const rowGroup=([k,r])=>transport.has(k) ? 'Transports' : r[1];
      const rowGroups=['Ground','Transports','Aviation & small craft','Fleet'].filter(group=>graded.some(row=>rowGroup(row)===group));
      const w=1632, margin=56, split=932, top=529, row=72;
      const leftH=graded.length*row+rowGroups.length*48+48;
      const rightH=groups.reduce((h,name)=>h+48+Math.ceil(plain.filter(([,r])=>r[1]===name).length/3)*105,0);
      const h=top+Math.max(leftH,rightH)+116, cv=document.createElement('canvas');
      cv.width=w*2;cv.height=h*2;const g=cv.getContext('2d');g.scale(2,2);
      const paper='#f4efdf', soft='#bac9cc', accent='#f4ca83', rule='#344953', navy='#101d27',mono='Consolas, monospace',ui='"Segoe UI", sans-serif';
      const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
      const text=(s,x,y,font,c=paper,align='left')=>{g.fillStyle=c;g.textAlign=align;g.font=font;g.fillText(s,x,y);};
      const eyebrow=(s,x,y,c=accent)=>text(s,x,y,'bold 16px '+mono,c);
      rect(0,0,w,h,navy);rect(0,0,w,191,'#192d38');rect(0,0,w,4,accent);
      eyebrow('EMPIRE AT WAR  /  REMASTERED',margin,41);text('PORTRAIT FIELD GUIDE     /     '+Object.keys(symbols).length+' BADGES',w-margin,41,'17px '+mono,soft,'right');
      text('White role icons + weight dots',margin-2,111,'500 61px Oswald, '+ui);
      text('The picture stays the same. Count the dots below: 1 light, 2 medium, 3 heavy, 4 super-heavy. No dots means role only.',margin,158,'23px '+ui,soft);
      const inked=new Set();
      function mark(key,x,y,size){if(!symbols[key] || inked.has(key))throw Error('Invalid or duplicate '+key);inked.add(key);g.drawImage(portraitStamp(key,'roleDots'),x-size/2,y-size/2,size,size);}
      // Enlarge these ungraded roles once. Keep every transport in a single
      // block below, so players can directly compare the common pod and context.
      rect(0,192,w,283,'#12232f'); eyebrow('ROLE DETAILS',margin,234);
      for(const [i,k] of features.entries()){
        const cx=margin+(w-2*margin)*(i+.5)/features.length;
        mark(k,cx,335,128);
        text(roles[k][0],cx,444,'600 23px '+ui,paper,'center');
      }
      const centers=[337,459,581,703,825];
      eyebrow('01   WEIGHTED CLASSES',margin,top);eyebrow('02   OTHER ROLE MARKS',split+36,top);
      rect(split,top-20,1,h-top-92,rule);
      for(let i=0;i<centers.length;i++)text(i ? grades[i] : 'Role only',centers[i],top+40,'600 19px '+ui,soft,'center');
      function section(label,x,y,width){rect(x,y,width,1,rule);eyebrow(label.toUpperCase(),x,y+28);}
      let y=top+54;
      for(const group of rowGroups){const rows=graded.filter(row=>rowGroup(row)===group);if(!rows.length)continue;section(group,margin,y,split-margin-26);y+=40;
        for(const [key,r] of rows){rect(margin,y+row-1,split-margin-26,1,'#253a45');text(r[0],margin,y+row/2+7,'600 22px '+ui);
          for(let i=0;i<=4;i++){if(i<=r[5])mark(i ? key+':'+i : key,centers[i],y+row/2,60);else text('—',centers[i],y+row/2+5,'17px '+mono,'#657980','center');}y+=row;}
        y+=8;
      }
      y=top+54;const x=split+36, col=(w-margin-x)/3;
      for(const group of groups){const items=plain.filter(([,r])=>r[1]===group);if(!items.length)continue;section(group,x,y,w-margin-x);y+=40;
        for(const [n,[key,r]]of items.entries()){const cx=x+col*(n%3+.5),cy=y+Math.floor(n/3)*105;mark(key,cx,cy+32,62);
          const [name,sub]=r[0].split(' · ');text(name,cx,cy+82,'600 21px '+ui,paper,'center');if(sub)text(sub,cx,cy+99,'16px '+ui,soft,'center');}
        y+=Math.ceil(items.length/3)*105+8;
      }
      if(inked.size!==Object.keys(symbols).length)throw Error('Incomplete key');
      rect(margin,h-64,w-2*margin,1,rule);eyebrow('IN-GAME KEY',margin,h-27);
      text('Settings  ›  Gameplay  ›  UI Layout  ›  All modes  ›  Class symbol key',margin+152,h-27,'19px '+ui,soft);
      return cv.toDataURL('image/png').split(',')[1];
    });
    const file=resolve(__dirname,'../public/downloads/portrait-class-symbols.png');writeFileSync(file,Buffer.from(result,'base64'));console.log('Exported mounted class key:',file);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
