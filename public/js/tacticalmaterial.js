// Preserve the paint boundaries and source texture masks. Bump and color use the same
// alternate footprint; wet and patterned construction layers keep their authored alignment.
export function terrainRelief(wg) {
  const p = wg ? 'P.' : '',
    v = wg ? 'vec2f' : 'vec2',
    f = wg ? 'let' : 'float',
    uv = wg ? 'let' : v;
  const u = wg ? 'T.texU' : 'texU',
    w = wg ? 'T.texV' : 'texV';
  const read = key =>
    wg ? `textureSampleGrad(${key}T,${key}S,blendUV,i,blendX,blendY)` : `textureGrad(${key},vec3(blendUV,slot),blendX,blendY)`;
  return `
  if (${p}materialResponse>0.5 && ${u}[i].w>=0.21 && ${u}[i].w<1.0 && ${w}[i].w<0.12) {
    ${f} fade=1.0-smoothstep(650.0,4400.0,distance(${p}cameraPosition,vWorld));
    if (fade>0.0) {
      ${uv} blendUV=${v}(-at.y,at.x)*0.57+${v}(0.38,0.73);
      ${uv} blendX=${v}(-gx.y,gx.x)*0.57; ${uv} blendY=${v}(-gy.y,gy.x)*0.57;
      ${f} cover=0.5+0.5*sin(vWorld.x/173.0+vWorld.y/253.0)*sin(vWorld.y/139.0-vWorld.x/281.0);
      ${f} k=fade*mix(0.16,0.52,cover);
      ${wg ? `t=vec4f(mix(t.rgb,${read('map')}.rgb,k),t.a);` : `t.rgb=mix(t.rgb,${read('map')}.rgb,k);`}
      ${vgNormal(wg, read('bump'))}
    }
  }`;
}
function vgNormal(wg, sample) {
  const v = wg ? 'vec3f' : 'vec3';
  // Inverse of the alternate UV quarter turn, so blend does not rotate the surface normal.
  return `${wg ? 'let' : 'vec3'} alternate=${sample}.xyz*2.0-1.0;
      b=normalize(mix(b,${v}(alternate.y,-alternate.x,max(0.01,alternate.z)),k));`;
}
// The archive's intensity mask can be zero even where a normal or color map is bright.
// Desaturating that mask or adding Fresnel without it makes glass/paint appear metallic.
export function authoredFresnel(wg, cosine) {
  const v = wg ? 'vec3f' : 'vec3',
    p = wg ? 'P.' : '';
  const grazing = `pow(1.0-${cosine},5.0)`,
    legacy = `f0+(1.0-f0)*${grazing}`,
    masked = `f0+max(mask*(1.0-0.70*rough)-f0,${v}(0.0))*${grazing}`;
  return `mix(${legacy},${masked},${p}materialResponse)`;
}
