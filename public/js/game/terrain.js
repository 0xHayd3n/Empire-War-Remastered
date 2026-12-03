import * as THREE from 'three';
import {dayWater} from '../daywater.js';
import {orbitShader} from '../orbitcolor.js';
import { groundFillShader, nearGroundShader, terrainSurfaceShader } from '../landlight.js';
import { terrainRelief } from '../tacticalmaterial.js';
import { airShader, footprintShader, lowland } from '../battlefield.js';
import { wetSurface, wetLayerShader } from '../groundrain.js';
import { waterShader } from '../fieldreceivers.js';
import { soilColor, soilGrid } from './groundday.js';
import { profile } from '../texture-showcase/store.js';
import { forestAir, showerSky, ringShader } from '../endor-weather.js';
import { woodFunctions, woodGround, woodMist } from '../woodland-light.js';
import { forestSlot, forestShader, scanSamplers } from '../forestfloor.js';
import { liquidGeometry, slideShader } from './liquid-sheet.js';
import { BANK_HEIGHT } from './endor-habitat.js';
import { landscapeBlend, applyLandscapeBlend } from './endor-blend.js';
import { endorFloor } from './endorfloor.js';
import { endorLandscape } from './endor-landscape.js';
import { reviewedLandscape } from './reviewed-landscape.js';
import { selectStockLandscape } from '../landscape-recipes.js';
import { edition } from '../edition.js';
import { lighting } from '../model.js';
import { gfx } from '../gfx.js';
import { battlePrefs } from '../battlerealism.js';
import { cubicShader } from '../imagesampling.js';
import { strength } from '../battlelook.js';
import { loadDDS, loadTexture } from '../dds.js';

import { compositionShader } from './ground-composition.js';
import { CELL, reliefCutVertex, scorchedSoil } from './terrain-cell.js';
import { enableTerrainCulling } from './terrain-visibility.js';
export { CELL };

// The mod-effect layer (a mod's own compiled shaders, d3d9/material.js and model.js) is asked for once, on demand. It
// is absent until its port lands, and on almost every map it has no terrain effect to offer: Universal then draws the
// ground and the liquids with its own programs exactly as before.
let effectLayer;
function modEffects() {
  return (effectLayer ??= Promise.all([import('../d3d9/material.js'), import('../model.js')])
    .then(([material, model]) =>
      typeof material.loadModEffect === 'function' && typeof material.loadGameEffect === 'function' &&
      typeof material.alphaBlendedEffect === 'function' && typeof model.gameEffectMaterial === 'function'
        ? {
            loadModEffect: material.loadModEffect,
            loadGameEffect: material.loadGameEffect,
            alphaBlendedEffect: material.alphaBlendedEffect,
            gameEffectMaterial: model.gameEffectMaterial,
            changingValues: material.CHANGING_VALUES
          }
        : null)
    .catch(() => null));
}

// The effect a mod's own copy of `shader` stands for at the current shader detail, or null when there is none: the
// original game's own effect, a mod's rebuild of it, a copy that cannot be translated, or no mod-effect layer.
async function modTerrainEffect(shader) {
  const effects = await modEffects();
  return effects ? effects.loadModEffect(shader, gfx.shader | 0) : null;
}
const TILE = 512;
const SLOTS = 64;

const VERT = `
  in vec4 layers; in vec2 corner; in float shade;
  uniform vec4 reliefPatch;
  out vec2 vCorner; out vec3 vNormal; out vec3 vWorld; out float vShade; flat out vec4 vLayers;
  void main() {
    vCorner = corner; vLayers = layers; vShade = shade;
    vNormal = normal; vWorld = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    ${reliefCutVertex(false)}
  }`;

const terrainFragment = (mixed, survey = false) => `
  precision highp sampler2DArray;
  uniform sampler2DArray map, bump;
  uniform ${mixed?'sampler2DArray':'sampler2D'} soilColor, soilSurface;
  uniform vec4 texU[${SLOTS}], texV[${SLOTS}];
  uniform vec3 matDiffuse[${SLOTS}], matSpecular[${SLOTS}];
  uniform sampler2D fog, clouds; uniform float side, detail, terrainLayers, groundWet, waterLine; uniform vec3 cloudAt;
  uniform vec4 glowAt[8], glowTint[8], occAt[16];
  uniform vec3 sunDir, sunColor, fillDir, fillColor, fillDir2, fillColor2, ambient, fogTint; uniform vec2 fogRange;
  uniform highp sampler2DShadow shadowMap; uniform mat4 shadowMatrix; uniform float shadowOn, shadowTexel;
  uniform mat3 orbitPos,orbitNeg; uniform float landProbeOn; uniform vec3 wideShadow; uniform vec4 forestWeather;
  uniform vec4 landGround,receiverMap; uniform mat4 hullShadowMatrix; uniform vec3 hullShadowParams; uniform highp sampler2DShadow hullShadowMap;
  ${orbitShader('glsl')}
  ${groundFillShader(false)}
  uniform float forestSlot, fullTerrain, terrainContactMask;
  ${survey ? `// Strategic exposures have no tactical receivers, weather, remaster passes or shadow casters.
  #define fullTerrain 0.0
  #define forestSlot 0.0
  #define shadowOn 0.0
  #define landGround vec4(0.0)
  #define landProbeOn 0.0
  #define receiverMap vec4(0.0)
  #define groundWet 0.0` : ''}
  bool remasteredReceiver(){ return ${mixed?'true':'fullTerrain>.5'}; }
  float sunlit(vec3 wp,vec3 normal) {
    if (shadowOn < 0.5) return 1.0;
    vec3 p = (shadowMatrix * vec4(wp+(wideShadow.x>0.0?normal*.48*wideShadow.x:vec3(0.,0.,1.5)),1.0)).xyz;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
    float d = p.z - (wideShadow.x>0.0?.44*wideShadow.y:.0015), o = shadowTexel * 1.3, s = texture(shadowMap, vec3(p.xy, d));
    s += texture(shadowMap, vec3(p.xy + vec2(-o, -o), d)) + texture(shadowMap, vec3(p.xy + vec2(o, -o), d)) + texture(shadowMap, vec3(p.xy + vec2(-o, o), d)) + texture(shadowMap, vec3(p.xy + vec2(o, o), d));
    vec2 e = min(p.xy, 1.0 - p.xy);
    return mix(1.0, (landGround.w>0.0 || remasteredReceiver()) ? s/5.0 : mix(0.5, 1.0, s / 5.0), smoothstep(0.0, 0.05, min(e.x, e.y)));
  }
  ${nearGroundShader(false, true)}
  in vec2 vCorner; in vec3 vNormal; in vec3 vWorld; in float vShade; flat in vec4 vLayers;
  out vec4 outColor;
  vec3 n, toEye, dPx, dPy, soft, direct, terrainSky;
  ${terrainSurfaceShader(false)}
  float nearK;
  uniform sampler2D canopyMap;
  uniform vec4 landStyle;
  ${woodFunctions(false)}
  ${scanSamplers(false,mixed)}
  ${landscapeBlend(false,mixed)}
  uniform float textureCubic, materialResponse;
  ${cubicShader('glsl', true)}
  uniform vec4 fieldLook;
  uniform float fieldAtmosphere;
  ${survey ? '#define fieldLook vec4(0.0)\n#define fieldAtmosphere 0.0' : ''}
  ${airShader(false)}
  ${footprintShader(false)}
  vec3 layer(float slot) {
    int i = int(slot + 0.5);
    vec3 U = texU[i].xyz, V = texV[i].xyz;
    vec3 at = vec3(dot(U, vWorld), dot(V, vWorld), slot);
    vec2 gx = vec2(dot(U, dPx), dot(V, dPx)), gy = vec2(dot(U, dPy), dot(V, dPy));
    ${forestShader(false,mixed)}
    if(fieldLook.z>0.0){float k=detailWidth(gx,gy,vec2(textureSize(map,0).xy));gx*=k;gy*=k;}
    vec4 t = textureGrad(map, at, gx, gy);
    if (textureCubic > 0.0) {
      vec2 size = vec2(textureSize(map,0).xy);
      float span = max(length(gx*size),length(gy*size));
      if (span < 1.0) t.rgb=mix(t.rgb,cubicRGB(at.xy,size,slot),1.0-smoothstep(0.55,1.0,span));
    }
    vec3 b = textureGrad(bump, at, gx, gy).xyz * 2.0 - 1.0;
    ${mixed || survey ? '' : terrainRelief(false)}
    const vec3 Y = vec3(0.299, 0.587, 0.114);
    float mean = 0.0;
    if (terrainLayers > 0.0 || nearK > 0.0) mean = dot(textureLod(map,at,9.0).rgb,Y);
    if (terrainLayers > 0.0) {
      // Broad variation from this layer's own atlas slice; keep paths, alpha and paint boundaries in place.
      vec2 macro = at.xy * 0.29 + vec2(0.37,0.71);
      float field = dot(textureGrad(map,vec3(macro,slot),gx*0.29,gy*0.29).rgb,Y);
      t.rgb *= mix(1.0,clamp((field+0.06)/(mean+0.06),0.57,1.48),terrainLayers*0.77);
    }
    if (nearK > 0.0) {
      vec3 fine = vec3(at.xy * 7.0, slot);
      vec3 tf = textureGrad(map, fine, gx * 7.0, gy * 7.0).rgb;
      t.rgb *= mix(1.0, clamp(dot(tf, Y) / max(mean, 0.04), 0.55, 1.6), nearK);
      vec3 bd = textureGrad(bump, fine, gx * 7.0, gy * 7.0).xyz * 2.0 - 1.0;
      b = normalize(b + vec3(bd.xy, 0.0) * nearK * 0.8);
    }
    mat3 frame = terrainFrame(n,U,V);
    vec3 sn = normalize(frame*vec3(b.xy,max(.01,b.z)));
    float shine = clamp(dot(sn, normalize(toEye+sunDir)), 0.0, 1.0); shine *= shine; shine *= shine; shine *= shine; shine *= shine;
    vec3 paint=landProbeOn>0.0?orbitDecode(t.rgb):t.rgb;
    vec3 result=paint * (direct * clamp(dot(sn, sunDir), 0.0, 1.0) + terrainFill(sn)) * matDiffuse[i] + t.a * shine * 0.5 * direct * matSpecular[i];
    ${wetLayerShader(false)}
    return ${mixed?'landProbeOn>0.0?max(result,vec3(0.)):orbitDecode(max(result,vec3(0.)))':'landProbeOn>0.0?orbitEncode(max(result,vec3(0.0))):result'};
  }
  ${mixed?'uniform vec4 groundMixA,groundMixB;'+compositionShader(false):''}
  void main() {
    n = normalize(vNormal); toEye = normalize(cameraPosition - vWorld);
    dPx = dFdx(vWorld); dPy = dFdy(vWorld);
    float dist = distance(cameraPosition,vWorld);
    nearK = ${survey ? '0.0' : 'max(detail * (1.0 - smoothstep(25.0,260.0,dist)),terrainLayers * 0.85 * (1.0 - smoothstep(160.0,1200.0,dist)))'};
    soft = ambient + fillColor * max(dot(n, fillDir), 0.0) + fillColor2 * max(dot(n, fillDir2), 0.0);
    float vis=groundSun(vWorld,n); vec3 cl=texture(clouds,(vWorld.xy+cloudAt.xy)/cloudAt.z).rgb;
    direct=sunColor;
    terrainSky=vec3(1.);
    if(landGround.w>0.0 || remasteredReceiver()){direct*=cl*vis;}else if(receiverMap.z>0.0)direct*=cl;
    ${woodGround(false)}
    // Baked darkness is local sky shelter, not a black overlay on sun, fog, waterbed or emitters.
    float shelter=fullTerrain>.5?1.:mix(.55,1.,clamp(vShade,0.,1.));terrainSky*=shelter;soft*=shelter;
    ${mixed?'vec4 keep=1.-step(vec4(2.),vec4(texU[int(vLayers.x)].w,texU[int(vLayers.y)].w,texU[int(vLayers.z)].w,texU[int(vLayers.w)].w));':''}
    vec3 c;
    float bank=fullTerrain>.5 ? 1.-smoothstep(0.,${BANK_HEIGHT},vWorld.z-waterLine) : 0.;
#ifdef GROUND_COMPOSITION
    c=composed(vLayers,vCorner);
#else
    if(bank>=1.)c=layer(63.);
    else if (vLayers.x == vLayers.y && vLayers.x == vLayers.z && vLayers.x == vLayers.w) c = layer(vLayers.x);
    else {
      vec4 w = vec4((1.0 - vCorner.x) * (1.0 - vCorner.y), vCorner.x * (1.0 - vCorner.y), (1.0 - vCorner.x) * vCorner.y, vCorner.x * vCorner.y);
      ${mixed?'w=mix(w,forestWeights(vCorner),1.-dot(w,keep));':'if(fullTerrain>1.5) w=forestWeights(vCorner);'}
      if (vLayers.y == vLayers.x) { w.x += w.y; w.y = 0.0; }
      if (vLayers.z == vLayers.x) { w.x += w.z; w.z = 0.0; } else if (vLayers.z == vLayers.y) { w.y += w.z; w.z = 0.0; }
      if (vLayers.w == vLayers.x) { w.x += w.w; w.w = 0.0; } else if (vLayers.w == vLayers.y) { w.y += w.w; w.w = 0.0; } else if (vLayers.w == vLayers.z) { w.z += w.w; w.w = 0.0; }
      ${applyLandscapeBlend(false,mixed)}
      c = vec3(0.0);
      if (w.x > 0.) c += layer(vLayers.x) * w.x;
      if (w.y > 0.) c += layer(vLayers.y) * w.y;
      if (w.z > 0.) c += layer(vLayers.z) * w.z;
      if (w.w > 0.) c += layer(vLayers.w) * w.w;
    }
    if(bank>0. && bank<1.)c=mix(c,layer(63.),bank);
#endif
    ${mixed?'c=orbitEncode(c);':'if(fullTerrain>.5)c=orbitEncode(c);'}
    if(landGround.w<0.5 && !remasteredReceiver()){if(receiverMap.z>0.0)c*=vis;else c*=cl*vis;}
    ${survey ? '' : `${scorchedSoil(false)}
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      vec4 G = glowAt[i];
      if (G.w <= 0.0) continue;
      float d = distance(vWorld, G.xyz) / G.w;
      if (d < 1.0) glow += glowTint[i].rgb * glowTint[i].a * (1.0 - d) * (1.0 - d);
    }
    float occ = 1.0;
    for (int i = 0; i < 16; i++) {
      vec4 O = occAt[i];
      if (O.z <= 0.0) continue;
      float d = distance(vWorld.xy, O.xy) / O.z;
      if (d < 1.0) occ *= 1.0 - O.w * (1.0 - d) * (1.0 - d);
    }
    c = c * occ + glow * (vec3(0.35) + c);`}
    if(fullTerrain>.5){${woodMist(false,'c','vWorld')}${forestAir(false,false,'vWorld','c')}}
    if(fieldLook.x>0.0)c=mix(c,fogTint,airDepth(vWorld));
    float seen = texture(fog, vWorld.xy / side).r;
    float clear = fogRange.y > 0.0 ? clamp((fogRange.y - distance(cameraPosition, vWorld)) / max(1.0, fogRange.y - fogRange.x), 0.0, 1.0) : 1.0;
    outColor = vec4(mix(fogTint, c * mix(0.3, 1.0, seen), clear), 1.0-terrainContactMask);
  }`;

function texturePlanes(L) {
  const k = 1 / (L.tile > 0 ? L.tile : 215),
    s = Math.sin(L.tilt || 0),
    c = Math.cos(L.tilt || 0),
    S = Math.sin(L.turn || 0),
    C = Math.cos(L.turn || 0);
  return [
    [k * C, -k * S, 0, 0],
    [k * c * S, k * c * C, -k * s, 0]
  ];
}

const BLOCK = 16;
const blocksOf = w => Math.max(1, w >> 2) ** 2;
function flatBlocks(w, [r, g, b, a]) {
  const out = new Uint8Array(blocksOf(w) * BLOCK),
    c = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
  for (let o = 0; o < out.length; o += BLOCK) {
    out[o] = out[o + 1] = a;
    out[o + 8] = out[o + 10] = c & 255;
    out[o + 9] = out[o + 11] = c >> 8;
  }
  return out;
}
function dxt1To5(src) {
  const n = src.length / 8,
    out = new Uint8Array(n * BLOCK);
  for (let i = 0; i < n; i++) {
    out[i * BLOCK] = out[i * BLOCK + 1] = 255;
    out.set(src.subarray(i * 8, i * 8 + 8), i * BLOCK + 8);
  }
  return out;
}
function doubled(src, w) {
  const ob = Math.max(1, w >> 2),
    W = w * 2,
    nb = Math.max(1, W >> 2),
    out = new Uint8Array(nb * nb * BLOCK);
  const ai = new Uint8Array(16),
    ci = new Uint8Array(16);
  for (let by = 0; by < nb; by++)
    for (let bx = 0; bx < nb; bx++) {
      const from = (Math.min(ob - 1, by >> 1) * ob + Math.min(ob - 1, bx >> 1)) * BLOCK,
        to = (by * nb + bx) * BLOCK;
      let bits = 0,
        have = 0,
        p = from + 2;
      for (let i = 0; i < 16; i++) {
        while (have < 3) {
          bits |= src[p++] << have;
          have += 8;
        }
        ai[i] = bits & 7;
        bits >>= 3;
        have -= 3;
      }
      for (let i = 0; i < 16; i++) ci[i] = (src[from + 12 + (i >> 2)] >> ((i & 3) * 2)) & 3;
      out[to] = src[from];
      out[to + 1] = src[from + 1];
      for (let k = 8; k < 12; k++) out[to + k] = src[from + k];
      const ox = W >= 8 ? (bx & 1) * 2 : 0,
        oy = W >= 8 ? (by & 1) * 2 : 0;
      bits = 0;
      have = 0;
      p = to + 2;
      for (let i = 0; i < 16; i++) {
        const j = (oy + ((i >> 2) >> 1)) * 4 + ox + ((i & 3) >> 1);
        bits |= ai[j] << have;
        have += 3;
        while (have >= 8) {
          out[p++] = bits & 255;
          bits >>= 8;
          have -= 8;
        }
        out[to + 12 + (i >> 2)] |= ci[j] << ((i & 3) * 2);
      }
    }
  return out;
}
function layerChain(dds, flat) {
  const levels = Math.log2(TILE) + 1;
  let chain = null,
    w = 0;
  const dxt1 = dds && dds.format === THREE.RGBA_S3TC_DXT1_Format,
    dxt5 = dds && dds.format === THREE.RGBA_S3TC_DXT5_Format;
  if (dds && dds.compressed && dds.width === dds.height && (dds.width & (dds.width - 1)) === 0 && (dxt1 || dxt5)) {
    chain = dds.mipmaps.map(m => (dxt1 ? dxt1To5(m.data) : m.data));
    w = dds.width;
    while (w > TILE && chain.length > 1) {
      chain.shift();
      w >>= 1;
    }
    while (w < TILE) {
      chain.unshift(doubled(chain[0], w));
      w *= 2;
    }
    if (w !== TILE) chain = null;
  }
  if (!chain) return Array.from({ length: levels }, (_, k) => flatBlocks(TILE >> k, flat));
  for (let k = chain.length; k < levels; k++) chain.push(flatBlocks(TILE >> k, flat));
  return chain.slice(0, levels).map((d, k) => (d.length === blocksOf(TILE >> k) * BLOCK ? d : flatBlocks(TILE >> k, flat)));
}
function arrayTexture(chains) {
  const depth = Math.max(1, chains.length),
    mips = [];
  for (let k = 0; k <= Math.log2(TILE); k++) {
    const w = Math.max(1, TILE >> k),
      each = blocksOf(w) * BLOCK,
      data = new Uint8Array(each * depth);
    chains.forEach((c, i) => data.set(c[k], i * each));
    mips.push({ data, width: w, height: w });
  }
  const tex = new THREE.CompressedArrayTexture(mips, TILE, TILE, depth, THREE.RGBA_S3TC_DXT5_Format);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function heightAt(t, x, y, renderedTriangles = false, surface = t.craterSurface) {
  const n = t.size,
    gx = Math.min((t.width ?? n) - 1.001, Math.max(0, x / CELL)),
    gy = Math.min((t.height ?? n) - 1.001, Math.max(0, y / CELL));
  const ix = gx | 0,
    iy = gy | 0,
    fx = gx - ix,
    fy = gy - iy,
    h = t.heights;
  const a = h[iy * n + ix],
    b = h[iy * n + ix + 1],
    c = h[(iy + 1) * n + ix],
    d = h[(iy + 1) * n + ix + 1];
  // Only new solo battles install a gameplay surface. Resolve building pads
  // AFTER the soil so a hit below a raised platform never lowers its top.
  const offset = surface?.offsetAt(x,y) || 0;
  let v = (renderedTriangles || offset !== 0 ? (fx >= fy ? a + fx*(b-a) + fy*(d-b) : a + fy*(c-a) + fx*(d-c))
    : (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) + offset;
  const L = t.padTop;
  if (L && x >= 0 && y >= 0) {
    const i = (x / L.cell) | 0,
      j = (y / L.cell) | 0;
    if (i < L.w && j < L.w) {
      const top = L.a[j * L.w + i];
      if (top > v) v = top;
    }
  }
  // Battlefront: rock faces that can be walked on (hills and ramps of rock), as ground
  const K = t.rockTop;
  if (K && x >= 0 && y >= 0) {
    const i = (x / K.cell) | 0,
      j = (y / K.cell) | 0;
    if (i < K.w && j < K.w) {
      const top = K.a[j * K.w + i];
      if (top > v) v = top;
    }
  }
  return v;
}

// Return the first downward crossing of the ground over a projectile segment.
// Terrain heights along a line are quadratic inside a bilinear grid cell;
// inspect each crossed cell, including the interior minimum of clearance.
export function terrainStrike(t, x0, y0, z0, x1, y1, z1, max = 1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  if (!(dx || dy || dz) || !(max > 0)) return -1;
  const clearance = f => z0 + dz * f - heightAt(t, x0 + dx * f, y0 + dy * f);
  const root = (a, b) => {
    for (let i = 0; i < 14; i++) {
      const m = (a + b) * 0.5;
      if (clearance(m) > 0) a = m;
      else b = m;
    }
    return b;
  };
  const boundary = (p, d) => (d > 0 ? (Math.floor(p / CELL) + 1) * CELL - p : (Math.ceil(p / CELL) - 1) * CELL - p) / d;
  const stepX = dx ? CELL / Math.abs(dx) : Infinity,
    stepY = dy ? CELL / Math.abs(dy) : Infinity;
  let tx = dx ? boundary(x0, dx) : Infinity, ty = dy ? boundary(y0, dy) : Infinity;
  let a = 0, za = clearance(0);
  while (a < max) {
    const b = Math.min(tx, ty, max);
    if (b > a) {
      const m = (a + b) * 0.5, zm = clearance(m), zb = clearance(b);
      if (za > 0) {
        if (zm <= 0) return root(a, m);
        // Probe an interior trough even if neither the ends nor the midpoint
        // are below the surface. Recheck against the real height (pads/scars).
        const curvature = 2 * (za - 2 * zm + zb);
        if (curvature > 0) {
          const u = (curvature + za - zb) / (2 * curvature);
          if (u > 0 && u < 1) {
            const q = a + (b - a) * u;
            if (clearance(q) <= 0) return root(a, q);
          }
        }
      }
      // Do not hit the launching cell just because the muzzle was below its
      // surface. Once the projectile clears the ground, it can strike again.
      if (zm > 0 && zb <= 0) return root(m, b);
      a = b;
      za = zb;
    }
    if (tx <= b) tx += stepX;
    if (ty <= b) ty += stepY;
  }
  return -1;
}

export function fogTexture(t) {
  if (t.fog) return t.fog;
  const m = Math.ceil(t.size / 2),
    data = new Uint8Array(m * m).fill(255);
  const tex = new THREE.DataTexture(data, m, m, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  t.fog = tex;
  t.fogSeen = new Uint8Array(m * m);
  return tex;
}
export function paintFog(t, eyes, remember = true, dt = 0, regrow = 6) {
  const tex = fogTexture(t),
    d = tex.image.data,
    m = tex.image.width,
    seen = t.fogSeen,
    cell = CELL * 2;
  const light = (t.fogLight ||= new Float32Array(d.length));
  if (!eyes) {
    // A temporary reveal only changes what the fog texture shows. Remembered
    // exploration stays untouched so the next normal tick restores it.
    d.fill(255);
    if (remember) {
      light.fill(1);
      seen.fill(1);
    }
    tex.needsUpdate = true;
    return;
  }
  const fall = regrow > 0 ? dt / regrow : 1;
  for (let i = 0; i < light.length; i++) if (light[i] > 0) light[i] = Math.max(0, light[i] - fall);
  for (const [x, y, r] of eyes) {
    const cx = x / cell,
      cy = y / cell,
      cr = r / cell,
      r2 = cr * cr;
    for (let j = Math.max(0, Math.floor(cy - cr)); j <= Math.min(m - 1, Math.ceil(cy + cr)); j++)
      for (let i = Math.max(0, Math.floor(cx - cr)); i <= Math.min(m - 1, Math.ceil(cx + cr)); i++)
        if ((i - cx) ** 2 + (j - cy) ** 2 <= r2) {
          light[j * m + i] = 1;
          seen[j * m + i] = 1;
        }
  }
  for (let i = 0; i < d.length; i++) d[i] = seen[i] ? 150 + Math.round(105 * light[i]) : 0;
  tex.needsUpdate = true;
}

// The ground round the map, so its edge is not a cliff into nothing (ours: the battlefield's edge was where the
// scene ended). The map's heights and textures carry on mirrored across each edge, so the ground runs on without a
// seam, on grid lines (in cells past the edge) `near` of them one cell apart, then each `grow` times further than
// the last out to `reach`, and a last line at `horizon`. Heights are averaged over each line's spacing (no
// sparkle far off) and level out to the map's mean height from `flat` of `reach` to `reach`.
const APRON = { near: 6, grow: 1.28, reach: 700, horizon: 2000, flat: 0.55 };

function apronLines() {
  const out = [];
  let d = 0,
    s = 1;
  for (let k = 0; d < APRON.reach; k++) {
    d += Math.max(1, Math.round(s));
    out.push(d);
    if (k >= APRON.near) s *= APRON.grow;
  }
  out.push(APRON.horizon);
  return out;
}

// The ring's grid (cached on the terrain): its lines on each axis (cells), and at each crossing the height,
// shade and the map cell it mirrors.
export function apronGrid(t) {
  if (t.apron) return t.apron;
  const n = t.size,
    N = n - 1,
    H = t.heights,
    L = apronLines(),
    axis = [...L.slice().reverse().map(d => -d), ...Array.from({ length: n }, (_, i) => i), ...L.map(d => N + d)],
    m = axis.length,
    P = 2 * N,
    mir = i => {
      i = ((Math.round(i) % P) + P) % P;
      return i > N ? P - i : i;
    },
    gap = k => Math.max(k > 0 ? axis[k] - axis[k - 1] : 1, k < m - 1 ? axis[k + 1] - axis[k] : 1);
  let mean = 0;
  for (let i = 0; i < H.length; i++) mean += H[i];
  mean /= H.length;
  const h = new Float32Array(m * m),
    shade = new Float32Array(m * m),
    cell = new Int32Array(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const x = axis[i],
        y = axis[j],
        out = Math.max(0, -x, x - N, -y, y - N),
        k = j * m + i,
        c = mir(y) * n + mir(x);
      cell[k] = c;
      shade[k] = t.shade ? Math.min(1, t.shade[c] / 254) : 1;
      if (!out) {
        h[k] = H[c];
        continue;
      }
      // averaged over the spacing round it (a few samples a side)
      const wx = gap(i),
        wy = gap(j),
        sx = Math.min(5, wx),
        sy = Math.min(5, wy);
      let sum = 0;
      for (let b = 0; b < sy; b++)
        for (let a = 0; a < sx; a++) {
          const px = x + (sx > 1 ? (a / (sx - 1) - 0.5) * wx : 0),
            py = y + (sy > 1 ? (b / (sy - 1) - 0.5) * wy : 0);
          sum += H[mir(py) * n + mir(px)];
        }
      const z = sum / (sx * sy),
        f = Math.min(1, Math.max(0, (out - APRON.flat * APRON.reach) / ((1 - APRON.flat) * APRON.reach))),
        e = f * f * (3 - 2 * f);
      h[k] = z + (mean - z) * e;
    }
  return (t.apron = { axis, m, N, h, shade, cell });
}

// The ring of ground as a mesh, drawn with the map's own ground material (so both renderers draw it alike).
function buildApron(t, slot, material) {
  const { axis, m, N, h, shade, cell } = apronGrid(t);
  const normals = new Float32Array(m * m * 3);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const i0 = Math.max(0, i - 1),
        i1 = Math.min(m - 1, i + 1),
        j0 = Math.max(0, j - 1),
        j1 = Math.min(m - 1, j + 1),
        nx = -(h[j * m + i1] - h[j * m + i0]) / ((axis[i1] - axis[i0]) * CELL),
        ny = -(h[j1 * m + i] - h[j0 * m + i]) / ((axis[j1] - axis[j0]) * CELL),
        len = Math.hypot(nx, ny, 1),
        o = (j * m + i) * 3;
      normals[o] = nx / len;
      normals[o + 1] = ny / len;
      normals[o + 2] = 1 / len;
    }
  const quads = [];
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < m - 1; i++) if (!(axis[i] >= 0 && axis[i + 1] <= N && axis[j] >= 0 && axis[j + 1] <= N)) quads.push(j * m + i);
  const tris = quads.length * 2,
    pos = new Float32Array(tris * 9),
    nor = new Float32Array(tris * 9),
    lay = new Float32Array(tris * 12),
    cor = new Float32Array(tris * 6),
    sh = new Float32Array(tris * 3);
  let v = 0;
  for (const a of quads) {
    const b = a + 1,
      c = a + m,
      d = c + 1,
      L = quadLayers(t, slot, [cell[a], cell[b], cell[c], cell[d]]),
      i0 = a % m,
      j0 = (a / m) | 0;
    for (const k of [a, b, d, a, d, c]) {
      const i = k % m,
        j = (k / m) | 0,
        o = v * 3;
      pos[o] = axis[i] * CELL;
      pos[o + 1] = axis[j] * CELL;
      pos[o + 2] = h[k];
      nor[o] = normals[k * 3];
      nor[o + 1] = normals[k * 3 + 1];
      nor[o + 2] = normals[k * 3 + 2];
      lay.set(L, v * 4);
      cor[v * 2] = i - i0;
      cor[v * 2 + 1] = j - j0;
      sh[v] = shade[k];
      v++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('layers', new THREE.BufferAttribute(lay, 4));
  geo.setAttribute('corner', new THREE.BufferAttribute(cor, 2));
  geo.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = 'GroundApron';
  return mesh;
}

function quadLayers(t, slot, quad) {
  const any = quad.find(i => slot.has(t.layerIndex[i]));
  return quad.map(i => {const j=slot.has(t.layerIndex[i])?i:any,raw=slot.get(t.layerIndex[j])??0;return t.paint?.floorLayout && j!==undefined?t.paint.floorLayout.slotAt(j,raw):raw;});
}

// Shared by the renderer and the installed-map geometry qualification pass.
// Keep the actual cell topology, including omitted TED holes, in one place.
export function terrainGeometry(t) {
  const n = t.size, width = t.width ?? n, height = t.height ?? n,
    h = t.heights;
  const normals = new Float32Array(n * n * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const l = h[y * n + Math.max(0, x - 1)],
        r = h[y * n + Math.min(width - 1, x + 1)],
        d = h[Math.max(0, y - 1) * n + x],
        u = h[Math.min(height - 1, y + 1) * n + x];
      // On the perimeter the clamped samples are only one cell apart.
      const nx = (l - r) / (CELL * (x > 0 && x < width - 1 ? 2 : 1)),
        ny = (d - u) / (CELL * (y > 0 && y < height - 1 ? 2 : 1)),
        len = Math.hypot(nx, ny, 1),
        o = (y * n + x) * 3;
      normals[o] = nx / len;
      normals[o + 1] = ny / len;
      normals[o + 2] = 1 / len;
    }
  const used = [...new Set([...t.layerIndex, ...(t.extraLayers || [])])]
    .filter(i => t.layers[i] && t.layers[i].texture)
    .sort((a, b) => a - b);
  const bare = i => !!t.layers[t.layerIndex[i]]?.hole;
  const slot = new Map(used.map((i, k) => [i, k]));
  const tris = (width - 1) * (height - 1) * 2;
  const pos = new Float32Array(tris * 9),
    nor = new Float32Array(tris * 9),
    lay = new Float32Array(tris * 12),
    cor = new Float32Array(tris * 6),
    sh = new Float32Array(tris * 3);
  let v = 0;
  const triAt = new Int32Array(tris).fill(-1);
  const put = (ids, quad) => {
    const L = quadLayers(t, slot, quad),
      x0 = quad[0] % n,
      y0 = (quad[0] / n) | 0;
    ids.forEach(i => {
      const x = i % n,
        y = (i / n) | 0,
        o = v * 3;
      pos[o] = x * CELL;
      pos[o + 1] = y * CELL;
      pos[o + 2] = h[i];
      nor[o] = normals[i * 3];
      nor[o + 1] = normals[i * 3 + 1];
      nor[o + 2] = normals[i * 3 + 2];
      lay.set(L, v * 4);
      cor[v * 2] = x - x0;
      cor[v * 2 + 1] = y - y0;
      sh[v] = Math.min(1, t.shade[i] / 254);
      v++;
    });
  };
  for (let y = 0; y < height - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      const a = y * n + x,
        b = a + 1,
        c = a + n,
        d = c + 1;
      const q = (y * (width - 1) + x) * 2;
      if ([a, b, c, d].every(bare)) continue;
      triAt[q] = v;
      put([a, b, d], [a, b, c, d]);
      triAt[q + 1] = v;
      put([a, d, c], [a, b, c, d]);
    }
  const geo = new THREE.BufferGeometry();
  geo.setDrawRange(0, v);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('layers', new THREE.BufferAttribute(lay, 4));
  geo.setAttribute('corner', new THREE.BufferAttribute(cor, 2));
  geo.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
  geo.computeBoundingSphere();
  return {geo, triAt, slot, used};
}

// The ground drawn with a mod's own terrain effect, as the original game draws it: a pass per layer in layer order,
// each over the cells that layer touches, blended by that layer's blend texture (opaque at the vertices of that layer,
// and at the cells whose lowest layer it is, so the first layer drawn covers the cell), then the fog of war pass.
// Layer values as the game sets them: its textures, texture axes (diffuseTexU / V), material colours and shininess.
// Universal keeps its own ground mesh, its recipes, its soil and its apron: this draws in its place, over the same
// authored cells, and the cells it leaves out are the map's holes.
// Exported for the terrain tests and the installed-map evidence pass, like terrainGeometry.
export function effectGround(t, effects, effect, fogEffect, used) {
  const n = t.size,
    width = t.width ?? n,
    height = t.height ?? n,
    count = n * n,
    h = t.heights;
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * n + x,
        l = h[y * n + Math.max(0, x - 1)],
        r = h[y * n + Math.min(width - 1, x + 1)],
        d = h[Math.max(0, y - 1) * n + x],
        u = h[Math.min(height - 1, y + 1) * n + x];
      position[i * 3] = x * CELL;
      position[i * 3 + 1] = y * CELL;
      position[i * 3 + 2] = h[i];
      const nx = (l - r) / (CELL * (x > 0 && x < width - 1 ? 2 : 1)),
        ny = (d - u) / (CELL * (y > 0 && y < height - 1 ? 2 : 1)),
        len = Math.hypot(nx, ny, 1);
      normal[i * 3] = nx / len;
      normal[i * 3 + 1] = ny / len;
      normal[i * 3 + 2] = 1 / len;
    }
  // (the vertex streams translated effects take; the terrain effects read only position and normal)
  const attributes = {
    position: new THREE.BufferAttribute(position, 3),
    normal: new THREE.BufferAttribute(normal, 3),
    uv: new THREE.BufferAttribute(new Float32Array(count * 2), 2),
    tangent: new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    binormal: new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  };
  const geometryOf = () => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(((n - 1) * CELL) / 2, ((n - 1) * CELL) / 2, 0), n * CELL);
    return geometry;
  };
  const group = new THREE.Group();
  group.name = 'Mod terrain effect';
  const layers = used.filter(i => !t.layers[i].hole);
  const passIndex = new Map(layers.map((layer, k) => [layer, k]));
  const passes = layers.map((layer, k) => {
    const blend = new THREE.DataTexture(new Uint8Array(count * 4), n, n, THREE.RGBAFormat);
    blend.magFilter = blend.minFilter = THREE.LinearFilter;
    blend.wrapS = blend.wrapT = THREE.ClampToEdgeWrapping;
    blend.colorSpace = THREE.NoColorSpace;
    const L = t.layers[layer],
      [U, V] = texturePlanes(L);
    const material = effects.gameEffectMaterial(effects.alphaBlendedEffect(effect), {
      diffuseTexture: L.texture,
      normalTexture: L.bump || '',
      blendTexture: blend,
      diffuseTexU: U,
      diffuseTexV: V,
      blendTexScale: [1 / (CELL * n), 1 / (CELL * n)],
      blendTexOffset: [0.5 / n, 0.5 / n],
      materialDiffuse: [...(L.diffuse || [1, 1, 1]), 1],
      materialSpecular: [...(L.specular || [1, 1, 1]), 1],
      shininess: L.shininess ?? 32
    });
    // (each layer over the ones before it by its blend alpha)
    // (drawn among the opaque objects, ahead of them: blending set outright, as "normal" blending is off there)
    material.transparent = false;
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.SrcAlphaFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.depthWrite = true;
    material.depthFunc = THREE.LessEqualDepth;
    const geometry = geometryOf();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100 + k;
    group.add(mesh);
    return { blend, geometry };
  });
  let fogGeometry = null;
  if (fogEffect) {
    fogGeometry = geometryOf();
    const fog = new THREE.Mesh(fogGeometry, effects.gameEffectMaterial(fogEffect, {}));
    fog.frustumCulled = false;
    fog.renderOrder = -50;
    group.add(fog);
  }
  // The blend textures and each layer's cells, from the layer of every vertex (again after paving).
  const passOf = new Int32Array(count);
  const rebuild = () => {
    for (const pass of passes) pass.blend.image.data.fill(0);
    const opaque = (pass, vertex) => passes[pass].blend.image.data.fill(255, vertex * 4, vertex * 4 + 4);
    for (let i = 0; i < count; i++) {
      const pass = passIndex.get(t.layerIndex[i]);
      passOf[i] = pass === undefined ? -1 : pass;
      if (pass !== undefined) opaque(pass, i);
    }
    const cells = passes.map(() => []),
      all = [];
    const corner = [0, 0, 0, 0];
    const push = (list, a) => list.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
    for (let y = 0; y < height - 1; y++)
      for (let x = 0; x < width - 1; x++) {
        const a = y * n + x;
        corner[0] = passOf[a];
        corner[1] = passOf[a + 1];
        corner[2] = passOf[a + n];
        corner[3] = passOf[a + n + 1];
        let lowest = -1;
        for (let k = 0; k < 4; k++) {
          const pass = corner[k];
          if (pass < 0) continue;
          if (lowest < 0 || pass < lowest) lowest = pass;
          // (each layer once per cell)
          let seen = false;
          for (let j = 0; j < k; j++) if (corner[j] === pass) seen = true;
          if (!seen) push(cells[pass], a);
        }
        if (lowest < 0) continue;
        opaque(lowest, a);
        opaque(lowest, a + n);
        push(all, a);
      }
    passes.forEach((pass, k) => {
      pass.geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(cells[k]), 1));
      pass.blend.needsUpdate = true;
    });
    if (fogGeometry) fogGeometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(all), 1));
  };
  rebuild();
  group.userData.repave = rebuild;
  return group;
}

export async function buildTerrain(t, map, render, signal) {
  const {geo, triAt, slot, used} = terrainGeometry(t), n=t.size;
  const texU = [],
    texV = [],
    matDiffuse = [],
    matSpecular = [];
  for (let k = 0; k < SLOTS; k++) {
    const L = t.layers[used[k]] || {},
      [U, V] = texturePlanes(L);
    // UV planes use xyz; pack absorption and film response in the available w lanes.
    [U[3], V[3]] = wetSurface(L);
    texU.push(new THREE.Vector4(...U));
    texV.push(new THREE.Vector4(...V));
    matDiffuse.push(new THREE.Vector3(...(L.diffuse || [1, 1, 1])));
    matSpecular.push(new THREE.Vector3(...(L.specular || [1, 1, 1])));
  }
  const files = await Promise.all(
    used.map(i => Promise.all([loadDDS(t.layers[i].texture), t.layers[i].bump ? loadDDS(t.layers[i].bump) : null]))
  );
  const tex = arrayTexture(files.map(f => layerChain(f[0], [128, 128, 128, 0])));
  const bumpLayers = files.map(f => layerChain(f[1], [128, 128, 255, 255]));
  const soilSlot = forestSlot(profile, map?.file, used.map(i => t.layers[i]));
  const bump = arrayTexture(bumpLayers);
  const soil = { forestSlot: { value: 0 }, soilColor: { value: null }, soilSurface: { value: null } };
  const updateForest = soilSlot >= 0 && endorFloor(map, t.layers[used[soilSlot]], soilSlot, soil, render, signal);
  const C = t.clouds || {},
    cloudAt = new THREE.Vector3(0, 0, C.tile > 0 ? C.tile : 500);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: terrainFragment(false, render?.surveyExposure),
    uniforms: {
      map: { value: tex },
      bump: { value: bump },
      ...soil,
      fullTerrain: {value:0}, terrainContactMask: {value:0}, landStyle:lighting.landStyle, forestWeather:lighting.forestWeather, canopyMap:{value:null}, reliefPatch:{value:new THREE.Vector4()},
      texU: { value: texU },
      texV: { value: texV },
      matDiffuse: { value: matDiffuse },
      matSpecular: { value: matSpecular },
      clouds: { value: loadTexture(C.texture || '') },
      cloudAt: { value: cloudAt },
      fog: { value: fogTexture(t) },
      side: { value: (n - 1) * CELL },
      detail: { value: 0 },
      textureCubic: lighting.textureCubic,
      materialResponse: lighting.materialResponse,
      groundWet: { value: 0 },
      waterLine: { value: t.water?.mode ? t.water.level : -1e20 },
      terrainLayers: {
        get value() {
          return strength(battlePrefs(gfx).terrainLayers);
        }
      },
      glowAt: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      glowTint: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      occAt: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
      sunDir: lighting.sunDir,
      sunColor: lighting.sunColor,
      fillDir: lighting.fillDir,
      fillColor: lighting.fillColor,
      fillDir2: lighting.fillDir2,
      fillColor2: lighting.fillColor2,
      ambient: lighting.ambient,
      fogTint: lighting.fogTint,
      fogRange: lighting.fogRange,
      shadowMap: lighting.shadowMap,
      shadowMatrix: lighting.shadowMatrix,
      fieldLook: lighting.fieldLook,
      fieldAtmosphere: lighting.fieldAtmosphere,
      landGround: lighting.landGround, receiverMap:lighting.receiverMap,
      landProbeOn:lighting.landProbeOn, orbitPos:lighting.orbitPos, orbitNeg:lighting.orbitNeg, wideShadow:lighting.wideShadow,
      hullShadowMatrix: lighting.hullShadowMatrix,
      hullShadowParams: lighting.hullShadowParams,
      hullShadowMap: lighting.hullShadowMap,
      shadowOn: lighting.shadowOn,
      shadowTexel: lighting.shadowTexel
    }
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  if (!render?.isMirror) enableTerrainCulling(mesh,t,triAt);
  lighting.cloudMap.value = mat.uniforms.clouds.value;
  lighting.cloudAt.value.copy(cloudAt);
  const drift = C.drift || [0, 0, 0];
  mesh.userData.tick = dt => {
    if (updateForest) updateForest(gfx.endorForestFloor === true && !gfx.endorLandscape);
    cloudAt.x += drift[0] * dt;
    cloudAt.y += drift[1] * dt;
    lighting.cloudAt.value.copy(cloudAt);
  };
  const palette=[];
  mesh.userData.soil=soilColor(t,used,files,palette);
  mesh.userData.makeSoilGrid=()=>soilGrid(t,palette,mesh.userData.soil,CELL);
  mesh.userData.lowland=lowland(t);
  mesh.userData.stockDaylight=profile==='stock';
  t.paint = { slot, triAt, geo };
  // Universal's reviewed landscape is chosen before a mod's own terrain effect can take the ground over.
  const endorRecipe = profile==='stock' && map?.file?.toUpperCase()==='_MP_LAND_ENDOR.TED' && !!signal,
    stockRecipe = !endorRecipe && signal && profile==='stock' ? selectStockLandscape(profile,edition(),map?.sourcePath) : null,
    plain = !endorRecipe && !stockRecipe;
  // A mod's own TerrainRenderBump draws the ground where Universal would draw its plain one: a mod's rebuilt copy of
  // the original effect, and every map Universal reviewed itself, keep Universal's ground.
  const effect = plain ? await modTerrainEffect('Terrain/TerrainRenderBump.fx') : null,
    effects = effect ? await modEffects() : null,
    effectGroundGroup = effect ? effectGround(t, effects, effect, await effects.loadGameEffect('Terrain/TerrainFogOfWar.fx', gfx.shader | 0), used) : null;
  // (the apron round the map is Universal's, drawn with Universal's own ground program either way)
  if (effectGroundGroup) {
    effectGroundGroup.add(buildApron(t, slot, mat));
    mesh.visible = false;
    mesh.userData.effectGround = effectGroundGroup;
  } else mesh.add(buildApron(t, slot, mat));
  t.paint.repave = effectGroundGroup ? effectGroundGroup.userData.repave : null;
  if (endorRecipe) mesh.userData.landscape=endorLandscape(mesh,t,used,map,render,signal);
  else if (stockRecipe) {
    t.paint.trackConstruction=true;
    mesh.userData.landscape=reviewedLandscape(mesh,t,used,map,render,signal,stockRecipe,palette,()=>terrainFragment(true));
  }
  return mesh;
}

export function paveTerrain(t, cells, layer) {
  const P = t.paint;
  if (!P || !P.slot.has(layer)) return;
  const n = t.size, width = t.width ?? n, height = t.height ?? n,
    lay = P.geo.getAttribute('layers'),
    quads = new Set();
  for (const i of cells) {
    if (!P.slot.has(t.layerIndex[i])) continue;
    t.layerIndex[i] = layer;
    // Draw-only receipt for the cells the engine actually paved, not a proximity guess.
    if (P.trackConstruction) (P.construction ||= new Uint8Array(t.layerIndex.length))[i]=layer+1;
    const x = i % n,
      y = (i / n) | 0;
    for (let dy = -1; dy <= 0; dy++)
      for (let dx = -1; dx <= 0; dx++)
        if (x + dx >= 0 && y + dy >= 0 && x + dx < width - 1 && y + dy < height - 1) quads.add((y + dy) * (width - 1) + x + dx);
  }
  for (const q of quads) {
    const x = q % (width - 1),
      y = (q / (width - 1)) | 0,
      a = y * n + x,
      L = quadLayers(t, P.slot, [a, a + 1, a + n, a + n + 1]);
    for (let k = 0; k < 2; k++) {
      const v0 = P.triAt[q * 2 + k];
      if (v0 >= 0) for (let j = 0; j < 3; j++) lay.setXYZW(v0 + j, L[0], L[1], L[2], L[3]);
    }
  }
  if(quads.size)P.paintRevision=(P.paintRevision||0)+1;
  P.soilGrid?.pave(cells);
  lay.needsUpdate = true;
  if (P.repave) P.repave();
}

const WATER_VERT = `
  attribute float depth;
  uniform mat4 mirror;
  varying vec3 vWorld; varying vec4 vMirror; varying float vDepth;
  void main() { vWorld = position; vDepth = depth; vMirror = mirror * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const HAZE = `
  uniform vec4 fieldLook;
  uniform float fieldAtmosphere;
  ${airShader(false)}
  uniform vec3 fogTint; uniform vec2 fogRange;
  float haze(vec3 at) { return (1.0-airDepth(at))*(fogRange.y > 0.0 ? clamp((fogRange.y - distance(cameraPosition, at)) / max(1.0, fogRange.y - fogRange.x), 0.0, 1.0) : 1.0); }`;
const SHORE = `
  uniform vec2 shore;
  float shoreAlpha(float depth) { return clamp(shore.y + (1.0 - shore.y) * clamp(depth * shore.x, 0.0, 1.0), 0.0, 1.0); }`;
const SLIDE = slideShader(false);

const OPTICS=`uniform vec4 receiverMode,waterBase,forestWeather,landGround; uniform float landProbeOn; uniform mat3 orbitPos; uniform vec3 sunColor,sunDir; ${waterShader(false)} ${dayWater(false)}`;
const WATER_UNDER = `
  ${OPTICS}
  uniform vec3 under;
  varying float vDepth; varying vec3 vWorld;
  ${SHORE} ${HAZE}
  void main() { float a=shoreAlpha(vDepth)*haze(vWorld);vec3 bed=under;
    if(receiverMode.w>0.){bed=mix(under,bedLight(viewWater(vWorld,vDepth)),receiverMode.w);
      if(landProbeOn>0.)bed=mix(under,pow(lakeT(vWorld,vDepth)*(1.-lakeF(vWorld)),vec3(1./2.2)),smoothstep(0.,.32,receiverMode.w));}
    gl_FragColor=vec4(vec3(1.-a)+a*bed,1.); }`;
const WATER_OVER = `
  ${OPTICS}
  ${ringShader(false)}
  uniform sampler2D bump, reflection, fog; uniform vec3 over; uniform vec4 ripple; uniform float bend, side;
  varying vec3 vWorld; varying vec4 vMirror; varying float vDepth;
  ${SHORE} ${SLIDE} ${HAZE}
  void main() {
    vec2 d = (texture2D(bump, slide(ripple, -0.7853982)).xy - 0.5) * 2.0 + (texture2D(bump, slide(ripple, 0.7853982)).xy - 0.5) * 2.0;
    vec2 ring=vec2(0.);if(forestWeather.y>0.){ring=forestWeather.y*showerRing(vWorld.xy,time);d+=.6*ring;}
    vec3 r = texture2D(reflection, clamp((vMirror.xy + d * bend * 200.0) / vMirror.w, 0.002, 0.998)).rgb;
    float seen = mix(0.3, 1.0, texture2D(fog, vWorld.xy / side).r);
    vec3 surface=r*over;
    if(receiverMode.w>0.0){vec2 opt=viewWater(vWorld,vDepth);surface=mix(surface,r*opt.x+waterBase.rgb*(1.0-exp(-opt.y))*0.10*(1.0-opt.x),receiverMode.w);}
    if(landProbeOn>0. && receiverMode.w>0.)surface=mix(r*over,lakeLd(vWorld,vDepth,r),smoothstep(0.,.32,receiverMode.w));
    surface+=vec3(.10,.13,.14)*max(0.,dot(ring,vec2(.62,.79)));
    gl_FragColor = vec4(surface * shoreAlpha(vDepth) * seen * haze(vWorld), 1.0);
  }`;
const LAVA_FRAG = `
  uniform sampler2D base, crust, bump, fog; uniform vec4 flow, lie; uniform vec3 sunDir, sunColor, ambient, glint; uniform float side;
  varying vec3 vWorld;
  ${SLIDE} ${HAZE}
  void main() {
    vec2 at = slide(lie, 0.0);
    vec4 c = texture2D(crust, at); vec3 n = texture2D(bump, at).xyz * 2.0 - 1.0;
    vec3 h = normalize(normalize(cameraPosition - vWorld) + sunDir);
    float s = clamp(dot(n, h), 0.0, 1.0);
    vec3 lit = c.rgb * (sunColor * clamp(dot(n, sunDir), 0.0, 1.0) + ambient) + glint * sunColor * 0.5 * s * s * s * s * s;
    float seen = mix(0.3, 1.0, texture2D(fog, vWorld.xy / side).r);
    gl_FragColor = vec4(mix(fogTint, mix(texture2D(base, slide(flow, 0.0)).rgb, lit, c.a) * seen, haze(vWorld)), 1.0);
  }`;
const ICE_FRAG = `
  uniform sampler2D base, bump, reflection, fog; uniform vec4 flow, lie; uniform vec3 sunDir, sunColor, ambient, tint; uniform float bend, side;
  varying vec3 vWorld; varying vec4 vMirror;
  ${SLIDE} ${HAZE}
  void main() {
    vec3 n = texture2D(bump, slide(lie, 0.0)).xyz * 2.0 - 1.0;
    vec4 c = texture2D(base, slide(flow, 0.0));
    vec3 lit = c.rgb * (sunColor * tint * clamp(dot(n, sunDir), 0.0, 1.0) + ambient);
    vec3 r = texture2D(reflection, clamp(vMirror.xy / vMirror.w + n.xy * bend, 0.002, 0.998)).rgb;
    float seen = mix(0.3, 1.0, texture2D(fog, vWorld.xy / side).r);
    gl_FragColor = vec4(mix(fogTint, mix(lit, r, c.a) * seen, haze(vWorld)), 1.0);
  }`;

const keptProjection = new THREE.Matrix4(),
  keptInverse = new THREE.Matrix4();
export function drawSky(renderer, sky, eye) {
  const P = eye.userData.plain;
  if (!P) return renderer.render(sky, eye);
  keptProjection.copy(eye.projectionMatrix);
  keptInverse.copy(eye.projectionMatrixInverse);
  eye.projectionMatrix.copy(P);
  eye.projectionMatrixInverse.copy(P).invert();
  try {
    renderer.render(sky, eye);
  } finally {
    eye.projectionMatrix.copy(keptProjection);
    eye.projectionMatrixInverse.copy(keptInverse);
  }
}

function mirrorOf(level) {
  const target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
  target.texture.colorSpace = THREE.NoColorSpace;
  const eye = new THREE.PerspectiveCamera(),
    matrix = new THREE.Matrix4();
  const at = new THREE.Vector3(0, 0, level),
    up = new THREE.Vector3(0, 0, 1),
    camAt = new THREE.Vector3(),
    view = new THREE.Vector3(),
    look = new THREE.Vector3(),
    aim = new THREE.Vector3();
  const turn = new THREE.Matrix4(),
    plane = new THREE.Plane(),
    clip = new THREE.Vector4(),
    q = new THREE.Vector4(),
    size = new THREE.Vector2();
  // Half of the drawing buffer, so a resize is known before the cadence decides.
  const halfSize = renderer => {
    renderer.getDrawingBufferSize(size);
    return { w: Math.max(4, size.x >> 1), h: Math.max(4, size.y >> 1) };
  };
  return {
    target,
    matrix,
    sized: renderer => {
      const { w, h } = halfSize(renderer);
      return target.width === w && target.height === h;
    },
    render(renderer, camera, draw) {
      camAt.setFromMatrixPosition(camera.matrixWorld);
      const { w, h } = halfSize(renderer);
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      view.subVectors(at, camAt).reflect(up).negate().add(at);
      turn.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(turn).add(camAt);
      aim.subVectors(at, look).reflect(up).negate().add(at);
      eye.position.copy(view);
      eye.up.set(0, 1, 0).applyMatrix4(turn).reflect(up);
      eye.lookAt(aim);
      eye.far = camera.far;
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      eye.userData.plain = camera.projectionMatrix;
      matrix
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(eye.projectionMatrix)
        .multiply(eye.matrixWorldInverse);
      plane.setFromNormalAndCoplanarPoint(up, at).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x;
      p[6] = clip.y;
      p[10] = clip.z + 1 - 0.003;
      p[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const was = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.state.buffers.depth.setMask(true);
        renderer.clear();
        draw(eye);
      } finally {
        renderer.setRenderTarget(was);
      }
    }
  };
}

// The scene under the water as the camera sees it (what a mod water effect bends by its refraction).
function underOf() {
  const target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
  target.texture.colorSpace = THREE.NoColorSpace;
  const size = new THREE.Vector2();
  return {
    target,
    render(renderer, camera, draw) {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(4, size.x >> 1),
        h = Math.max(4, size.y >> 1);
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      const was = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.state.buffers.depth.setMask(true);
        renderer.clear();
        draw(camera);
      } finally {
        renderer.setRenderTarget(was);
      }
    }
  };
}

// A texture's axes sliding as the game slides them: turned by the ripple's turn, `tile` across, moving at its speed
// toward its heading (plus `aside`). U and V are the two rows the effects take, filled in place.
function slideAxes(ripple, aside, time, U, V) {
  const across = 1 / ripple.tile,
    heading = ripple.heading + aside;
  U[0] = Math.cos(ripple.turn) * across;
  U[1] = Math.sin(ripple.turn) * across;
  U[2] = 0;
  U[3] = ripple.speed * Math.cos(heading) * time;
  V[0] = 0;
  V[1] = Math.cos(ripple.turn) * across;
  V[2] = 0;
  V[3] = ripple.speed * Math.sin(heading) * time;
}

// Water, lava or ice drawn with a mod's own effect, fed as the original game feeds it: the map's textures, colours,
// bends and ripples (the first ripple slides the base texture, the second the crust or bump), the reflection and
// the scene under the water, and a vertex colour whose alpha fades the water toward the shore.
// Exported for the terrain tests and the installed-map evidence pass, like terrainGeometry.
export function effectWater(w, effects, geo, effect, ripple, time, images) {
  const count = geo.attributes.position.count,
    depth = geo.attributes.depth.array;
  const fade = w.fade > 0 ? 1 / w.fade : 0.1,
    least = w.least || 0,
    clamp = x => Math.min(1, Math.max(0, x));
  const color = new Float32Array(count * 4),
    normal = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    color.set([1, 1, 1, clamp(least + (1 - least) * clamp(depth[i] * fade))], i * 4);
    normal[i * 3 + 2] = 1;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 4));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  geo.setAttribute('tangent', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('binormal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const file = name => (name ? (/\.\w+$/.test(name) ? name : name + '.tga') : '');
  const [first, second, third] = w.textures.map(file);
  const tint = w.tint,
    reflect = w.reflect;
  const params = { [effects.changingValues]: true };
  const slides = [];
  const slide = (name, which, aside = 0) => {
    const U = (params[name + 'TexU'] = [0, 0, 0, 0]),
      V = (params[name + 'TexV'] = [0, 0, 0, 0]);
    slides.push(() => slideAxes(ripple(which), aside, time.value, U, V));
  };
  if (w.mode === 1) {
    Object.assign(params, {
      Bump0Texture: first,
      Bump1Texture: first,
      BaseTexture: second,
      ReflectionDistortionScale: [w.bend * 0.02, w.bend * 0.02],
      RefractionDistortionScale: [w.bendUnder * 0.02, w.bendUnder * 0.02],
      WaterColor: [...tint, w.tintAlpha],
      WaterReflectC: [...tint.map(c => c * reflect), 1],
      WaterRefractC: [...tint.map(c => c * (1 - reflect)), 1],
      reflection: images.reflection,
      refraction: images.refraction
    });
    slide('Base', 0);
    slide('Bump0', 0, Math.PI / 4);
    slide('Bump1', 0, -Math.PI / 4);
  } else if (w.mode === 2) {
    Object.assign(params, { BaseTexture: first, CrustTexture: second, CrustBumpTexture: third, CrustSpecular: [...tint, 1] });
    slide('Base', 0);
    slide('Crust', 1);
  } else {
    Object.assign(params, {
      IceTexture: first,
      BumpTexture: second,
      IceDiffuse: [...tint, 1],
      IceReflectionDistortion: w.bend,
      reflection: images.reflection
    });
    slide('Base', 0);
    slide('Bump', 1);
  }
  const slideAll = () => {
    for (const update of slides) update();
  };
  slideAll();
  const mesh = new THREE.Mesh(geo, effects.gameEffectMaterial(effect, params, 'NU2C'));
  mesh.renderOrder = 1;
  mesh.userData.slide = slideAll;
  mesh.userData.values = params;
  return mesh;
}

const WATER_EFFECTS = { 1: 'Terrain/TerrainWater.fx', 2: 'Terrain/TerrainLava.fx', 3: 'Terrain/TerrainIce.fx' };

export async function buildWater(t) {
  const w = t.water;
  if (!w || !w.mode) return null;
  const level = w.level, side = (t.size - 1) * CELL;
  const regions = w.mode === 2 ? null : [], geo = liquidGeometry(t, CELL, regions);
  if (!geo) return null;
  const file = name => (name ? (/\.\w+$/.test(name) ? name : name + '.tga') : '');
  const layer = i => {
    const r = w.ripples[i] || { tile: 150, turn: 0, speed: 0.05, heading: 0 };
    return new THREE.Vector4(r.tile > 0 ? r.tile : 150, r.turn, r.speed, r.heading);
  };
  const time = { value: 0 },
    fog = { value: fogTexture(t) },
    sideU = { value: side },
    fogTint = lighting.fogTint,
    fogRange = lighting.fogRange;
  const shore = { value: new THREE.Vector2(w.fade > 0 ? 1 / w.fade : 0.1, w.least) };
  const light = { sunDir: lighting.sunDir, sunColor: lighting.sunColor, ambient: lighting.ambient };
  const group = new THREE.Group();
  // A mod's own TerrainWater, TerrainLava or TerrainIce draws the sheet as the original game feeds it: the map's
  // ripples, bends, colours and textures. Every other map keeps Universal's own water below.
  let glass = null,
    under = null,
    sliding = null;
  const effect = await modTerrainEffect(WATER_EFFECTS[w.mode] || WATER_EFFECTS[3]);
  if (effect) {
    const effects = await modEffects(),
      reads = semantic => [effect, ...(effect.extraPasses || [])].some(pass => [...pass.pixel.samplers.values()].some(s => s.semantic === semantic));
    if (reads('REFLECTION')) glass = mirrorOf(level);
    if (reads('REFRACTION')) under = underOf();
    const ripple = i => {
      const r = w.ripples[i] || { tile: 150, turn: 0, speed: 0.05, heading: 0 };
      return { tile: r.tile > 0 ? r.tile : 150, turn: r.turn, speed: r.speed, heading: r.heading };
    };
    const mesh = effectWater(w, effects, geo, effect, ripple, time, {
      reflection: glass?.target.texture,
      refraction: under?.target.texture
    });
    sliding = mesh.userData.slide;
    group.add(mesh);
  }
  const add = (fragmentShader, uniforms, more = {}) => {
    const m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: WATER_VERT,
        fragmentShader,
        uniforms: { time, fog, side: sideU, shore, fogTint, fogRange, fieldLook:lighting.fieldLook, fieldAtmosphere:lighting.fieldAtmosphere, ...uniforms },
        ...more
      })
    );
    m.renderOrder = 1 + group.children.length * 0.1;
    group.add(m);
    return m;
  };
  if (effect) {
    // (drawn by the mod's effect above)
  } else if (w.mode === 1) {
    const k = Math.min(1, Math.max(0, w.reflect));
    glass = mirrorOf(level);
    const optical={...light,landProbeOn:lighting.landProbeOn,orbitPos:lighting.orbitPos,forestWeather:lighting.forestWeather,landGround:lighting.landGround,waterBase:{value:new THREE.Vector4(...w.tint,k)},receiverMode:lighting.receiverMode};
    add(
      WATER_UNDER,
      { ...optical, under: { value: new THREE.Vector3(...w.tint).multiplyScalar(1 - k) } },
      { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }
    );
    add(
      WATER_OVER,
      {
        ...optical, forestWeather:lighting.forestWeather, over: { value: new THREE.Vector3(...w.tint).multiplyScalar(k) },
        bump: { value: loadTexture(file(w.textures[0])) },
        ripple: { value: layer(0) },
        bend: { value: w.bend * 0.02 },
        reflection: { value: glass.target.texture },
        mirror: { value: glass.matrix }
      },
      { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }
    );
  } else if (w.mode === 2) {
    add(LAVA_FRAG, {
      ...light,
      base: { value: loadTexture(file(w.textures[0])) },
      crust: { value: loadTexture(file(w.textures[1])) },
      bump: { value: loadTexture(file(w.textures[2])) },
      flow: { value: layer(0) },
      lie: { value: layer(1) },
      glint: { value: new THREE.Vector3(...w.glint) },
      mirror: { value: new THREE.Matrix4() }
    });
  } else {
    glass = mirrorOf(level);
    add(ICE_FRAG, {
      ...light,
      base: { value: loadTexture(file(w.textures[0])) },
      bump: { value: loadTexture(file(w.textures[1])) },
      flow: { value: layer(0) },
      lie: { value: layer(1) },
      tint: { value: new THREE.Vector3(...w.tint) },
      bend: { value: w.bend * 0.02 },
      reflection: { value: glass.target.texture },
      mirror: { value: glass.matrix }
    });
  }
  const frustum = new THREE.Frustum(),
    pv = new THREE.Matrix4();
  // Reviewed shore continuations share the existing optical passes and mirror.
  // Parenting under the sheet also hides them during reflections and water-off.
  // (a mod's own effect draws the sheet alone: its vertex colours and axes belong to this map's sheet)
  let exterior = null;
  if (w.mode === 1 && !effect) group.userData.attachExterior = geometry => {
    if (exterior) throw Error('Water already has a scenic continuation');
    const extension = new THREE.Group();
    extension.name = 'Exterior shallows';
    extension.visible = false;
    for (const original of group.children) {
      const mesh = new THREE.Mesh(geometry, original.material);
      mesh.renderOrder = original.renderOrder;
      mesh.raycast = () => {};
      extension.add(mesh);
    }
    group.add(extension);
    exterior = { group: extension, bounds: geometry.boundingBox };
    return { group: extension, detach: () => { extension.removeFromParent(); exterior = null; } };
  };
  // Usually the last visible region is still on screen.
  let lastRegion = 0;
  function inView() {
    if (exterior?.group.visible && frustum.intersectsBox(exterior.bounds)) return true;
    if (!frustum.intersectsBox(geo.boundingBox)) return false;
    if (regions.length === 1 || frustum.intersectsBox(regions[lastRegion])) return true;
    for (let i = 0; i < regions.length; i++) {
      if (i !== lastRegion && frustum.intersectsBox(regions[i])) { lastRegion = i; return true; }
    }
    return false;
  }
  let reusableBy = null;
  group.userData.tick = dt => {
    time.value += dt;
    if (sliding) sliding();
  };
  group.userData.mirror = (renderer, camera, draw) => {
    if (!glass && !under) return;
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!group.visible || camera.matrixWorld.elements[14] <= level || !inView()) {
      reusableBy = null;
      return;
    }
    // Half rate may only skip while the target still matches this device's frame;
    // a stale, narrower reflection would clamp the newly exposed shoreline.
    if (reusableBy === renderer && (!glass || glass.sized(renderer))) { reusableBy = null; return; }
    reusableBy = null;
    group.visible = false;
    try {
      if (glass) glass.render(renderer, camera, draw);
      if (under) under.render(renderer, camera, draw);
      reusableBy = renderer; // The target's pixels are local to the device that drew them.
    } finally {
      group.visible = true;
    }
  };
  return group;
}

const SKY_VERT = `
  varying vec2 vUv; varying vec3 vDir;
  void main() { vUv = uv; vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// With the map's fog on, the sky goes to the fog's colour toward the horizon (below SKY_HAZE of up, all of it at
// the horizon): the ground far off is all fog, and met the sky in a hard line (ours).
const SKY_HAZE = 0.2;
const SKY_FRAG = `
  uniform sampler2D map, clouds; uniform float cloudScale, cloudRate, time; uniform vec4 forestWeather;
  uniform vec3 fogTint; uniform vec2 fogRange;
  varying vec2 vUv; varying vec3 vDir;
  void main() {
    vec3 base = texture2D(map, vUv).rgb;
    vec4 c = texture2D(clouds, vUv * cloudScale + vec2(time * cloudRate, 0.0));
    vec3 sky=base+c.rgb*c.a*.35;
    // Authored sky, then the dome's shower response, then the fog thickness the
    // drawn apron meets the sky with: far ground is all fog, not a hard horizon line.
    sky=${showerSky(false)};
    if (fogRange.y > 0.0) sky = mix(sky, fogTint, 1.0 - smoothstep(-0.02, ${SKY_HAZE}, normalize(vDir).z));
    gl_FragColor = vec4(sky, 1.0);
  }`;

export function skyMaterial(params) {
  const time = { value: 0 };
  const m = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      forestWeather:lighting.forestWeather,
      map: { value: loadTexture(params.BaseTexture || '') },
      clouds: { value: loadTexture(params.CloudTexture || params.BaseTexture || '') },
      cloudScale: { value: params.CloudScale ?? 1 },
      cloudRate: { value: params.CloudScrollRate ?? 0 },
      fogTint: lighting.fogTint,
      fogRange: lighting.fogRange,
      time
    }
  });
  m.userData.tick = dt => {
    time.value += dt;
  };
  return m;
}
