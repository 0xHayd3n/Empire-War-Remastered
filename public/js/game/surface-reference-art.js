// First-party stills and actual mounted 3D captures only. Read immutable PNGs
// from this mount's private index. No web images or cosplayers at runtime.
import { SurfaceStillLibrary, stillLibraryMounted, stillScopeInputs } from './surface-still-library.js';
import { characterScope, characterSlug, characterKey, databankPage } from './character-portrait-library.js';
const states=new WeakMap();let opening;
export function warmCharacterPortraits(){
 if(!stillLibraryMounted())return null;
 return opening||=(async()=>{const inputs=await stillScopeInputs();const lib=new SurfaceStillLibrary();return lib.open(characterScope(inputs));})().catch(()=>null);
}
export function referenceForTile(tile,type,kind,file,profileOnly=false){
 const slug=characterSlug(type,kind),prior=states.get(tile);
 // Prefer the reviewed likeness on the card; keep the geometry on the map.
 if(prior&&prior.slug===slug&&prior.file===file&&prior.profileOnly===profileOnly){prior.show();return prior.model;}
 if(prior){prior.clear();states.delete(tile);}if(!slug)return null;
 let photo=null,wait=null,generation=0,done=false,credit='';
 const clear=()=>{generation++;wait=null;photo?.remove();photo=null;if(credit&&tile.getAttribute('aria-description')===credit)tile.removeAttribute('aria-description');};
 const show=()=>{
  if(done||photo||wait)return;const token=generation;
  wait=(async()=>{const lib=await warmCharacterPortraits();if(generation!==token)return;
   for(const source of profileOnly?['databank']:['databank','model']){
    const url=lib?.get(characterKey(slug,source));if(!url)continue;
    const img=new Image();img.alt='';img.className='surface-portrait';img.draggable=false;img.decoding='async';img.src=url;
    try{await img.decode();}catch{continue;}if(generation!==token)return;
    if(tile.classList?.contains('sc-piece'))img.classList.add('sc-pad-portrait');
    img.dataset.sourcePortrait=slug;img.dataset.portraitOrigin=source;
    credit=source==='databank'?'Official Star Wars Databank · '+databankPage(slug):'Captured from the installed character model';
    img.title=credit;tile.setAttribute('aria-description',credit);photo=img;tile.append(img);break;
   }if(generation===token)done=true;
  })().finally(()=>{if(generation===token)wait=null;});
 };
 const model=available=>{if(available==='released'){clear();states.delete(tile);}else show();};
 states.set(tile,{slug,file,profileOnly,clear,show,model});show();return model;
}
