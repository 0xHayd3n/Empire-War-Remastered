import { Group } from '../../vendor/three/build/three.module.js';
import { SpiralScene } from './spiral-scene.js';

export class GalaxyExposure {
  constructor(scene, frame) {
    this.scene = scene;
    this.frame = frame;
    this.nativeLayers = [];
    this.glows = new Set();
    this.cinematic = false;
    this.chartLight = { value: 1 }; // shared only by native galaxy backdrops
    this.planet = { value: 0 }; // campaign-local planet material exposure
  }
  trackGlows(inst) {
    // A verified additive glow card, not any mesh with 'ring' in its name.
    // GalacticModelFade already cloned these materials for this instance. Its
    // orbital clone shares them, so both views follow a live appearance switch.
    for (const group of inst.meshByName.values()) {
      if (!/^glow(?:_alt\d+)?$/i.test(group.name)) continue;
      for (const {material} of group.children) if (material?.userData.planetGlowSprite) {
        this.glows.add(material);
        material.visible = !this.cinematic;
      }
    }
  }
  registerBackdrop(root) {
    // Don't overwrite the visibility that a story or animation sets on its ALO.
    const layer = new Group();
    this.scene.add(layer);
    layer.add(root);
    this.nativeLayers.push(layer);
    layer.visible = !this.cinematic && this.chartLight.value > 0;
  }
  use(on, approach = 0) {
    // Driven by camera progress (also when paused or reversing), not elapsed time.
    // Reach black before either the fleet organizer or the orbit renderer takes over.
    const t = Math.min(1, Math.max(0, approach / 0.8));
    const chart = 1 - t * t * (3 - 2 * t);
    if (this.cinematic === on && this.chartLight.value === chart) return;
    if ((on || chart < 1) && !this.spiral) {
      this.spiral = new SpiralScene(this.frame);
      this.scene.add(this.spiral.root);
    }
    if (this.cinematic !== on) for (const material of this.glows) material.visible = !on;
    this.cinematic = on;
    this.planet.value = +on;
    this.chartLight.value = chart;
    if (this.spiral) {
      this.spiral.root.visible = on || chart < 1;
      // Original fades the mod's *whole* plate into deep stars. This works even
      // when the mod paints stars, spiral arms and sector lines on the same mesh.
      this.spiral.setLight(on ? chart : 0, on ? 1 : 1 - chart);
    }
    for (const layer of this.nativeLayers) layer.visible = !on && chart > 0;
  }
  dispose() {
    this.use(false);
    this.spiral?.dispose();
    this.nativeLayers.length = 0;
    this.glows.clear();
  }
}
