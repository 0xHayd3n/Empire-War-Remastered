// One optical model for the WebGL shader and the native WGSL family. The
// projected image stays registered to the relief; only light, not sites, moves.
import { surveySweepShader } from './survey-signal.js';
export function tableOptics(wg) {
  const V = wg ? 'vec3f' : 'vec3',
    V2 = wg ? 'vec2f' : 'vec2',
    let3 = wg ? 'let' : 'vec3',
    let2 = wg ? 'let' : 'vec2',
    F = wg ? 'let' : 'float';
  return `${wg ? 'fn illuminate(albedo:vec3f, wp:vec3f, normal:vec3f, eye:vec3f, sun:vec3f, optics:vec4f, ripple:vec4f, depth:f32, dye:vec3f, band:vec4f, shore:vec2f)->vec3f' : 'vec3 illuminate(vec3 albedo,vec3 wp,vec3 normal,vec3 eye,vec3 sun,vec4 optics,vec4 ripple,float depth,vec3 dye,vec4 band,vec2 shore)'} {
    ${let3} N=normalize(normal); ${let3} L=normalize(sun); ${let3} V=normalize(eye-wp);
    ${F} t=optics.x; ${F} span=max(optics.y,1.0);
    if (optics.z>0.5) {
      // The dark rubber and glass inlays stay dark. Two broad studio sources
      // read on the actual bevel normals; the highlight travels with the view.
      ${let3} env=reflect(-V,N); ${F} grazing=pow(1.0-abs(dot(N,V)),3.0);
      ${F} soft=exp(-7.0*abs(env.x+0.26))*smoothstep(-.45,.8,env.z);
      ${F} key=pow(max(0.0,dot(N,normalize(V+normalize(${V}(-.43,-.55,.79))))),19.0);
      return albedo*(.65+.32*max(0.0,N.z)+.12*max(0.0,-N.y))+(${V}(.82,.92,1.0)*soft*.29+key*.34+grazing*.13)*clamp(length(albedo)*1.3,0.0,1.0);
    }
    ${F} facing=clamp(dot(N,V),0.0,1.0);
    ${F} glass=pow(1.0-facing,2.6); ${F} scan=.5+.5*cos((wp.y+.21*wp.x)*8.0/span-t*.46);
    ${let3} land=albedo*(.94+.06*max(dot(N,L),0.0))+${V}(.10,.39,.45)*(glass*.48+.028*scan*scan);
    if(depth<=0.0) {return land;}
    // Three dispersive wave bands, modulated by a long swell. Gradients model
    // the normal directly. Bed extinction and small shoaling crests depend on
    // TED water depth, not on blue pixels in a screenshot.
    ${let2} axis=${V2}(cos(ripple.y),sin(ripple.y)); ${let2} side=${V2}(-axis.y,axis.x);
    ${let2} p=${V2}(dot(wp.xy,axis),dot(wp.xy,side))*6.28318/max(ripple.x,28.0);
    ${F} clock=t*ripple.z; ${F} a=p.x+.43*sin(.39*p.y+.24*clock)-clock;
    ${let2} crossDir=${V2}(cos(band.y),sin(band.y));
    ${F} b=dot(wp.xy,crossDir)*6.28318/max(28.0,band.x)+.52*sin(.63*p.x-.24*p.y)-t*band.z;
    ${F} c=3.31*p.x-2.22*p.y+.62*sin(.9*p.y+.38*clock)-2.2*clock;
    ${F} small=1.0-smoothstep(.38,1.7,optics.w/max(1.0,ripple.x*.15));
    ${F} swell=.12*cos(a)+.063*cos(b)+small*.051*cos(c);
    ${let2} slope=(axis*swell+crossDir*(.105*cos(b))+side*(.044*cos(a)-small*.034*cos(c)))*ripple.w;
    ${let3} W=normalize(${V}(-slope,1.0)); ${let3} R=reflect(-V,W);
    ${F} fres=.045+.955*pow(1.0-max(0.0,dot(V,W)),4.8);
    ${F} deep=1.0-exp(-depth/max(2.0,shore.x*1.8)); ${F} horizon=pow(1.0-clamp(R.z,0.0,1.0),3.0);
    ${F} crest=smoothstep(1.38,1.87,sin(a)+.68*sin(b)+.35*sin(c))*(1.0-smoothstep(1.0,13.0,depth));
    ${let3} bed=mix(land,dye*.36+${V}(.025,.091,.105),.24+.65*deep);
    ${let3} sky=mix(${V}(.24,.42,.49),${V}(.76,.87,.86),horizon);
    ${let3} halfDir=normalize(L+V); ${F} h=max(0.0,dot(W,halfDir));
    ${let3} wet=mix(bed,sky,clamp(fres+(.10+.14*shore.y)*R.z,0.0,.92))+${V}(1.0,.92,.76)*(.18*pow(h,15.0)+.65*pow(h,82.0))+${V}(.48,.71,.7)*crest*.40;
    return mix(land,wet,smoothstep(0.0,1.4,depth));
  }`;
}
// One continuous projection across the playable relief, the stitched survey
// margin and the circular glass below. World-space pitch keeps it registered
// when panning. A little height banding gives the projection volume without
// animating any terrain, models or destinations.
function apertureLight(wg) {
  const V = wg ? 'vec3f' : 'vec3',
    V2 = wg ? 'vec2f' : 'vec2',
    F = wg ? 'let' : 'float',
    A = wg ? 'let' : 'vec2';
  const signature = wg
    ? 'fn aperture(c:vec3f,wp:vec3f,n:vec3f,op:vec4f,ring:vec4f,halfMap:vec2f)->vec3f'
    : 'vec3 aperture(vec3 c,vec3 wp,vec3 n,vec4 op,vec4 ring,vec2 halfMap)';
  return `${surveySweepShader(wg)}
  ${signature}{
    if(ring.z<=0.0 || op.z>.5){return c;}
    ${A} xy=wp.xy-ring.xy;${F} r=ring.z;${F} h=max(0.0,(wp.z-ring.w)/r);
    ${F} az=dot(xy/r,${V2}(.82,.58));${A} toEdge=abs(wp.xy-halfMap)-halfMap;
    ${F} survey=1.0-smoothstep(-.089,-.001,max(toEdge.x,toEdge.y)/min(halfMap.x,halfMap.y)+.009*sin(az*14.0));
    ${F} body=smoothstep(.001,.009,h);${F} radial=length(xy)/r;
    ${F} lum=clamp(dot(c,${V}(.2126,.7152,.0722)),0.0,1.0);
    ${F} key=max(0.0,dot(normalize(n),normalize(${V}(-.48,-.37,.8))));
    ${F} datum=.224+.095*(1.0-radial*radial)+.17*exp(-28.0*max(0.0,1.0-radial));
    ${F} relief=clamp(1.7*h+.24*(key-.64),-.05,.48);
    ${F} hill=.5+.5*cos(5.3*xy.y/r+4.2*sin(4.3*xy.x/r));
    ${F} strata=.5+.5*cos(h*480.0+1.4*hill+.42*sin(az*55.0));
    ${F} ink=datum+relief+body*survey*(.52*lum-.10)+body*(1.0-survey)*.054*strata*(1.0-smoothstep(.86,.98,radial));
    ${F} pitch=r*.069;${A} cell=abs(fract((wp.xy/pitch)+.5)-.5)*pitch;
    ${F} line=1.0-smoothstep(max(.15*op.w,.003*pitch),max(1.12*op.w,.014*pitch),min(cell.x,cell.y));
    ${F} echo=(.5+.5*cos((h*325.0-op.x*.9)*6.28318));
    ${F} band=body*.014*echo+.01*pow(.5+.5*cos(radial*20.0-op.x*.75),6.0)+sweep(xy/r,op.x)*(.12+.06*line);
    return ${V}(.032,.073,.147)+${V}(.32,.80,1.12)*ink+${V}(.38,.73,1.0)*(band+line*(.095+.07*radial))
      +${V}(.24,.55,.73)*body*(1.0-key)*.11+${V}(.3,.45,.48)*body*survey*max(0.0,lum-.61);
  }`;
}
export const tableVertex = `varying vec2 tc;varying vec3 at,n;void main(){tc=uv;at=(modelMatrix*vec4(position,1.)).xyz;n=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const tableFragment = `uniform sampler2D printMap,waterMask;uniform vec4 optics,ripple,maskInfo,band;uniform vec2 shoreOptics,halfMap;uniform vec4 ring;uniform vec3 lamp,dye;varying vec2 tc;varying vec3 at,n;
${tableOptics(false)}
${apertureLight(false)}
float heightSample(vec2 p){return dot(texture2D(waterMask,(p+.5)*maskInfo.xy).rg,vec2(65280.,255.))*maskInfo.z+maskInfo.w;}
void main(){vec2 g=at.xy/20., k=floor(g), f=fract(g);float depth=heightSample(k)*(1.-max(f.x,f.y))+heightSample(k+1.)*min(f.x,f.y)+heightSample(k+(f.x>f.y?vec2(1,0):vec2(0,1)))*abs(f.x-f.y);if(optics.z<-.5 && depth<=0.)discard;vec3 c=illuminate(texture2D(printMap,tc).rgb,at,n,cameraPosition,lamp,optics,ripple,optics.z<-.5?depth:-1.,dye,band,shoreOptics);gl_FragColor=vec4(aperture(c,at,n,optics,ring,halfMap),1.);}`;
export const tableGPU = {
  name: 'surveyConsole',
  match: m => m.isShaderMaterial && m.uniforms?.printMap && m.uniforms?.optics,
  params: [
    ['optics', 'v4'],
    ['ripple', 'v4'],
    ['maskInfo', 'v4'],
    ['lamp', 'c3'],
    ['dye', 'c3'],
    ['band', 'v4'],
    ['shoreOptics', 'v2'],
    ['halfMap', 'v2'],
    ['ring', 'v4']
  ],
  textures: ['printMap', 'waterMask'],
  vertex: () => [
    ['position', 3, 0],
    ['normal', 3, 1],
    ['uv', 2, 2]
  ],
  code: () => `${tableOptics(true)}
${apertureLight(true)}
struct In {@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f}
struct Out {@builtin(position) clip:vec4f,@location(0) at:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f}
@vertex fn vs(i:In)->Out {var o:Out; o.clip=glDepth(P.proj*D.modelView*vec4f(i.p,1.0));o.at=(D.model*vec4f(i.p,1.0)).xyz;o.n=(D.model*vec4f(i.n,0.0)).xyz;o.uv=i.uv;return o;}
fn sampleD(p:vec2f)->f32{return dot(textureSampleLevel(waterMaskT,waterMaskS,(p+.5)*D.maskInfo.xy,0.0).rg,vec2f(65280.0,255.0))*D.maskInfo.z+D.maskInfo.w;}
@fragment fn fs(v:Out)->@location(0) vec4f {let g=v.at.xy/20.0;let k=floor(g);let f=fract(g);let depth=sampleD(k)*(1.0-max(f.x,f.y))+sampleD(k+1.0)*min(f.x,f.y)+sampleD(k+select(vec2f(0,1),vec2f(1,0),f.x>f.y))*abs(f.x-f.y);let art=textureSample(printMapT,printMapS,v.uv).rgb;if(D.optics.z<-.5 && depth<=0.){discard;}let c=illuminate(art,v.at,v.n,P.cameraPosition,D.lamp,D.optics,D.ripple,select(-1.0,depth,D.optics.z<-.5),D.dye,D.band,D.shoreOptics);return vec4f(aperture(c,v.at,v.n,D.optics,D.ring,D.halfMap),1.0);}`
};
