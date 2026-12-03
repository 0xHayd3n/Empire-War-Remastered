// The companion must work without the capture cache it was built from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {surfaceStillStore} from './surface-still-store.mjs';
import {scopeOf, scopeHash, stillKey} from '../public/js/game/surface-still-key.js';
import {buildCompanion, openCompanion} from './roster-companion.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roster-companion-'));
try {
  const mount={profile:'1976399102',revision:'a'.repeat(64)}, scope=scopeOf(mount), hash=scopeHash(scope), key=stillKey('trooper'),
    other=scopeOf({...mount,revision:'b'.repeat(64)}), store=surfaceStillStore({home:path.join(dir,'cache')}),
    bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'),
    name=store.put(scope,key,bytes);
  store.put(other,key,bytes);store.put(scopeOf({...mount,bake:2}),key,bytes);
  const file=path.join(dir,'portraits.zip');
  const result=buildCompanion({file,mount,store});assert.equal(result.pngs,1);
  fs.rmSync(store.home,{recursive:true});
  const pack=openCompanion(file,mount);
  assert.equal(pack.index(hash).entries[key],name);assert.deepEqual(pack.still(hash,name),bytes);
  assert.equal(pack.index(scopeHash(other)),null);assert.equal(pack.still(hash,'../unlisted'),null);
  assert.equal(openCompanion(file,{...mount,profile:'stock'}),null);assert.equal(openCompanion(file,other),null);
  const zip=fs.readFileSync(file);zip[zip.indexOf(bytes)+20]^=1;fs.writeFileSync(file,zip);
  assert.equal(openCompanion(file,mount).still(hash,name),null,'damaged image must not be served');
  fs.truncateSync(file,25);assert.equal(openCompanion(file,mount),null);
  console.log('PASS: separate profile ZIP survives empty cache; revision, scope, file and payload integrity guarded.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
