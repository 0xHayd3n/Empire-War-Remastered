import * as T from '../../vendor/three/build/three.module.js';
import { naturalDisk } from './spiral-registration.js';
import { cloudCoefficients, stellarPopulation } from './spiral-field.js';
import { mediumVertex, mediumFragment, starsVertex, starsFragment } from './spiral-shaders.js';

// Two draws: integrate light through a bounded volume, then resolve individual
// stellar sources. This works in a worker too; no DOM, downloads or frame clock.
export class SpiralScene {
  constructor(frame) {
    this.root = new T.Group();
    this.root.name = 'Universal spiral';
    this.root.position.set(frame.x, frame.y, frame.z);
    this.root.scale.setScalar(frame.radius);
    const { size, table } = cloudCoefficients();
    const grain = (this.grain = new T.DataTexture(table, size, size));
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.minFilter = grain.magFilter = T.LinearFilter;
    grain.needsUpdate = true;
    const fit = { ...naturalDisk, ...frame };
    const gas = new T.ShaderMaterial({
      vertexShader: mediumVertex,
      fragmentShader: mediumFragment(false),
      uniforms: {
        grain: { value: grain },
        diskLight: { value: 1 },
        form: { value: new T.Vector4(fit.arms, fit.pitch, fit.phase, fit.bar) },
        axis: { value: new T.Vector4(Math.cos(fit.yaw), Math.sin(fit.yaw), fit.aspect, 0) },
        armTint: { value: new T.Color(...fit.arm) },
        coreTint: { value: new T.Color(...fit.core) }
      },
      side: T.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false
    });
    const medium = new T.Mesh(new T.BoxGeometry(2.32, 2.32, 0.24), gas);
    medium.name = 'Emitting disk and dust';
    medium.renderOrder = -1000;
    const { sources, light, count } = stellarPopulation(fit);
    const geo = new T.InstancedBufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('source', new T.InstancedBufferAttribute(sources, 4));
    geo.setAttribute('radiance', new T.InstancedBufferAttribute(light, 3));
    // Positions and luminosities never animate. Keep the ~1 MiB catalogue resident
    // on WebGPU as on WebGL; only the two exposure uniforms change on approach.
    geo.userData.staticInstanceAttributes = true;
    geo.instanceCount = count;
    const stars = new T.Mesh(
      geo,
      new T.ShaderMaterial({
        vertexShader: starsVertex,
        fragmentShader: starsFragment,
        uniforms: { pixels: { value: 1 }, stellarLight: { value: new T.Vector2(1, 1) } },
        depthWrite: false,
        depthTest: false,
        transparent: true,
        blending: T.AdditiveBlending,
        toneMapped: false
      })
    );
    stars.name = 'Resolved stars';
    stars.frustumCulled = false;
    stars.renderOrder = -999;
    const viewport = new T.Vector2();
    stars.onBeforeRender = renderer => {
      stars.material.uniforms.pixels.value = renderer.getDrawingBufferSize(viewport).y;
    };
    this.medium = medium;
    this.stars = stars;
    this.root.add(medium, stars);
  }
  setLight(disk, distant) {
    this.medium.visible = disk > 0;
    this.medium.material.uniforms.diskLight.value = disk;
    this.stars.material.uniforms.stellarLight.value.set(disk, distant);
  }
  dispose() {
    this.root.removeFromParent();
    for (const m of this.root.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.grain.dispose();
  }
}
