const path = require('node:path');
const assert = require('node:assert/strict');

// Freeze the battle and vary only the grass vertex-shader clock. A/B/A should
// bend leaves in both renderers while keeping the root stream byte-identical.
module.exports = async function mountedGrassWind(body,page,out,camera,PNG){
  const observed=await body.evaluate(async(_,c)=>{
    const m=game.scene.getObjectByName('Painted grass · detail')?.material;
    if(!m?.defines.TERRAIN_GRASS)throw Error('Missing painted grass draw');
    const group=game.scene.getObjectByName('Reviewed habitat detail'),
      digest=(await import('/js/texture-showcase/recipes.js')).digest,
      roots=async()=>digest(new Float32Array(group.children.filter(x=>x.material===m).flatMap(x=>Array.from(x.instanceMatrix.array))).buffer),
      prior=m.onBeforeRender,w=m.uniforms.colorization.value;
    await yavinDraw({c,on:true,warmFrames:8});
    const wind=w.toArray(), weather=game.world.weather.name;
    window.grassWindControl={m,w,prior,hash:await roots(),roots,
      phase(d){m.onBeforeRender=function(...args){prior.apply(this,args);w.z=wind[2]+d;this.uniformsNeedUpdate=true;};}};
    return {wind,weather};
  },camera);
  assert(observed.wind[3]>0,'Authored sky did not supply a grass breeze');
  const frames=[];
  try{
    for(const [name,delta] of [['start',0],['gust',1.04],['restored',0]]){
      await body.evaluate((_,{c,delta})=>{grassWindControl.phase(delta);return yavinDraw({c,on:true,warmFrames:6});},{c:camera,delta});
      frames.push(PNG.sync.read(await page.screenshot({path:path.join(out,`grass-wind-${name}.png`)})));
    }
    const diff=(a,b)=>{
      let n=0;for(let y=195;y<470;y++)for(let x=330;x<980;x++){
        const i=4*(y*a.width+x);
        if([0,1,2].reduce((sum,k)=>sum+Math.abs(a.data[i+k]-b.data[i+k]),0)>12)n++;
      }return n;
    };
    const moved=diff(frames[0],frames[1]), restored=diff(frames[0],frames[2]),
      fixed=await body.evaluate(async()=>grassWindControl.hash===await grassWindControl.roots());
    assert(moved>20&&restored<=40&&fixed,JSON.stringify({moved,restored,fixed,observed}));
    return {...observed,moved,restored,fixed};
  }finally{await body.evaluate(()=>{const {m,prior}=grassWindControl;m.onBeforeRender=prior;delete window.grassWindControl;});}
};
