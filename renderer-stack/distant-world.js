import * as T from 'three';
import { createPlanetAnchor } from './orbit-anchor.js';

const hash = text => {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
};
const palette = [
  [0x4c8193, 0x7d9d6c], [0x546b8e, 0xa38b7f], [0x385d7b, 0xc2b4a0],
  [0x55696d, 0xa68c5e], [0x534f71, 0x957482], [0x58758b, 0xafbec1]
];

// Build a fixed direction from the authored tactical camera specification, not
// the live camera or player spawn. Panning, switching sides and reopening a
// checkpoint must not move the world. Galactic offset decides which edge.
export function distantPlacement(rig, neighborhood) {
  const spec = rig.spec || {};
  const yaw = -Math.PI / 2 - T.MathUtils.degToRad(spec.yawDefault || 0);
  const pitch = T.MathUtils.degToRad(spec.pitchDefault ?? 52);
  const fov = T.MathUtils.degToRad(spec.fovDefault || 55);
  const seed = hash(neighborhood.worldId || neighborhood.siteId || neighborhood.site || neighborhood.map || 'uncharted');
  const forward = new T.Vector3(-Math.cos(yaw)*Math.cos(pitch), -Math.sin(yaw)*Math.cos(pitch), -Math.sin(pitch));
  const right = new T.Vector3(-Math.sin(yaw), Math.cos(yaw), 0);
  const up = new T.Vector3().crossVectors(right, forward);
  const [dx, dy] = neighborhood.offset || [0, 0];
  const bearing = dx * right.x + dy * right.y;
  const side = Math.abs(bearing) > 0.001 ? Math.sign(bearing) : (seed & 1 ? 1 : -1);
  const halfH = Math.tan(fov / 2), halfV = halfH * 0.75;
  forward.addScaledVector(right, side * halfH * 0.55).addScaledVector(up, halfV * 0.37).normalize();
  const { minX, minY, maxX, maxY } = rig.bounds;
  const depth = Math.max(90000, 9 * Math.hypot(maxX-minX,maxY-minY), 12*(spec.distMax || 0));
  const center = forward.multiplyScalar(depth).add(new T.Vector3((minX+maxX)/2, (minY+maxY)/2, 0));
  const radius = depth * halfV * (0.114 + 0.028 * ((seed >>> 7) % 23) / 22);
  return { seed, center, radius, far: center.length() + Math.hypot(maxX-minX,maxY-minY) + radius*4 };
}

export function createDistantWorld(rig, neighborhood) {
  const { seed, center, radius, far } = distantPlacement(rig, neighborhood);
  const colors = palette[(seed >>> 4) % palette.length];
  const scene = new T.Scene();
  scene.name = 'battlefield-distant-orbit';
  const geometry = new T.SphereGeometry(radius, 64, 36);
  // SphereGeometry's true center/radius are known; preserve that scale under spin.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), radius);
  const material = new T.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      sunDir: { value: new T.Vector3(1, 0, 0) }, atmosphere: { value: new T.Vector4(0.28,0.47,0.72,1) },
      time: { value: 0 }, seed: { value: (seed % 1009) / 123 },
      ocean: { value: new T.Color(colors[0]) }, land: { value: new T.Color(colors[1]) }
    },
    vertexShader: `
      varying vec3 local; varying vec3 n; varying vec3 eye;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.0);
        local=normal; n=mat3(modelMatrix)*normal; eye=cameraPosition-world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir, ocean, land; uniform vec4 atmosphere; uniform float time, seed;
      varying vec3 local; varying vec3 n; varying vec3 eye;
      float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float noise3(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);
      }
      float fb(vec3 p){return noise3(p)*0.56+noise3(p*2.13+2.0)*0.26+noise3(p*4.22+7.0)*0.12+noise3(p*8.4)*0.06;}
      void main() {
        vec3 q=normalize(local), normal=normalize(n);
        float elevation=fb(q*4.4+seed), continents=smoothstep(0.46,0.55,elevation);
        float detail=fb(q*32.0+seed);
        vec3 surface=mix(ocean*mix(0.60,1.28,detail),land*mix(0.62,1.4,detail),continents);
        float clouds=smoothstep(0.57,0.74,fb(q*vec3(8.0,12.0,8.0)+vec3(seed+time*0.08,3.0,12.0)));
        surface=mix(surface,vec3(0.72,0.77,0.83),clouds*0.8);
        float ndl=dot(normal,sunDir);
        float day=smoothstep(-0.07,0.13,ndl);
        vec3 color=surface*(0.10+day*(0.22+0.94*max(ndl,0.0)));
        float rim=pow(1.0-max(dot(normal,normalize(eye)),0.0),4.0);
        color+=atmosphere.rgb*atmosphere.a*rim*mix(0.07,0.62,day);
        gl_FragColor=vec4(color,1.0);
      }
    `
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.copy(center);
  scene.add(mesh);
  const anchor = createPlanetAnchor(mesh);
  // The same linear palette as the surface with a modest white cloud fraction.
  const albedo = material.uniforms.ocean.value.clone().lerp(material.uniforms.land.value, 0.46)
    .lerp(new T.Color().setRGB(0.72, 0.77, 0.83), 0.18).toArray();
  return { scene, anchor, far, neighborhood, albedo, dispose() { geometry.dispose(); material.dispose(); scene.remove(mesh); } };
}
