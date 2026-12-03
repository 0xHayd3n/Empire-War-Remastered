// This controller only changes optional visual work. Its state is not saved,
// recorded or consulted by movement, selection, fog or hit testing.
export class BattleRenderBudget {
  constructor() {
    this.reset();
  }
  reset(target = 0) {
    this.target = target;
    this.level = 0;
    this.time = 0;
    this.frames = 0;
    this.fast = 0;
  }
  sample(seconds, target, units) {
    if (![30, 45, 60].includes(target) || units < 40) {
      if (this.target || this.level) this.reset();
      return;
    }
    if (this.target !== target) this.reset(target);
    if (!(seconds > 0 && seconds < 0.25)) return;
    this.time += seconds;
    this.frames++;
    if (this.time < 1.5) return;
    const fps = this.frames / this.time;
    if (fps < target * 0.88) {
      this.level = Math.min(2, this.level + 1);
      this.fast = 0;
    } else if (fps > target * 0.98) {
      if (++this.fast >= 3) {
        this.level = Math.max(0, this.level - 1);
        this.fast = 0;
      }
    } else this.fast = 0;
    this.time = 0;
    this.frames = 0;
  }
  shadowScale() {
    return this.level === 2 ? 0.45 : this.level === 1 ? 0.7 : 1;
  }
}
