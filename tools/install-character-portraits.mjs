// Install private art only for actual ground identities in this edition's DB.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {surfaceStillStore} from './surface-still-store.mjs';
import {stillKey} from '../public/js/game/surface-still-key.js';
import {characterKey,characterScope,HD_SIZE} from '../public/js/game/character-portrait-library.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright-core'),{mounted}=require('./check-portrait-waist-studio.cjs');
const args=process.argv.slice(2),get=(k,d)=>args.includes(k)?args[args.indexOf(k)+1]:d;
const base=get('--base','http://127.0.0.1:8590/'),dir=path.resolve(get('--images','.')),store=surfaceStillStore(),results=[];
if(!args.includes('--images'))throw Error('Use --images <private folder of prepared 768px PNGs>. Optional: --base and --json.');
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
  const page=await b.newPage();await page.goto(base);const stock=await mounted(page,'stock');
  const ids=await stock.evaluate(async()=>(await(await fetch('/api/universal/atlas?language=0')).json()).profiles.map(p=>p.id));
  for(const id of ids) for(const edition of id==='stock'?['foc','eaw']:['foc']) {
    let f=await mounted(page,id);
    if(await f.evaluate(async()=>(await import('/js/edition.js')).edition())!==edition) {
      await f.evaluate(async e=>(await import('/js/edition.js')).setEdition(e),edition);
      await Promise.all([f.waitForNavigation({waitUntil:'domcontentloaded'}),f.evaluate(()=>location.reload())]); f=await mounted(page,id);
    }
    const {inputs,hits}=await f.evaluate(async()=>{
      const {db}=await import('/js/gamedata.js'),{characterSlug}=await import('/js/game/character-portrait-library.js'),{stillScopeInputs}=await import('/js/game/surface-still-library.js');
      const hits=new Map();for(const t of db.types.values()){const slug=characterSlug(t,'unit');if(slug){if(!hits.has(slug))hits.set(slug,[]);hits.get(slug).push(t.name);}}
      return {inputs:await stillScopeInputs(),hits:[...hits]};
    });
    if(inputs.profile!==id||inputs.edition!==edition)throw Error('Unexpected mounted source for '+id+' '+edition);
    const scope=characterScope(inputs),matched=[];
    for(const [slug,types] of hits)for(const source of ['databank','model']) {
      const file=path.join(dir,slug+(source==='model'?'.model':'')+'.png');if(!fs.existsSync(file))continue;
      const bytes=fs.readFileSync(file);
      if(source==='model') {
        const proofFile=path.join(dir,slug+'.model.json');if(!fs.existsSync(proofFile))continue;
        const proof=JSON.parse(fs.readFileSync(proofFile));
        if(proof.profile!==id||proof.revision!==scope.revision||proof.edition!==edition||proof.sha256!==createHash('sha256').update(bytes).digest('hex'))continue;
      }
      if(bytes.toString('hex',0,8)!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==HD_SIZE||bytes.readUInt32BE(20)!==HD_SIZE||bytes[25]!==6)throw Error('Expected transparent 768px PNG: '+file);
      store.put(scope,stillKey(characterKey(slug,source)),bytes);matched.push({slug,types,source});
    }
    results.push({id,edition,count:matched.length,matched});console.log(`${id} ${edition}: ${matched.length} character images`);
  }
}finally{await b.close();}
if(get('--json',''))fs.writeFileSync(get('--json'),JSON.stringify(results,null,2));
