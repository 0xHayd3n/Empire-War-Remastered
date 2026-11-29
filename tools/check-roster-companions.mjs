// Acceptance: ask the Universal window for each mounted origin. Prove the ZIP,
// not the optional capture cache, served actual pixels; probe another parent too.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {libraryHome,listPacks} from './universal-library.mjs';
import {companionFile,openCompanion} from './roster-companion.mjs';
const base=new URL(process.env.BASE_URL||'http://127.0.0.1:8590/'),home=libraryHome(),foreign=[];
for(const id of ['stock',...listPacks(home).filter(p=>p.ready).map(p=>p.id)]) {
  const mount=await fetch(new URL('api/mount/'+id,base),{method:'POST',headers:{origin:base.origin,'content-type':'application/json'},body:'{}'});
  assert(mount.ok,id+' mount');const {url}=await mount.json(),html=await(await fetch(url)).text(),source=html.match(/name="swr-still-scope" content="([^"]+)"/)?.[1];
  assert(source,id+' old launcher: save and reopen Universal, or choose a current BASE_URL');const [profile,revision]=source.split(':');assert.equal(profile,id);
  const pack=openCompanion(companionFile({profile,revision},home),{profile,revision});assert(pack,'Missing or stale ZIP: '+id);
  let read=0;for(const {hash,count} of pack.meta.scopes){const route=new URL('/api/universal/stills/'+hash+'/',url),index=await(await fetch(new URL('index.json',route))).json();
    const keys=Object.keys(pack.index(hash).entries);assert.equal(keys.length,count);
    for(const k of new Set([keys[0],keys.at(-1)])){const name=pack.index(hash).entries[k];assert.equal(index.entries[k],name);const r=await fetch(new URL(name,route));
      assert.equal(r.headers.get('x-roster-source'),'companion');const b=Buffer.from(await r.arrayBuffer());assert.equal(createHash('sha256').update(b).digest('hex').slice(0,8),name.slice(17,25));read++;}
  }
  if(foreign.length){const {hash,name}=foreign[0];assert.equal((await fetch(new URL('/api/universal/stills/'+hash+'/'+name,url))).status,404,'foreign package leaked');}
  const hash=pack.meta.scopes[0].hash;foreign.push({hash,name:Object.values(pack.index(hash).entries)[0]});console.log(`${id}: ${pack.meta.pngs} indexed, ${read} sampled from ZIP`);
}
