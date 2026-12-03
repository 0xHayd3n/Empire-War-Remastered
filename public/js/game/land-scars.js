import { TerrainCraters } from './terrain-craters.js';
import { GroundSteps } from './ground-steps.js';
import { FOOTFALL } from './footfall.js';
import { GroundBurns } from './ground-burns.js';
import { groundImpact, walkableCraters, wreckImpact } from './ground-impact.js';
import { heightAt, CELL } from './terrain.js';

// Battlefront multiplayer ships one canonical record per stamped crater. The
// upstream Browser Edition `cr` record is [x, y, radius, depth], rounded to whole
// units, 0.1 radius and 0.01 depth, so every screen can rebuild the same
// deterministic field instead of re-running its own impact rules. Universal
// appends the host field id as a 5th element so a joining client that replays the
// baseline can drop a live record it already has. A record without the id still
// applies; the launch version check already refuses mixed builds, and their
// crater meshes are not interchangeable anyway.
const WIRE = Object.freeze({ xy: 1, radius: 10, depth: 100 });
const wireRound = (v, scale) => Math.round(v * scale) / scale;

export function craterWire(cr) {
  const w = [wireRound(cr.x, WIRE.xy), wireRound(cr.y, WIRE.xy), wireRound(cr.radius, WIRE.radius), wireRound(cr.depth, WIRE.depth)];
  if (Number.isFinite(cr.id) && cr.id > 0) w.push(cr.id);
  return w;
}

export function readCraterWire(w) {
  if (!Array.isArray(w) || w.length < 4) return null;
  const x = +w[0], y = +w[1], radius = +w[2], depth = +w[3];
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || !Number.isFinite(depth)) return null;
  const id = w.length > 4 ? +w[4] : NaN;
  return { x, y, radius, depth, ...(Number.isFinite(id) && id > 0 ? { id } : {}) };
}

// Share the visible surface with wrecks and decals. Installing it as gameplay
// ground is a separate, versioned decision; network peers never take that path.
export class LandScars {
  constructor(world, ground, scene, setup) {
    this.world = world;
    const t = this.terrain = world.terrain, saved = setup.restore?.battle;
    const steps=walkableCraters(setup) && (!setup.restore || saved?.footfallRule===1);
    this.pits = new TerrainCraters(t,ground,{ maxRadius:26, maxDepth:6, maxCraters:512, maxPads:steps ? FOOTFALL.maxPads : 0, fixedGrid:10, scorch:.9 });
    t.craterGeometry = this.pits;
    this.walkable = this.pits.ready && walkableCraters(setup);
    if (walkableCraters(setup) && saved?.craterRule && !this.pits.ready)
      throw Error('This saved land battle requires walkable terrain: '+this.pits.reason);
    if (this.walkable) t.craterSurface = this.pits;
    if (this.walkable && steps) world.groundSteps=this.steps=new GroundSteps(world,this.pits);
    if (saved?.craters && this.pits.restore(saved.craters) === false && this.walkable)
      throw Error('Cannot restore the saved crater surface for this land battle.');
    const published = { offsetAt:(x,y)=>this.pits.drawnOffsetAt(x,y) };
    this.visibleZ = (x,y) => heightAt(t,x,y,true,published);
    this.burns = new GroundBurns(scene,this.visibleZ);
    this.burns.restore(saved?.groundBurns);
    this.nextReveal = 0;
    this.net = null;
  }
  // ShooterNet owns the wire in Battlefront multiplayer. The host stamps from its
  // authoritative simulation and publishes every accepted record; a replica never
  // digs from its own impacts and instead replays them through netApply(). Local,
  // RTS/lockstep and replay battles never attach, so their surface is unchanged.
  attachNet(hooks) {
    const host = !!hooks?.host;
    // A replica owns no stamps of its own: anything dug before the wire opened is
    // local drift, and the host's baseline, not this screen, defines the field.
    if (hooks && !host) for (const cr of [...this.pits.craters]) this.pits.release(cr);
    this.net = hooks ? { host, stamp: host && typeof hooks.stamp === 'function' ? hooks.stamp : null, last: 0 } : null;
    return this;
  }
  // The join baseline: every crater the host owns now, in stamp order.
  netList() {
    return this.net?.host ? this.pits.craters.map(craterWire) : [];
  }
  // A replica applies only the host's canonical records. The host already ran the
  // ground rules (water, rock, paint, pads) before accepting a stamp, so the
  // replica replays the record itself rather than its own local simulation. A
  // record under this screen's fog stays field-only until update() reveals it.
  netApply(w) {
    if (!this.net || this.net.host || !this.pits.ready) return false;
    const rec = readCraterWire(w);
    if (!rec) return false;
    if (rec.id !== undefined) {
      if (!(rec.id > this.net.last)) return false;
      this.net.last = rec.id;
    }
    const concealed = this.world.viewFogged(rec.x, rec.y);
    const made = this.pits.hit(rec.x, rec.y, rec.radius, { depth: rec.depth, concealed });
    if (!made) return false;
    if (!concealed) {
      this.burns.settle(rec.x, rec.y, rec.radius + 2);
      this.decals?.settle(rec.x, rec.y, rec.radius + 2);
    }
    return true;
  }
  crushPrint(crusher,u,concealed){ return this.steps?.crush(crusher,u,concealed); }
  shot(s, concealed) {
    const x = s.ax, y = s.ay;
    return this.apply(x,y,groundImpact(s,heightAt(this.terrain,x,y,true,this.pits)),concealed);
  }
  wreck(u,concealed) {
    if (u.scriptHidden || u.inside) return false;
    return this.apply(u.x,u.y,wreckImpact(u),concealed);
  }
  apply(x,y,impact,concealed) {
    if (!impact || (concealed && !this.walkable) || !Number.isFinite(x+y)) return false;
    if (this.net && !this.net.host) return false; // the host owns every stamp
    let ax = x, ay = y, at = impact;
    if (this.net) {
      // Canonical inputs, applied here and replayed exactly by every replica.
      ax = wireRound(x, WIRE.xy);
      ay = wireRound(y, WIRE.xy);
      const radius = wireRound(impact.radius, WIRE.radius), depth = wireRound(impact.depth, WIRE.depth);
      at = { ...impact, radius, depth: depth > 0 ? depth : 0 };
    }
    const t = this.terrain, cx = Math.floor(ax/CELL), cy = Math.floor(ay/CELL), width = t.width ?? t.size, height = t.height ?? t.size;
    if (cx < 0 || cy < 0 || cx >= width-1 || cy >= height-1 || t.paint.triAt[2*(cy*(width-1)+cx)] < 0 ||
      this.world.wet[Math.round(ay/CELL)*t.size+Math.round(ax/CELL)]) return false;
    // A shooter platform is a separate collision surface above the TED soil.
    const pad = t.padTop;
    if (pad) {
      const i = Math.floor(ax/pad.cell), j = Math.floor(ay/pad.cell);
      if (i<pad.w && j<pad.w && pad.a[j*pad.w+i] >= heightAt(t,ax,ay,true,this.pits)) return false;
    }
    if (at.depth) {
      const made = this.pits.hit(ax,ay,at.radius,{depth:at.depth,concealed});
      if (made) {
        if (!concealed) {
          this.burns.settle(ax,ay,at.radius+2);
          this.decals?.settle(ax,ay,at.radius+2);
        }
        this.net?.stamp?.(craterWire(made));
      }
    } else if (!concealed) this.burns.hit(ax,ay,Math.min(at.radius,4));
    return true;
  }
  update() {
    if (this.world.time >= this.nextReveal) {
      this.nextReveal = this.world.time+.3;
      // Concealed craters change the drawn terrain only once published.
      if (this.pits.reveal((x,y)=>!this.world.viewFogged(x,y), rec=>this.decals?.settle(rec.x,rec.y,rec.radius+2)))
        for (let i=0;i<this.burns.rows.length;i++) this.burns.place(i);
    }
  }
  save() {
    return { ...(this.steps ? {footfallRule:1} : {}), ...(this.walkable ? {craterRule:1} : {}), ...(this.pits.ready ? {craters:this.pits.snapshot()} : {}), groundBurns:this.burns.snapshot() };
  }
  dispose() {
    if (this.terrain.craterSurface===this.pits) delete this.terrain.craterSurface;
    if (this.terrain.craterGeometry===this.pits) delete this.terrain.craterGeometry;
    if(this.steps && this.world.groundSteps===this.steps) delete this.world.groundSteps;
    this.burns.dispose(); this.pits.dispose();
  }
}
