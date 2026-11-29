// Self-lit volume on the existing landmark triangles. The dark transmitted
// core and icy grazing edge keep a blue model readable over a blue field.
const shading =
  wg => `${wg ? 'fn exposure(wp:vec3f,n:vec3f,eye:vec3f,phase:vec4f)->vec4f' : 'vec4 exposure(vec3 wp,vec3 n,vec3 eye,vec4 phase)'}{
  ${wg ? 'let' : 'vec3'} N=normalize(n);
  ${wg ? 'let' : 'float'} rim=pow(1.-clamp(abs(dot(N,normalize(eye-wp))),0.,1.),2.0);
  ${wg ? 'let' : 'float'} sun=max(0.,dot(N,${wg ? 'vec3f' : 'vec3'}(-.36,-.53,.77)));
  ${wg ? 'let' : 'float'} lines=pow(.5+.5*cos(wp.z/max(.01,phase.w)*1.06-phase.x*1.35),5.0);
  ${wg ? 'let' : 'float'} light=clamp(.14*sun+.66*rim+.16*lines+.16*phase.z,0.,1.);
  return ${wg ? 'vec4f' : 'vec4'}(mix(${wg ? 'vec3f' : 'vec3'}(.016,.23,.53),${wg ? 'vec3f' : 'vec3'}(.62,.97,1.),light),clamp(phase.y+.22*rim+.1*lines,.32,.87));
}`;
export const siteVertex = `varying vec3 wp,n;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;n=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const siteFragment = `uniform vec4 phase;varying vec3 wp,n;${shading(false)}void main(){gl_FragColor=exposure(wp,n,cameraPosition,phase);}`;
export const siteGPU = {
  name: 'fixedSiteProjection',
  match: m => m.isShaderMaterial && m.vertexShader === siteVertex,
  params: [['phase', 'v4']],
  textures: [],
  vertex: () => [
    ['position', 3, 0],
    ['normal', 3, 1]
  ],
  code: () => `${shading(true)}
struct Input{@location(0) p:vec3f,@location(1) n:vec3f} struct Out{@builtin(position) clip:vec4f,@location(0) at:vec3f,@location(1) n:vec3f}
@vertex fn vs(i:Input)->Out{var o:Out;o.at=(D.model*vec4f(i.p,1.)).xyz;o.n=(D.model*vec4f(i.n,0.)).xyz;o.clip=glDepth(P.proj*D.modelView*vec4f(i.p,1.));return o;}
@fragment fn fs(i:Out)->@location(0) vec4f{return exposure(i.at,i.n,P.cameraPosition,D.phase);}`
};
