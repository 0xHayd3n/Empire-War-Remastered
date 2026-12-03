// Exact program identity, not a generic material-name/texture heuristic.
export const mediumVertex = `varying vec3 edge; varying vec3 eye;
void main(){edge=position; eye=(cameraPosition-modelMatrix[3].xyz)/modelMatrix[0].x;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const mediumVertGPU = `struct Vin {@location(0) pos:vec3f}
struct Vout {@builtin(position) pos:vec4f,@location(0) edge:vec3f,@location(1) eye:vec3f}
@vertex fn vs(i:Vin)->Vout {var o:Vout;o.edge=i.pos;o.eye=(P.cameraPosition-D.model[3].xyz)/D.model[0].x;
 o.pos=glDepth(P.proj*D.modelView*vec4f(i.pos,1.));return o;}`;

// One optical model for both renderers. Integrate emission AND foreground
// extinction along the section of the eye ray inside a finite, warped disk.
// No UV atlas of the galaxy: the pitch, radius, thickness and optical depth
// are evaluated in 3D, including when a camera changes inclination.
export function mediumFragment(wg) {
  const f = wg ? 'let' : 'float',
    v = wg ? 'let' : 'vec3',
    v2 = wg ? 'vec2f' : 'vec2',
    v3 = wg ? 'vec3f' : 'vec3',
    mut = wg ? 'var' : 'vec3';
  const sample = uv => (wg ? `textureSampleLevel(grainT,grainS,${uv},0.0)` : `texture2D(grain,${uv})`);
  return (
    (wg
      ? '@fragment fn fs(i:Vout)->@location(0) vec4f {let edge=i.edge;let eye=i.eye;let form=D.form;let axis=D.axis;let armTint=D.armTint;let coreTint=D.coreTint;'
      : 'varying vec3 eye,edge;uniform vec4 form,axis;uniform vec3 coreTint,armTint;uniform sampler2D grain; uniform float diskLight; void main(){') +
    `
    ${v} ray=normalize(edge-eye);
    ${v} safe=mix(${v3}(-1.0),${v3}(1.0),step(${v3}(0.0),ray))*max(abs(ray),${v3}(0.00001));
    ${v} extent=${v3}(1.16,1.16,0.12);
    ${v} bounds=min((-extent-eye)/safe,(extent-eye)/safe);
    ${f} nearT=max(0.0,max(bounds.x,max(bounds.y,bounds.z)));
    ${f} farT=dot(edge-eye,ray);
    ${f} stepLen=max(0.0,(farT-nearT)*0.2);
    ${mut} sum=${v3}(0.0);
    for (${wg ? 'var k:i32' : 'int k'}=0;k<5;k=k+1){
      ${v} point=eye+ray*(farT-(${wg ? 'f32' : 'float'}(k)+0.5)*stepLen);
      ${v} q=${v3}(dot(point.xy,axis.xy),dot(point.xy,${v2}(-axis.y,axis.x))/axis.z,point.z);
      ${f} r=length(q.xy);
      ${f} angle=${wg ? 'atan2' : 'atan'}(q.y,q.x+0.000001);
      ${v} eddy=${sample('q.xy*0.87+' + v2 + '(0.13,0.47)')}.rgb;
      ${wg ? 'let' : 'vec2'} p=q.xy+0.085*(eddy.rg-${v2}(0.5));
      ${v} wisps=${sample('p*3.7+' + v2 + '(q.z*1.4)')}.rgb;
      ${v} knots=${sample(v2 + '(p.y,-p.x)*13.0+wisps.rg*0.09')}.rgb;
      ${f} phase=angle-form.y*log(r+0.07)-form.z-(eddy.b-0.5)*1.38;
      ${f} ridges=cos(form.x*phase);
      ${f} arm=exp(-2.1*(1.0-ridges));
      ${f} spur=0.42*exp(-12.0*(1.0-cos(3.0*phase+2.4*r+2.7*eddy.g)))*smoothstep(.32,.72,wisps.b);
      ${f} spiral=(arm+spur)*smoothstep(.035,.24,r);
      ${f} mass=exp(-1.85*r)*(1.0-smoothstep(.78,1.14,r));
      ${f} h=q.z-0.016*sin(3.0*angle+.7)*r*r;
      ${f} thick=exp(-h*h/0.0037); ${f} thin=exp(-h*h/0.0010);
      ${f} cloud=0.18+2.8*wisps.r*wisps.r+1.45*(knots.b-0.5);
      ${f} lane=exp(-15.0*(1.0-cos(form.x*phase+0.42+0.7*(wisps.g-.5))));
      ${f} tau=stepLen*mass*thin*(1.0+32.0*lane)*smoothstep(.24,.75,eddy.r*.40+wisps.g*.42+knots.r*.18);
      ${v} old=armTint*thick*(0.21+0.52*eddy.r);
      ${v} hot=armTint*thin*spiral*max(.22,cloud)*5.5;
      ${v} hii=${v3}(.84,.29,.37)*thin*spiral*smoothstep(.55,.77,knots.g)*wisps.b*1.8;
      ${f} bulge=exp(-length(q*${v3}(form.w,1.0,1.9))*9.5);
      sum=sum*exp(-tau)+stepLen*(mass*(old+hot+hii)+bulge*coreTint);
    }
    ${v} rgb=sum/(${v3}(1.0)+sum*0.77);
    ${wg ? 'return vec4f' : 'gl_FragColor=vec4'}(rgb*${wg ? 'D.diskLight' : 'diskLight'},1.0);
  }`
  );
}

// In stellarPopulation the spiral and bulge occupy the unit disk, while the
// independent deep-star shell starts at radius 4.5. Fade the former with the gas.
export const starsVertex = `attribute vec4 source;attribute vec3 radiance;uniform float pixels;uniform vec2 stellarLight;varying vec2 disc;varying vec3 flux;
void main(){vec4 mv=modelViewMatrix*vec4(source.xyz,1.);float px=max(.00001,-mv.z*2./(projectionMatrix[1][1]*pixels));
 float size=source.w*modelMatrix[0].x;float width=sqrt(size*size+px*px*1.35);disc=position.xy;
 flux=radiance*clamp(size/width,.27,1.)*mix(stellarLight.x,stellarLight.y,step(4.,dot(source.xyz,source.xyz)));mv.xy+=disc*min(width,px*7.);gl_Position=projectionMatrix*mv;}`;
export const starsFragment = `varying vec2 disc;varying vec3 flux;void main(){float r=dot(disc,disc);
 gl_FragColor=vec4(flux*max(0.,exp(-4.2*r)-.015),1.);}`;
export const starsGPU = `struct Vin {@location(0) pos:vec3f,@location(1) source:vec4f,@location(2) radiance:vec3f}
struct Vout {@builtin(position) pos:vec4f,@location(0) disc:vec2f,@location(1) flux:vec3f}
@vertex fn vs(i:Vin)->Vout {var o:Vout;var mv=D.modelView*vec4f(i.source.xyz,1.0);
 let px=max(.00001,-mv.z*2.0/(P.proj[1][1]*D.pixels));let size=i.source.w*D.model[0].x;
 let width=sqrt(size*size+px*px*1.35);o.disc=i.pos.xy;o.flux=i.radiance*clamp(size/width,.27,1.)*mix(D.stellarLight.x,D.stellarLight.y,step(4.0,dot(i.source.xyz,i.source.xyz)));
 mv=vec4f(mv.xy+o.disc*min(width,px*7.0),mv.zw);o.pos=glDepth(P.proj*mv);return o;}
@fragment fn fs(i:Vout)->@location(0) vec4f {let r=dot(i.disc,i.disc);return vec4f(i.flux*max(0.0,exp(-4.2*r)-.015),1.0);}`;
