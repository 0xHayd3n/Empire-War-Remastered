// Mounted LAND projectile-combat probe (reusable, non-asserting).
//
// One deterministic, close-range ground engagement on whatever stock map the
// mounted Universal window already has loaded. The engagement is arranged with
// test placements only; the shot itself is a real player attack order
// (game.command -> executeLand -> world.attack -> LandWorld.fight/burst/fire),
// advanced by the real LandWorld.update, resolved by the real impact path and
// listened to through the real world.onShot onShot -> audio.playFrom cue.
//
// It reports evidence, not a verdict: projectile definitions in flight, actual
// target damage, fire cue resolution/decoding with nonzero gain, impact calls
// and the visible shot presentation (game.shotLooks batches / live objects).
// The caller decides what counts as a pass, so a lead-owned matrix runner can
// call it on every profile/map without this file claiming exhaustive coverage.
//
// API
//   const { landProbe } = require('./probe-land-weapon-feedback.cjs');
//   await frame.evaluate(landProbe);                 // defaults
//   await frame.evaluate(landProbe, { seed, steps });// overrides
//   node tools/probe-land-weapon-feedback.cjs        // stock mounted Instant Battle land probe
//
// Page state: a mounted Universal land battle that has already started (the
// Instant Battle setup board closed), with the checkout substituted through
// tools/use-checkout-universal.cjs. game.paused may be true. The probe pauses
// the game itself, arranges two existing units, restores wrappers, time, RNG
// and both poses, and never opens play.html itself. It does deal the real
// damage the weapon deals; use a disposable battle context per probe.
//
// Limitations (reported with the result as well):
//   * One shooter/target pair and one weapon per run; this is a sample, not a
//     per-projectile or per-weapon matrix.
//   * Audio decode needs a running AudioContext (a real user gesture earlier in
//     the page) and a successfully fetched sample; those are reported, not faked.
//   * Shot visuals need game.shotLooks (the mounted land game layer); a hidden
//     or model-less projectile can still damage without a visible batch.
//   * LandShotRows batching is only active with >= 8 in-flight shots, so a
//     small pair reports batch=false with the measured peak in flight.
'use strict';

/**
 * In-page probe. Everything it needs lives inside this function body so that
 * page.evaluate / frame.evaluate can serialize it directly.
 *
 * @param {{seed?: number, dt?: number, steps?: number, gap?: number, category?: string}} [options]
 * @returns {Promise<object>} JSON-serializable evidence (see header)
 */
async function landProbe(options = {}) {
  const cfg = { seed: 20261214, dt: 1 / 30, steps: 360, gap: null, category: null, engagement: null };
  if (options && typeof options === 'object')
    for (const key of Object.keys(cfg)) if (options[key] !== undefined) cfg[key] = options[key];
  cfg.steps = Math.max(30, Math.min(3000, Math.round(Number(cfg.steps) || 360)));
  cfg.dt = Math.max(1 / 120, Math.min(1 / 10, Number(cfg.dt) || 1 / 30));

  const result = {
    probe: 'land-weapon-feedback',
    version: 1,
    api: {
      module: "require('./probe-land-weapon-feedback.cjs').landProbe",
      evaluate: 'frame.evaluate(landProbe[, options])',
      note: 'results are evidence only; the caller owns pass/fail and the matrix'
    },
    config: cfg,
    status: 'NOT RUN',
    blocked: null,
    world: null,
    engagement: null,
    order: null,
    projectiles: [],
    shots: null,
    damage: null,
    audio: null,
    impact: null,
    visible: null,
    checks: {},
    notes: [],
    limitations: []
  };

  const g = window.game;
  const w = g && g.world;
  const blocked = (why, extra) => {
    result.status = 'BLOCKED';
    result.blocked = why;
    if (extra) Object.assign(result, extra);
    return result;
  };
  if (!w) return blocked('No window.game.world in this frame; the mounted battle has not started');
  if (g.setup?.mode !== 'land' || !Array.isArray(w.shots) || !Array.isArray(w.units))
    return blocked(`Mounted world is "${g.setup?.mode || 'unknown'}", not a live LandWorld`);

  const [{ db }, { categoryOf, CAT }, { seedSim, simRandomState, setSimRandomState }, { weaponFireSound }, { CELL }] = await Promise.all([
    import('/js/gamedata.js'),
    import('/js/game/projflight.js'),
    import('/js/game/simrandom.js'),
    import('/js/game/weaponswap.js'),
    import('/js/game/terrain.js')
  ]);

  result.world = {
    mode: g.setup.mode,
    type: g.setup.type ?? null,
    map: g.setup.mapFile ?? null,
    mapName: w.map?.name ?? null,
    net: !!g.setup.net,
    replay: !!g.setup.replay,
    instant: !!g.setup.instant,
    humanSide: g.me ?? g.human?.team ?? null,
    time: +Number(w.time || 0).toFixed(3),
    units: w.units.filter(u => !u.dead).length,
    shots: w.shots.length,
    audio: !!g.audio,
    shotLooks: !!g.shotLooks
  };
  result.limitations.push(
    'One real attack order against one existing target on the loaded map; this is not a per-projectile catalogue.',
    'LandShotRows batching requires >= 8 in-flight shots; a small pair reports batch=false with the measured peak.',
    'Real damage is dealt to the chosen target and is not undone; use a disposable battle context.',
    'The camera is placed on the pair while the probe runs so the real spatial audio path can hear the cue, then restored.'
  );

  const finite = n => (Number.isFinite(n) ? +n.toFixed(3) : null);
  const live = u =>
    u && !u.dead && !u.structure && !u.inside && !u.flies && !u.untargetable &&
    (u.health || 0) > 0 && u.x !== undefined && (u.hitRadius || 0) > 0 && u.squad;
  const projOf = u => u.weapon?.proj || null;
  const categoryName = p => {
    if (!p) return null;
    const raw = (p.str?.('Projectile_Category') || '').trim().toUpperCase();
    return raw || 'DEFAULT';
  };
  const wantedCats = cfg.category
    ? [CAT[String(cfg.category).toUpperCase()]].filter(v => v !== undefined)
    : [CAT.DEFAULT, CAT.LASER];
  const straight = u => {
    const p = projOf(u);
    if (!p || !(u.weapon.speed > 0) || !(u.range > 0)) return false;
    if (!wantedCats.includes(categoryOf(p))) return false;
    return (u.minRange || 0) < 150;
  };

  // Deterministic candidate order: the mounted human's own side first, then id.
  // A fixed walk over units and grid points replaces any random pick.
  const humanSide = g.me ?? g.human?.team ?? null;
  const wild = w.wild ?? -1;
  const armed = w.units.filter(u => live(u) && straight(u) && u.side >= 0 && u.side !== wild)
    .sort((a, b) => (a.squad.members.length - b.squad.members.length) || a.id - b.id);
  const pinned = cfg.engagement;
  const matches = (u, pick) => u.side === pick?.side && u.type.name === pick.type &&
    (pick.squadMembers === undefined || u.squad.members.length === pick.squadMembers);
  const shooters = pinned ? armed.filter(u => matches(u, pinned.shooter)) :
    humanSide === null ? armed : armed.filter(u => u.side === humanSide);
  if (!shooters.length && !armed.length)
    return blocked(`No live unit with a straight ${cfg.category || 'DEFAULT/LASER'} primary weapon (minRange < 150) on this map`);
  if (!shooters.length && pinned) return blocked('The pinned shooter is not present in this opening');
  if (!shooters.length) shooters.push(...armed);
  // Dispatch through game.command for the human side; game.execute(side) for a
  // non-human fallback shooter. Both reach the real executeLand order path.
  const commandFor = (side, cmd) =>
    side === humanSide || humanSide === null ? g.command(cmd) : g.execute(side, cmd);
  const teamOf = u => (w.team ? w.team[u.side] : undefined);
  const enemyOf = (a, b) => b && b !== a && b.side >= 0 && b.side !== a.side && b.side !== wild && !w.ally?.(b.side, a.side);
  const targetPool = w.units
    .filter(u => live(u) && u.side >= 0 && u.side !== wild && !u.spot && (u.guns?.length || u.weapon))
    .sort((a, b) => a.id - b.id);
  const targets = pinned ? w.units.filter(u => live(u) && matches(u, pinned.target)).sort((a, b) => a.id - b.id) :
    targetPool.length ? targetPool : w.units.filter(u => live(u) && u.side >= 0 && (u.guns?.length || u.weapon)).sort((a, b) => a.id - b.id);
  if (!targets.length) return blocked('No live armed ground target is available on this map');

  const M = w.map || {};
  const span = (w.terrain?.size || 0) * (CELL || 8) || 3000;
  const playMin = [M.playMin?.[0] ?? w.min?.x ?? -span / 2, M.playMin?.[1] ?? w.min?.y ?? -span / 2];
  const playMax = [M.playMax?.[0] ?? w.max?.x ?? span / 2, M.playMax?.[1] ?? w.max?.y ?? span / 2];
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
  const box = (x, y, pad = 30) =>
    x >= playMin[0] + pad && y >= playMin[1] + pad && x <= playMax[0] - pad && y <= playMax[1] - pad;
  const step = Math.max(20, Math.round(Math.min(playMax[0] - playMin[0], playMax[1] - playMin[1]) / 22));

  const opposing = shooter => {
    const list = targets.filter(t => enemyOf(shooter, t));
    // Prefer a different player team over a neutral/native side on the same map.
    return list.sort((a, b) =>
      (teamOf(a) === teamOf(shooter)) - (teamOf(b) === teamOf(shooter)) || a.id - b.id
    );
  };
  let pair = null;
  let gapUsed = null;
  let gridProbes = 0;
  if (pinned) {
    const shooter = shooters[0], target = targets.find(u => enemyOf(shooter, u));
    const { from, at } = pinned;
    if (!target || ![from?.x, from?.y, at?.x, at?.y].every(Number.isFinite) || !box(from.x, from.y) || !box(at.x, at.y) ||
        !w.isOpen(from.x, from.y) || !w.isOpen(at.x, at.y)) return blocked('The pinned positions or opposing sides no longer match the mounted opening');
    gapUsed = Math.hypot(at.x - from.x, at.y - from.y);
    if (!(gapUsed > 0 && gapUsed < shooter.range)) return blocked('The pinned target is outside the shooter range');
    pair = { shooter, target, from, at, dir: [(at.x - from.x) / gapUsed, (at.y - from.y) / gapUsed] };
  }
  search:
  for (const shooter of pinned ? [] : shooters) {
    const min = Math.max(0, shooter.minRange || 0);
    const range = shooter.range || shooter.weapon.range;
    const foes = opposing(shooter);
    if (!foes.length || !(range > min + 20)) continue;
    const target = foes[0];
    const gaps = cfg.gap
      ? [Math.round(cfg.gap)]
      : [...new Set([
          Math.round(Math.max(min + 25, Math.min(range * 0.9, range * 0.6))),
          Math.round(Math.max(min + 25, Math.min(range * 0.9, 160))),
          Math.round(Math.max(min + 25, Math.min(range * 0.9, 110)))
        ])];
    for (const gap of gaps.filter(g2 => g2 > min + 10 && g2 <= range * 0.95)) {
      for (let gy = playMin[1] + step; gy <= playMax[1] - step; gy += step) {
        for (let gx = playMin[0] + step; gx <= playMax[0] - step; gx += step) {
          // need=1 is the ground-movement kind mask; numeric "radius" values
          // select a different kind mask and can reject genuinely open ground.
          if (!w.isOpen?.(gx, gy)) continue;
          for (const [dx, dy] of dirs) {
            const tx = gx + dx * gap, ty = gy + dy * gap;
            if (!box(tx, ty) || !w.isOpen?.(tx, ty)) continue;
            if (!w.isOpen?.((gx + tx) / 2, (gy + ty) / 2)) continue;
            if (w.clear && !w.clear(gx, gy, tx, ty)) continue;
            const z0 = w.groundZ(gx, gy), z1 = w.groundZ(tx, ty);
            if (Math.abs(z0 - z1) > 5 || [0.2, 0.4, 0.6, 0.8].some(t => w.groundZ(gx + (tx - gx) * t, gy + (ty - gy) * t) > z0 + (z1 - z0) * t + 0.5)) continue;
            gridProbes++;
            const clear = w.units.every(other =>
              other === shooter || other === target || other.dead ||
              (Math.hypot(other.x - gx, other.y - gy) > 150 && Math.hypot(other.x - tx, other.y - ty) > 150)
            );
            if (!clear) continue;
            pair = { shooter, target, from: { x: gx, y: gy }, at: { x: tx, y: ty }, dir: [dx, dy] };
            gapUsed = gap;
            break search;
          }
        }
      }
    }
  }
  if (!pair)
    return blocked(
      `No clear, close pair of open ground spots was found in the playable area (${gridProbes} candidate lines, ${targets.length} targets)`
    );
    result.engagementProbe = { gridProbes, step, playMin, playMax };

  const { shooter, target } = pair;
  result.engagement = {
    shooter: {
      type: shooter.type.name,
      side: shooter.side,
      human: shooter.side === humanSide,
      health: finite(shooter.health),
      squadMembers: shooter.squad.members.length,
      weapon: { proj: projOf(shooter)?.name ?? null, category: categoryName(projOf(shooter)), range: finite(shooter.range), minRange: finite(shooter.minRange), speed: finite(shooter.weapon.speed) }
    },
    target: {
      type: target.type.name,
      side: target.side,
      health: finite(target.health),
      maxHealth: finite(target.maxHealth),
      hitRadius: finite(target.hitRadius),
      armed: !!(target.guns?.length || target.weapon),
      squadMembers: target.squad.members.length
    },
    gap: gapUsed,
    from: { x: finite(pair.from.x), y: finite(pair.from.y) },
    at: { x: finite(pair.at.x), y: finite(pair.at.y) },
    direction: pair.dir
  };

  const stance = u => ({
    x: u.x, y: u.y, z: u.z, heading: u.heading,
    path: (u.path || []).slice(),
    target: u.target ?? null,
    squad: u.squad ? {
      foe: u.squad.foe ?? null, post: u.squad.post ?? null, march: u.squad.march ?? null,
      leash: u.squad.leash ?? null, legs: u.squad.legs ? u.squad.legs.slice() : null, advance: u.squad.advance ?? 0,
      boxPath: u.squad.box?.path ? u.squad.box.path.slice() : null
    } : null
  });
  const view = g.view || null;
  const prior = {
    paused: g.paused,
    aiSuspended: w.aiSuspended,
    time: w.time,
    rng: simRandomState(),
    shots: w.shots.slice(),
    shooter: stance(shooter),
    target: stance(target),
    view: view && { x: view.x, y: view.y, z: view.z, dist: view.dist, yaw: view.yaw }
  };
  const pin = u => {
    u.x = u.__probeSpot.x;
    u.y = u.__probeSpot.y;
    u.z = w.groundZ(u.x, u.y) + (u.lift || 0) + (u.hoverZ || 0);
    if (u.path) u.path.length = 0;
    // A boxed squad moves through sq.box; leaving that path in place makes
    // fight() return before targeting (team.path.length branch).
    if (u.squad?.box?.path) u.squad.box.path.length = 0;
    u.mv = 0;
    if (u.holder) {
      u.holder.position.set(u.x, u.y, u.z);
      u.holder.rotation.z = u.heading + Math.PI / 2;
      u.holder.updateMatrixWorld?.(true);
    }
  };

  const rec = {
    hurt: [],
    blasts: [],
    impacts: [],
    spawns: [],
    audio: [],
    orderResult: null,
    peakInFlight: 0,
    peakVisibleInFlight: 0,
    hiddenSeen: 0,
    peakBatch: 0,
    batchObserved: false,
    peakLiveObjects: 0,
    visibleObjects: new Set()
  };
  const seenShots = new Map();
  let cueWindow = 0;
  let detonateWindow = 0;
  const wrap = (owner, name, make) => {
    const had = Object.prototype.hasOwnProperty.call(owner, name);
    const original = owner[name];
    owner[name] = make(original);
    return () => {
      if (had) owner[name] = original;
      else delete owner[name];
    };
  };
  const restores = [];
  const audio = g.audio;
  const collectAudio = () => {
    if (!audio?.instances) return;
    let any = false;
    for (const call of rec.audio) {
      if (!call.event) continue;
      const instances = [...(audio.instances.get(call.event) || [])];
      call.instances = instances.length;
      call.buffered = instances.filter(instance => instance.source?.buffer).length;
      call.gains = instances.map(instance => finite(instance.gain?.gain.value)).filter(value => value !== null);
      if (instances.some(instance => instance.source?.buffer && instance.gain?.gain.value > 0)) {
        call.decoded = true;
        any = true;
      }
    }
    return any;
  };

  try {
    g.paused = true;
    w.aiSuspended = true;
    w.shots.length = 0;
    for (const u of w.units) {
      if (u.dead) continue;
      if (u.path) u.path.length = 0;
      u.mv = 0;
      u.target = null;
      if (u.squad) {
        u.squad.foe = null;
        u.squad.post = null;
        u.squad.march = null;
        u.squad.leash = null;
        u.squad.legs = null;
        u.squad.advance = 0;
      }
    }
    shooter.__probeSpot = { x: pair.from.x, y: pair.from.y };
    target.__probeSpot = { x: pair.at.x, y: pair.at.y };
    shooter.heading = Math.atan2(pair.at.y - pair.from.y, pair.at.x - pair.from.x);
    target.heading = Math.atan2(pair.from.y - pair.at.y, pair.from.x - pair.at.x);
    pin(shooter);
    pin(target);
    // Put the mounted ear on the arranged pair: the real spatial audio path
    // culls a fire cue outside its own saturation distance, and this engagement
    // is deliberately placed in empty ground, often off the opening camera.
    if (view) {
      view.x = (pair.from.x + pair.at.x) / 2;
      view.y = (pair.from.y + pair.at.y) / 2;
      view.dist = Math.max(180, gapUsed * 2);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      pin(shooter);
      pin(target);
    }
    seedSim(cfg.seed);
    w.time = 12;
    // The pair is already at firing distance; stop squad advance from walking
    // the box away while the real fire/targeting logic runs.
    shooter.squad.advance = w.time + 1e6;
    target.squad.advance = w.time + 1e6;

    restores.push(
      wrap(w, 'hurt', original => function (unit, ...args) {
        const shot = args[3] ?? null;
        const source = args[4] ?? null;
        const entry = {
          unit: unit === target ? 'TARGET' : unit === shooter ? 'SHOOTER' : `u${unit?.side}:${unit?.type?.name || '?'}`,
          amount: finite(args[0]),
          proj: shot?.w?.proj?.name || source?.w?.proj?.name || null,
          t: finite(w.time)
        };
        if (unit === target || unit === shooter) rec.hurt.push(entry);
        return original.call(this, unit, ...args);
      })
    );
    restores.push(
      wrap(w, 'shotBlast', original => function (s, x, y, hit) {
        rec.blasts.push({
          proj: s?.w?.proj?.name || null,
          wonTarget: hit === target,
          shotTargetsTarget: s?.target === target,
          from: s?.from === shooter ? 'SHOOTER' : s?.from === target ? 'TARGET' : null,
          ground: !!s?.ground,
          expired: !!s?.expired,
          dud: !!s?.dud,
          batch: !!this.shotBatch,
          batchEpoch: this.shotBatch?.epoch ?? null,
          t: finite(this.time)
        });
        if (this.shotBatch) {
          rec.batchObserved = true;
          rec.peakBatch = Math.max(rec.peakBatch, this.shots.length);
        }
        return original.call(this, s, x, y, hit);
      })
    );
    if (typeof w.onImpact === 'function')
      restores.push(
        wrap(w, 'onImpact', original => function (s) {
          detonateWindow++;
          try {
            rec.impacts.push({
              proj: s?.w?.proj?.name || null,
              wonTarget: s?.struck === target,
              shotTargetsTarget: s?.target === target,
              t: finite(this.time)
            });
            return original.call(this, s);
          } finally {
            detonateWindow--;
          }
        })
      );
    if (typeof w.onShot === 'function')
      restores.push(
        wrap(w, 'onShot', original => function (s) {
          cueWindow++;
          try {
            const declared = s?.from ? weaponFireSound(s.from.type, s.w) : '';
            rec.spawns.push({
              proj: s?.w?.proj?.name || null,
              category: categoryName(s?.w?.proj),
              declaredCue: declared || null,
              from: s?.from === shooter ? 'SHOOTER' : s?.from === target ? 'TARGET' : null,
              targetsTarget: s?.target === target,
              hidden: !!s?.hidden,
              t: finite(this.time)
            });
            return original.call(this, s);
          } finally {
            cueWindow--;
          }
        })
      );
    if (audio && typeof audio.play === 'function')
      restores.push(
        wrap(audio, 'play', original => function (name, x, ...args) {
          if ((cueWindow || detonateWindow) && typeof name === 'string' && name.trim()) {
            const key = name.trim().toUpperCase();
            const phase = cueWindow ? 'fire' : 'detonate';
            const event = db.sfx.get(key);
            if (!rec.audio.some(call => call.name === key && call.phase === phase))
              rec.audio.push({
                name: key,
                phase,
                event: event?.name || null,
                samples: event ? event.list('Samples').length : 0,
                saturation: event ? event.num('Volume_Saturation_Distance', 400) : null,
                decoded: false
              });
          }
          return original.call(this, name, x, ...args);
        })
      );

    // The real player attack order: land attack is a move order whose target
    // squad is hostile (executeLand 'move' -> world.attack). game.command adds
    // the live lock/observer checks the mounted player path uses.
    const command = { c: 'move', u: [shooter.squad.id], t: target.squad.id, mode: 'attack' };
    rec.orderResult = commandFor(shooter.side, command) ?? null;
    result.order = {
      command,
      result: rec.orderResult && (rec.orderResult.why ? { why: rec.orderResult.why } : {}),
      issuedBy: shooter.side === humanSide || humanSide === null ? 'game.command' : 'game.execute',
      accepted: false,
      squadFoe: false,
      unitTarget: false
    };

    const firstDamageAt = { value: null };
    let targetHealth0 = target.health;
    for (let i = 0; i < cfg.steps; i++) {
      pin(shooter);
      pin(target);
      w.update(cfg.dt);
      pin(shooter);
      pin(target);
      if (w.shots.length) {
        rec.peakInFlight = Math.max(rec.peakInFlight, w.shots.length);
        let visible = 0;
        for (const s of w.shots) {
          let info = seenShots.get(s);
          if (!info) {
            const proj = s.w?.proj || null;
            const look = proj && g.shotLooks?.lookOf ? safe(() => g.shotLooks.lookOf(proj).kind) : null;
            info = {
              name: proj?.name || null,
              category: categoryName(proj),
              categoryId: s.cat ?? null,
              from: s.from === shooter ? 'SHOOTER' : s.from === target ? 'TARGET' : (s.from?.type?.name || null),
              targetsTarget: s.target === target,
              look: look || null,
              hidden: false,
              visible: false,
              firstSeenAt: finite(w.time)
            };
            seenShots.set(s, info);
          }
          if (s.hidden) {
            info.hidden = true;
            rec.hiddenSeen++;
          } else {
            info.visible = true;
            visible++;
          }
        }
        rec.peakVisibleInFlight = Math.max(rec.peakVisibleInFlight, visible);
      }
      if (i % 2 === 0) {
        await new Promise(requestAnimationFrame);
        if (g.shotLooks) {
          rec.peakLiveObjects = Math.max(rec.peakLiveObjects, g.shotLooks.live?.size || 0);
          for (const s of seenShots.keys()) if (g.shotLooks.live?.has(s)) rec.visibleObjects.add(seenShots.get(s).name || '?');
          for (const batch of g.shotLooks.batches || []) {
            const count = batch.mesh?.geometry?.instanceCount ?? batch.mesh?.count ?? 0;
            if (count > 0) {
              rec.peakBatch = Math.max(rec.peakBatch, count);
              rec.batchObserved = true;
            }
          }
        }
        collectAudio();
      }
      if (firstDamageAt.value === null && target.health < targetHealth0) firstDamageAt.value = finite(w.time);
      if (firstDamageAt.value !== null && !w.shots.length && w.time > firstDamageAt.value + 1) break;
    }
    // A shot can land inside its spawn tick. Give the real audio path time to
    // fetch and decode its sample before deciding whether the cue was audible.
    let decodedNow = collectAudio();
    for (let i = 0; i < 80 && !decodedNow; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
      decodedNow = collectAudio();
    }
    collectAudio();
    result.order.accepted = firstDamageAt.value !== null || rec.spawns.length > 0;
    result.order.squadFoe = shooter.squad.foe === target.squad;
    result.order.unitTarget = shooter.target === target;

    const totalDamage = Math.max(0, targetHealth0 - target.health);
    const hurtDamage = rec.hurt
      .filter(e => e.unit === 'TARGET')
      .reduce((sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0), 0);
    // Every real shot announces itself through world.onShot, even one that lands
    // inside its spawn tick and is never sampled from world.shots.
    const byProj = new Map();
    const rowFor = (name, category, categoryId, look) => {
      const key = `${name || '?'}|${category || '?'}`;
      let row = byProj.get(key);
      if (!row) {
        row = { name, category, categoryId, look, shots: 0, visible: 0, hidden: 0, from: new Set() };
        byProj.set(key, row);
      }
      if (!row.look && look) row.look = look;
      return row;
    };
    for (const spawn of rec.spawns) {
      const row = rowFor(spawn.proj, spawn.category, null, null);
      row.shots++;
      if (spawn.hidden) row.hidden++;
      if (spawn.from) row.from.add(spawn.from);
    }
    for (const shot of seenShots.values()) {
      const row = rowFor(shot.name, shot.category, shot.categoryId, shot.look);
      if (!rec.spawns.length) row.shots++;
      if (shot.visible) row.visible++;
      if (shot.hidden) row.hidden++;
      if (shot.from) row.from.add(shot.from);
    }
    result.projectiles = [...byProj.values()].map(row => ({ ...row, from: [...row.from] }));
    const fireCues = rec.audio.filter(call => call.phase === 'fire');
    const decodedFire = fireCues.filter(call => call.decoded);
    result.shots = {
      spawned: rec.spawns.length,
      inFlightPeak: rec.peakInFlight,
      visibleInFlightPeak: rec.peakVisibleInFlight,
      hiddenSightings: rec.hiddenSeen,
      byFrom: {
        shooter: rec.spawns.filter(spawn => spawn.from === 'SHOOTER').length,
        target: rec.spawns.filter(spawn => spawn.from === 'TARGET').length,
        other: rec.spawns.filter(spawn => !spawn.from).length
      },
      declaredCues: [...new Set(rec.spawns.map(spawn => spawn.declaredCue).filter(Boolean))]
    };
    result.damage = {
      targetHealthBefore: finite(targetHealth0),
      targetHealthAfter: finite(target.health),
      total: finite(totalDamage),
      hurtReported: finite(hurtDamage),
      events: rec.hurt,
      firstDamageAt: firstDamageAt.value
    };
    result.audio = {
      context: audio?.ctx?.state ?? 'absent',
      calls: rec.audio,
      fireCues: fireCues.map(call => call.name),
      decodedFireCues: decodedFire.map(call => call.name),
      nonzeroGain: decodedFire.length > 0,
      decoded: decodedFire.length > 0
    };
    result.impact = {
      blasts: rec.blasts,
      targetImpacts: rec.blasts.filter(blast => blast.wonTarget).length,
      onImpact: rec.impacts.length,
      targetOnImpact: rec.impacts.filter(entry => entry.wonTarget).length,
      batchObserved: rec.batchObserved,
      peakBatch: rec.peakBatch
    };
    result.visible = {
      shotLooksPresent: !!g.shotLooks,
      peakBatchInstances: rec.peakBatch,
      peakLiveObjects: rec.peakLiveObjects,
      visibleObjects: [...rec.visibleObjects],
      anyShotVisible: [...seenShots.values()].some(shot => shot.visible),
      batchEligible: rec.peakInFlight >= 8
    };

    result.diagnostics = {
      shooterSquadFoe: shooter.squad.foe?.members?.length ?? 0,
      shooterTarget: shooter.target?.type?.name ?? null,
      shooterTargetSquadFoe: target.squad.foe?.members?.length ?? 0,
      shooterPath: shooter.path?.length ?? 0,
      squadBoxPath: shooter.squad.box?.path?.length ?? 0,
      shooterScanAt: finite(shooter.scanAt),
      shooterCooldown: finite(shooter.weapon?.cooldown),
      shooterPulses: shooter.weapon?.left ?? null,
      distance: finite(Math.hypot(target.x - shooter.x, target.y - shooter.y)),
      aiSuspended: !!w.aiSuspended,
      time: finite(w.time)
    };
    const cueEvent = fireCues.find(call => call.event && call.samples > 0) || null;
    result.checks = {
      orderAccepted: result.order.accepted,
      projectilesInFlight: result.projectiles.length > 0,
      targetDamaged: totalDamage > 0,
      fireCueResolved: !!cueEvent,
      fireCueDecodedWithGain: decodedFire.length > 0,
      impactObserved: result.impact.targetImpacts > 0 || result.damage.events.some(event => event.unit === 'TARGET'),
      shotVisible: result.visible.anyShotVisible || result.visible.shotLooksPresent && result.visible.peakBatchInstances > 0
    };
    result.status =
      result.checks.projectilesInFlight && result.checks.targetDamaged
        ? result.checks.fireCueDecodedWithGain && result.checks.impactObserved ? 'PASS' : 'PARTIAL'
        : 'FAIL';
    if (!result.checks.fireCueResolved)
      result.notes.push('The shot resolved no fire SFX event through weaponFireSound(); this weapon may honestly have no authored cue.');
    else if (!result.checks.fireCueDecodedWithGain)
      result.notes.push(`Fire cue "${cueEvent.name}" resolved but no decoded instance with nonzero gain was observed (AudioContext: ${result.audio.context}).`);
    if (!result.visible.batchEligible)
      result.notes.push(`Only ${rec.peakInFlight} shot(s) were in flight; the >= 8 shot row batch could not be exercised.`);
    if (!result.visible.shotLooksPresent) result.notes.push('game.shotLooks is absent, so visibility was only measured from shot.hidden.');
    if (!result.order.squadFoe && result.order.accepted === false)
      result.notes.push('The attack order did not leave the shooter squad facing the target.');
    return result;
  } finally {
    for (const restore of restores.reverse()) restore();
    // Restore the two arranged units and the probe-level world state.
    const unplace = (unit, snap) => {
      if (!unit || !snap) return;
      unit.x = snap.x;
      unit.y = snap.y;
      unit.z = snap.z;
      unit.heading = snap.heading;
      if (unit.path) unit.path.length = 0;
      if (snap.path) unit.path.push(...snap.path);
      unit.target = snap.target;
      if (unit.squad && snap.squad) {
        unit.squad.foe = snap.squad.foe;
        unit.squad.post = snap.squad.post;
        unit.squad.march = snap.squad.march;
        unit.squad.leash = snap.squad.leash;
        unit.squad.legs = snap.squad.legs;
        unit.squad.advance = snap.squad.advance;
        if (unit.squad.box?.path && snap.squad.boxPath) {
          unit.squad.box.path.length = 0;
          unit.squad.box.path.push(...snap.squad.boxPath);
        }
      }
      if (unit.holder) {
        unit.holder.position.set(unit.x, unit.y, unit.z);
        unit.holder.updateMatrixWorld?.(true);
      }
    };
    unplace(shooter, prior.shooter);
    unplace(target, prior.target);
    delete shooter.__probeSpot;
    delete target.__probeSpot;
    w.shots.length = 0;
    for (const shot of prior.shots) w.shots.push(shot);
    w.time = prior.time;
    setSimRandomState(prior.rng);
    if (view && prior.view) Object.assign(view, prior.view);
    w.aiSuspended = prior.aiSuspended;
    g.paused = prior.paused;
  }

  function safe(fn) {
    try {
      return fn();
    } catch {
      return null;
    }
  }
}

module.exports = { landProbe };

// ---------------------------------------------------------------------------
// Stock mounted test: one disposable Instant Battle land battle on a stock map,
// driven through the real setup board, then the exact function above.
// ---------------------------------------------------------------------------
async function main() {
  const assert = require('node:assert/strict');
  const { launchBrave } = require('./brave-browser.cjs');
  const { useCheckout } = require('./use-checkout-universal.cjs');
  const { launch } = require('./check-projectile-matrix.cjs');
  const base = process.env.EW_BASE || 'http://127.0.0.1:8590/';
  const browser = await launchBrave({
    args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling']
  });
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 640 }, serviceWorkers: 'block' });
    await useCheckout(context, { fiber: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    console.log('Mounted Universal:', base);
    const opened = await launch(page, { domain: 'land' });
    if (opened.blocked) {
      console.error('BLOCKER:', opened.blocked);
      process.exitCode = 1;
      return;
    }
    const { frame, map } = opened;
    await frame.evaluate(() => { game.paused = true; });
    const state = await frame.evaluate(() => ({
      mode: game.setup?.mode,
      map: game.setup?.mapFile ?? null,
      units: game.world?.units?.length ?? 0,
      time: game.world?.time ?? 0
    }));
    console.log('Page state:', state);
    assert.equal(state.mode, 'land', 'Instant Battle must be on a land map');
    const probe = await frame.evaluate(landProbe, {
      seed: Number(process.env.EW_PROBE_SEED) || undefined,
      steps: Number(process.env.EW_PROBE_STEPS) || undefined
    });
    console.log('\n[stock land probe]', JSON.stringify(probe, null, 2));
    console.log('\nSummary:', {
      map: state.map || map,
      status: probe.status,
      blocked: probe.blocked,
      checks: probe.checks,
      engagement: probe.engagement && {
        shooter: probe.engagement.shooter.type,
        weapon: probe.engagement.shooter.weapon,
        target: probe.engagement.target.type,
        gap: probe.engagement.gap
      },
      projectiles: probe.projectiles?.map(row => [row.name, row.category, row.shots]),
      targetDamage: probe.damage?.total,
      cues: probe.audio,
      impact: probe.impact && { targetImpacts: probe.impact.targetImpacts, onImpact: probe.impact.onImpact },
      visible: probe.visible
    });
    assert.deepEqual(errors, [], 'mounted page errors during the land probe');
    assert.equal(probe.blocked, null, `stock land probe blocked: ${probe.blocked}`);
    assert(probe.checks.projectilesInFlight, 'no projectile was observed in flight');
    assert(probe.checks.targetDamaged, 'the real attack order dealt no target damage');
    assert(probe.checks.impactObserved, 'no impact was observed for the landed shot');
    if (!probe.checks.fireCueDecodedWithGain || !probe.checks.shotVisible)
      console.log('LIMITED:', {
        fireCueDecodedWithGain: probe.checks.fireCueDecodedWithGain,
        shotVisible: probe.checks.shotVisible,
        notes: probe.notes
      });
  } finally {
    await browser.close();
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
