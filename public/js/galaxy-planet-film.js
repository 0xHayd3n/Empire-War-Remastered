// The same fragment exposure in GLSL and WGSL. All surface detail comes from
// the mounted Planet.fx maps. Work in approximate linear light until output:
// the strategic renderer (including its UI) uses a display-RGB attachment.
export function galaxyPlanetFilm(wg, simpleCloud = false, fixed = false) {
  const v = wg ? 'vec3f' : 'vec3',
    u = wg ? 'U.' : '',
    i = wg ? 'v.' : '';
  const letVar = (type, name, expr) => `${wg ? 'let' : type} ${name} = ${expr};`;
  const f = (name, expr) => letVar('float', name, expr),
    c = (name, expr) => letVar(v, name, expr);
  const sample = (tex, uv) => (wg ? `textureSample(${tex}T,${tex}S,${uv})` : `texture2D(${tex},${uv})`);
  const result = wg ? 'return vec4f' : 'gl_FragColor=vec4';
  return `if (${u}galaxyExposure > 0.5) {
    ${c('L', fixed ? `${i}vLight` : `normalize(${i}vLight)`)}
    ${f('horizon', 'smoothstep(-0.06,0.09,L.z)')}
    ${c('up', `${v}(0.0,0.0,1.0)`)}
    ${c('N', fixed ? 'up' : `normalize(mix(up,normal.rgb*2.0-1.0,0.78*${u}hasRelief) + up*0.0001)`)}
    ${f('cloudCover', `clamp(cloud.a*${u}cloudLayer,0.0,1.0)`)}
    ${c('CN', simpleCloud ? 'up' : `normalize(mix(up,${sample('cloudNormalMap', i + 'vCloudUv')}.rgb*2.0-1.0,0.68*${u}hasCloudRelief) + up*0.0001)`)}
    ${f('blocker', fixed ? '0.0' : `${sample('cloudMap', `${i}vCloudUv + 0.0018*L.xy/max(0.22,L.z)`)}.a*${u}cloudLayer`)}
    ${c('sun', `${u}sunColor*2.65`)}
    // Authored fill often represents studio lighting, not light on the night
    // hemisphere. Account for weak indirect illumination separately from cities.
    ${c('fill', `${u}planetFinish.x*${v}(0.78,0.87,1.0) + 0.018*${i}vFill*horizon`)}
    ${c('ground', `base.rgb*base.rgb*(fill + sun*${u}diffuse*max(dot(N,L),0.0)*horizon*(1.0-0.58*blocker))`)}
    ${c('tops', `cloud.rgb*cloud.rgb*(fill + sun*max(dot(CN,L),0.0)*horizon)`)}
    ${f('shine', fixed ? '0.0' : `pow(clamp(dot(N,normalize(${i}vHalf)),0.0,1.0),40.0)*normal.a*${u}hasRelief*horizon`)}
    ${c('lights', `${u}cityColor*base.a*${u}hasNightLights*(1.0-smoothstep(-0.24,0.03,L.z))`)}
    ${c('terrain', `mix(ground+0.32*lights+0.48*shine*${u}specular*sun,tops,cloudCover)`)}
    // Slant path through a thin spherical atmosphere, finite at the horizon.
    ${f('mu', `clamp(${i}vFacing,0.0,1.0)`)}
    ${f('column', '0.028/(sqrt(mu*mu+0.006)+mu)')}
    ${f('scatter', `(1.0-exp(-column*clamp(${u}atmosphere.a,0.0,2.0)*${u}planetFinish.y))*smoothstep(-0.06,0.38,L.z)`)}
    ${c('airTint', `max(${v}(0.0),${u}atmosphere.rgb)`)}
    ${c('radiance', `terrain*(1.0-scatter*clamp(max(airTint.r,max(airTint.g,airTint.b)),0.0,1.0)) + sun*airTint*scatter`)}
    // Gentle highlight shoulder, without a global filter over labels or fleets.
    ${f('peak', 'max(radiance.r,max(radiance.g,radiance.b))')}
    ${result}(sqrt(max(radiance,${v}(0.0))/(1.0+0.28*peak)),${i}vAlpha);
    ${wg ? '' : 'return;'}
  }`;
}
