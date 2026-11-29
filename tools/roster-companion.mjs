// A private, additive Universal submod. A ZIP is both the backup and the live
// mount: read one index or PNG by range, without unpacking a mod into Steam.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {storedZipChunks} from '../public/js/texture-showcase/archive.js';
import {scopeOf, scopeHash, STILL_FILE, HASH} from '../public/js/game/surface-still-key.js';
import {characterScope} from '../public/js/game/character-portrait-library.js';
import {libraryHome,primaries} from './universal-library.mjs';

const format='universal.roster-portraits/1';
const json=data=>Buffer.from(JSON.stringify(data));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const valid=({profile,revision})=>profile==='stock'?revision==='stock':primaries.has(profile)&&/^[0-9a-f]{64}$/.test(revision);
const current=(scope,mount)=>scope && scope.profile===mount.profile && scope.revision===mount.revision &&
  (scope.edition==='foc'||(mount.profile==='stock'&&scope.edition==='eaw')) &&
  [scopeOf({...mount,edition:scope.edition}),characterScope({...mount,edition:scope.edition})].some(s=>scopeHash(s)===scopeHash(scope));
export function companionFile(mount,home=libraryHome()) {
  if (!valid(mount)) throw Error('Unknown portrait companion parent');
  return path.join(home,'profiles',mount.profile,'addons','roster-portraits.zip');
}

// Only the parent’s current, unmodified art recipes. No mods, saves, textures,
// raw downloads or paths supplied by the archive can become game virtual files.
export function buildCompanion({file,mount,store,coverage=[]}) {
  if (!valid(mount)) throw Error('Unsupported parent');
  const manifest={format,...mount,private:true,distribution:'local use only',scopes:[],pngs:0};
  function* contents() {
    for (const hash of store.scopes().sort()) {
      const record=store.index(hash);
      if (!current(record?.scope,mount)) continue;
      if(scopeHash(record.scope)!==hash) throw Error('Scope mismatch '+hash);
      const entries=Object.entries(record.entries).sort(([a],[b])=>a.localeCompare(b));
      for(const [key,name] of entries) {
        const bytes=store.still(hash,name);
        if (!bytes || name!==`${key}.${sha(bytes).slice(0,8)}.png` || bytes.toString('hex',0,8)!=='89504e470d0a1a0a')
          throw Error('Invalid source PNG: '+hash+'/'+name);
        yield [`${hash}/${name}`,bytes];
      }
      yield [`${hash}/index.json`,json(record)];
      manifest.scopes.push({hash,edition:record.scope.edition,recipe:record.scope.recipe,count:entries.length});
      manifest.pngs+=entries.length;
    }
    if (!manifest.pngs) throw Error('No current captures for '+mount.profile+'; build the local library first.');
    for(const report of coverage) {
      if(!current(report.scope,mount)) throw Error('Coverage belongs to a different mount');
      yield [`coverage/${report.scope.edition}.json`,json(report)];
    }
    yield ['addon.json',json(manifest)];
  }
  fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';
  try {
    const fd=fs.openSync(tmp,'wx',0o600);
    try {for(const chunk of storedZipChunks(contents())) for(let i=0;i<chunk.length;) i+=fs.writeSync(fd,chunk,i,chunk.length-i);} finally {fs.closeSync(fd);}
    if (!openCompanion(tmp,mount)) throw Error('Companion failed readback');
    fs.renameSync(tmp,file);
  } finally {fs.rmSync(tmp,{force:true});}
  return manifest;
}

// Limited ZIP32/STORE reader for our deterministic pack layout. No extraction,
// no compression, no external paths. Loading a 300MiB pack reads its directory
// and small manifest, not all its unit pixels. Bad or missing data falls back.
function range(fd,pos,length) {
  const b=Buffer.alloc(length); for(let i=0;i<length;) {const n=fs.readSync(fd,b,i,length-i,pos+i);if(!n)throw Error('Short ZIP read');i+=n;} return b;
}
const member=/^(?:addon\.json|coverage\/(?:eaw|foc)\.json|[a-f0-9]{16}\/(?:index\.json|[a-f0-9]{16}\.[a-f0-9]{8}\.png))$/;
function directory(file) {
  const fd=fs.openSync(file,'r');
  try {
    const size=fs.fstatSync(fd).size, end=range(fd,size-22,22), start=end.readUInt32LE(16),length=end.readUInt32LE(12);
    if(end.readUInt32LE()!==0x06054b50||end.readUInt16LE(20)||length>10*1024*1024||start+length!==size-22)throw Error('Unsupported ZIP');
    const central=range(fd,start,length), files=new Map();let at=0;
    while(at<length){
      const c=central.subarray(at),len=c.readUInt16LE(28),name=c.toString('utf8',46,46+len),n=c.readUInt32LE(24),off=c.readUInt32LE(42);
      if(c.readUInt32LE()!==0x02014b50||c.readUInt16LE(8)||c.readUInt16LE(10)||c.readUInt16LE(30)||c.readUInt16LE(32)||
        c.readUInt32LE(20)!==n||!member.test(name)||files.has(name)||n>32*1024*1024||off+30+len+n>start)throw Error('Invalid portrait member');
      files.set(name,{off:off+30+len,n,crc:c.readUInt32LE(16)});at+=46+len;
    }
    if(at!==length||files.size!==end.readUInt16LE(10)) throw Error('Invalid central directory');
    return files;
  }finally{fs.closeSync(fd);}
}
export function openCompanion(file,mount) {
  try {
    if(!valid(mount))return null;const files=directory(file),indices=new Map();
    const read=name=>{
      const f=files.get(name);if(!f)return null;
      try {const fd=fs.openSync(file,'r');try {const b=range(fd,f.off,f.n);return crc32(b)===f.crc?b:null;} finally {fs.closeSync(fd);}} catch {return null;}
    };
    const meta=JSON.parse(read('addon.json'));if(meta?.format!==format||meta.profile!==mount.profile||meta.revision!==mount.revision)return null;
    const scopes=new Set(meta.scopes.map(s=>s.hash));
    const index=hash=>{
      if(!scopes.has(hash)||!HASH.test(hash))return null;
      if(!indices.has(hash)){
        let rec=null;try {const r=JSON.parse(read(hash+'/index.json'));if(r?.v===1&&current(r.scope,mount)&&scopeHash(r.scope)===hash&&r.entries&&
          Object.entries(r.entries).every(([k,v])=>HASH.test(k)&&STILL_FILE.test(v)&&v.startsWith(k+'.')&&files.has(hash+'/'+v)))rec=r;} catch {}
        indices.set(hash,rec);
      }return indices.get(hash);
    };
    return {meta,index,still(hash,name){if(!STILL_FILE.test(name)||index(hash)?.entries[name.slice(0,16)]!==name)return null;const bytes=read(hash+'/'+name);return bytes&&sha(bytes).slice(0,8)===name.slice(17,25)?bytes:null;}};
  } catch {return null;}
}
