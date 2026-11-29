// One local command per overhaul or for the full library. Publish each parent as
// soon as its pass finishes. A renderer refusing a model is not a fatal error;
// a stalled/incomplete pass or a wrong mount is, and leaves its old ZIP intact.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {libraryHome,listPacks,assertPrivateLibrary} from './universal-library.mjs';
import {readLibrary} from './workshop-library.mjs';
const cwd=fileURLToPath(new URL('..',import.meta.url)),home=libraryHome(),base=process.env.BASE_URL||'http://127.0.0.1:8590/';
assertPrivateLibrary(home,readLibrary());
const dir=path.join(home,'roster-audit'),parents=['stock',...listPacks(home).filter(p=>p.ready).map(p=>p.id)],args=process.argv.slice(2),
  skip=args.includes('--from-cache'),ids=args.filter(a=>a!=='--from-cache');
if(ids.some(id=>!parents.includes(id)))throw Error('Expected installed parent IDs, stock, or --from-cache');
fs.mkdirSync(dir,{recursive:true});
function run(script,args){const p=spawnSync(process.execPath,['tools/'+script,...args],{cwd,stdio:'inherit'});if(p.error)throw p.error;return p.status;}
for(const id of ids.length?[...new Set(ids)]:parents){
  if(!skip){
    const report=path.join(dir,'capture-'+id+'.json');fs.rmSync(report,{force:true});
    const code=run('capture-surface-stills.mjs',['--base',base,'--profile',id,'--json',report]);
    if(code!==0&&!fs.existsSync(report))throw Error('Capture failed for '+id);
    const {profiles}=JSON.parse(fs.readFileSync(report));
    if(profiles.length!==(id==='stock'?2:1)||profiles.some(p=>p.profile!==id||p.present+p.written+p.failed!==p.planned))throw Error('Incomplete capture pass for '+id);
  }
  if(run('audit-roster-companions.mjs',['--host',base,'--profiles',id,'--out',dir])!==0)throw Error('Coverage audit failed: '+id);
  if(run('package-roster-companions.mjs',[id,'--coverage',dir])!==0)throw Error('Could not publish '+id);
}
