// Publish private companions alongside the existing Universal pack manifests.
import fs from 'node:fs';
import path from 'node:path';
import {assertPrivateLibrary,libraryHome,listPacks} from './universal-library.mjs';
import {readLibrary} from './workshop-library.mjs';
import {surfaceStillStore} from './surface-still-store.mjs';
import {companionFile,buildCompanion} from './roster-companion.mjs';
const home=libraryHome(),store=surfaceStillStore(),lib=readLibrary();assertPrivateLibrary(home,lib);
const scopes=[{id:'stock',name:'Stock',ready:true},...listPacks(home)],args=process.argv.slice(2);
let coverageDir=fs.existsSync(path.join(home,'roster-audit'))?path.join(home,'roster-audit'):null;const at=args.indexOf('--coverage');if(at!==-1){coverageDir=args[at+1];if(!coverageDir)throw Error('--coverage needs a directory');args.splice(at,2);}
if(args.some(id=>!scopes.some(p=>p.id===id&&p.ready)))throw Error('Expected ready profile ID(s), optional --coverage <directory>, or no IDs for all.');
for(const {id,name,ready} of scopes) {
  if(!ready||args.length&&!args.includes(id))continue;
  const revision=id==='stock'?'stock':JSON.parse(fs.readFileSync(path.join(home,'profiles',id+'.json'))).revision;
  const mount={profile:id,revision},file=companionFile(mount,home);
  assertPrivateLibrary(path.dirname(file),lib);
  let coverage=[];
  if(coverageDir){
    const audit=JSON.parse(fs.readFileSync(path.join(coverageDir,'census-'+id+'.json')));
    if(audit.profile!==id||audit.revision!==revision)throw Error('Audit is for another parent revision: '+id);
    coverage=(id==='stock'?['eaw','foc']:['foc']).map(edition=>{
      const s=audit.scopes.find(s=>s.edition===edition);
      if(!s?.rows?.length||s.truncated||s.scope?.profile!==id||s.scope.revision!==revision)throw Error('Incomplete audit: '+id+'/'+edition);
      const rows=s.rows.map(r=>{
        const placeholder=/^I_BUTTON_(?:UNKNOWN|RANDOM_UNIT)(?:\.TGA)?$/i.test(r.icon||'');
        const tier=r.art?.origin==='model'?'hd-model-capture':r.tier==='native-icon'&&placeholder?'placeholder-icon':r.tier;
        return {id:r.id,domain:r.domain,tier,model:r.file||undefined,icon:r.icon||undefined,portrait:r.art?.file||undefined,source:r.art?.origin||undefined};
      });
      const totals={};for(const row of rows)totals[row.tier]=(totals[row.tier]||0)+1;
      return {scope:s.scope,asOf:audit.generatedAt,definition:'Strategic roster definitions and domains, including templates; not distinct playable characters.',rows,totals};
    });
  }
  const result=buildCompanion({file,mount,store,coverage});console.log(`${name}: ${result.pngs} PNGs · ${file}`);
}
