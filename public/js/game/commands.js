import { db } from '../gamedata.js';
import { orderMove, orderAttack, orderGuard, orderStop, orderPlaced } from './orders.js';
import { readiness } from './group-abilities.js';
import { priorities, priorityHardpoint } from './hardpoint-priority.js';
import { deployDecoy, recoverSquad } from './tactical-support.js';
import { startScreen } from './point-defense.js';
import { towAt, damageControl, setSortie, setIntercept } from './space-doctrine.js';
import { editQueuedMove, paceOptions } from './tactical-desk.js';
import { Beacons, beaconType } from './beacons.js';
import { playerSpecial } from './superweapon.js';

export const ids = list => list.map(e => e.id);

function finder(world) {
  let map = null;
  return id => {
    if (!id) return null;
    if (!map) {
      map = new Map();
      for (const u of world.units) map.set(u.id, u);
      for (const s of world.squads) {
        map.set(s.id, s);
        for (const f of s.fighters) map.set(f.id, f);
      }
    }
    const e = map.get(id);
    return e && !e.dead ? e : null;
  };
}

function endHunt(world, list) {
  for (const e of list) if (e.isActive?.('HUNT')) world.useAbility(e, 'HUNT', false);
}

export function execute(world, player, cmd) {
  const find = finder(world);
  const controls = e => e && e.player === player && !(world.coopArrival && e.hyper);
  const own = () => (Array.isArray(cmd.u) ? cmd.u : []).map(find).filter(controls);
  const num = v => (Number.isFinite(+v) ? +v : 0);
  const clampX = x => Math.max(world.min.x, Math.min(world.max.x, num(x))),
    clampY = y => Math.max(world.min.y, Math.min(world.max.y, num(y)));
  const pace = player.human && paceOptions.includes(cmd.formationPace) ? cmd.formationPace : 'default';
  switch (cmd.c) {
    case 'doctrine': {
      if (!world.tacticalDoctrine || !player.human) return {};
      const needsPoint = cmd.kind === 'tow' || cmd.kind === 'intercept' || (cmd.kind === 'sortie' && cmd.mode === 'assemble');
      if (needsPoint && (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y))) return { why: 'Choose a point on the map.' };
      const units = [...new Set(own().filter(u => u.player === player))].slice(0, 12);
      const point = { x: clampX(cmd.x), y: clampY(cmd.y) };
      if (cmd.kind==='tow') return towAt(units,point);
      if (cmd.kind==='intercept') return setIntercept(units,point);
      if (cmd.kind==='sortie') return setSortie(units,cmd.mode,point);
      if (cmd.kind==='repair') return units.length===1 && damageControl(units[0],cmd.mode) ? {} : {why:'Select one capital with a damaged system and an unused team.'};
      return {};
    }
    case 'edit-waypoint': {
      const list = own();
      if (!player.human || world.coopArrival || list.length !== 1) return {};
      return editQueuedMove(list[0], cmd, world) ? {} : { why: 'That waypoint is no longer waiting.' };
    }
    case 'hold-fire': {
      if (!player.human || world.coopArrival) return {};
      for (const u of own()) if (u.isSquad || u.hasWeapons) u.playerHoldFire = cmd.on === true;
      return {};
    }
    case 'point-defense': return startScreen(world, player, own());
    case 'carrier-recovery': return recoverSquad(world, player, own());
    case 'sensor-decoy': return deployDecoy(world, player, own());
    case 'move': {
      const mine = own().filter(s => s.isSquad || s.isMobile || s.hasWeapons);
      endHunt(world, mine);
      if (mine.length) orderMove(mine, clampX(cmd.x), clampY(cmd.y), !!cmd.attack, !!cmd.waypoint, false, cmd.fast && !cmd.attack ? 28 : 0, !!cmd.fast, pace);
      return {};
    }
    case 'face': {
      const ships = own().filter(s => !s.isSquad && s.isMobile && s.sizeClass !== 'STRUCTURE'),
        h = num(cmd.h);
      endHunt(world, ships);
      for (const s of ships) {
        s.queue = null;
        s.setOrder({ kind: 'idle', face: Math.atan2(Math.sin(h), Math.cos(h)) });
      }
      return {};
    }
    case 'formmove': {
      const placed = (Array.isArray(cmd.p) ? cmd.p : [])
        .map(([id, x, y]) => ({ e: find(id), x: clampX(x), y: clampY(y) }))
        .filter(o => controls(o.e) && (o.e.isSquad || o.e.isMobile));
      endHunt(
        world,
        placed.map(o => o.e)
      );
      if (placed.length) orderPlaced(placed, num(cmd.h), !!cmd.attack, pace);
      return {};
    }
    case 'attack': {
      const mine = own().filter(s => s.isSquad || s.isMobile || s.hasWeapons),
        t = find(cmd.t);
      if (!mine.length || !t || (t.player.id < 0 && !world.razable?.(t)) || t.player.team === player.team || t.isPad) return {};
      const hp = cmd.hp >= 0 && t.hardpoints ? t.hardpoints[cmd.hp] || null : null;
      if (!hp && priorities.indexOf(cmd.priority) > 0 && (!player.human || !world.canSee(player, t))) return {};
      endHunt(world, mine);
      for (const u of mine) if (u.playerHoldFire) u.playerHoldFire = false;
      if (!hp && priorities.indexOf(cmd.priority) > 0) {
        orderAttack(mine, t, null, 0, e => priorityHardpoint(e, t, cmd.priority));
      } else orderAttack(mine, t, hp);
      return {};
    }
    case 'guard': {
      const mine = own().filter(s => s.isSquad || s.isMobile || s.hasWeapons),
        t = cmd.t ? find(cmd.t) : null;
      if (!mine.length) return {};
      if (cmd.t && (!t || t.player.team !== player.team)) return {};
      endHunt(world, mine);
      orderGuard(mine, t, t ? t.x : clampX(cmd.x), t ? t.y : clampY(cmd.y));
      return {};
    }
    case 'stop':
      endHunt(
        world,
        own().filter(e => !e.isSquad && e.type.str('Space_Layer').trim())
      );
      orderStop(own());
      return {};
    case 'repair': {
      const t = find(cmd.t);
      if (!t || t.player.team !== player.team) return {};
      return world.repairHardpoint(player, t, num(cmd.hp)) ? {} : { why: 'Nothing to repair' };
    }
    case 'ability': {
      const users = own().filter(s => s.abilityState && s.abilityState(cmd.kind));
      if (!users.length) return {};
      let target = null;
      if (cmd.t) {
        target = find(cmd.t);
        if (!target) return { why: 'Not a valid target' };
      } else if (cmd.x !== undefined) target = { x: clampX(cmd.x), y: clampY(cmd.y), z: num(cmd.z) };
      if (cmd.one === true) {
        // Playback reexecutes the same order even though the recap hides the group HUD.
        if (cmd.on !== true || (target?.player && !world.canSee(player, target))) return { why: 'Ability unavailable' };
        let why = 'No selected unit is ready';
        for (const unit of users.sort((a, b) => a.id - b.id)) {
          if (readiness(unit, cmd.kind, world.time) !== 'ready') continue;
          const issue = world.useAbility(unit, cmd.kind, true, target, false);
          if (!issue) return { ok: true };
          why = issue;
        }
        return { why };
      }
      let why = null,
        ok = false;
      for (const s of users) {
        const r = world.useAbility(s, cmd.kind, !!cmd.on, target, !!target);
        if (r) why ||= r;
        else ok = true;
      }
      return ok ? { ok: true } : { why: why || 'Not ready' };
    }
    case 'auto': {
      for (const e of own())
        for (const f of e.isSquad ? e.fighters : [e]) {
          const a = f.abilities?.find(x => x.def.kind === cmd.kind);
          if (a && a.def.autofire) a.auto = !!cmd.on;
        }
      return {};
    }
    case 'beacon': {
      const b = (world.beacons ||= new Beacons()).place(
        player,
        beaconType(player.faction),
        clampX(cmd.x),
        clampY(cmd.y),
        num(cmd.z),
        world.time
      );
      if (b) world.onEvent('beacon', { beacon: b });
      return {};
    }
    case 'autofire': {
      player.autofire = !!cmd.on;
      for (const u of world.units) if (u.player === player) for (const a of u.abilities || []) if (a.def.autofire) a.auto = !!cmd.on;
      return {};
    }
    case 'build': {
      const b = find(cmd.b),
        type = db.type(cmd.type);
      if (!b || !type || !world.buildOptions(b, player).length) return {};
      let why = null;
      const n = Math.max(1, Math.min(5, num(cmd.n) | 0));
      for (let i = 0; i < n && !why; i++) why = world.startBuild(b, type, player);
      return why && n === 1 ? { why } : {};
    }
    case 'cancel': {
      const b = find(cmd.b),
        q = b && b.buildQueues && b.buildQueues.get(cmd.q);
      if (!q || !String(cmd.q).startsWith(player.id + ':')) return {};
      let i = num(cmd.i);
      if (!q[i] || q[i].type.name !== cmd.type) {
        i = -1;
        for (let k = q.length - 1; k >= 0; k--)
          if (q[k].type.name === cmd.type) {
            i = k;
            break;
          }
      }
      if (i >= 0) world.cancelBuild(b, cmd.q, i);
      return {};
    }
    case 'reinforce': {
      const type = player.reinforcements.find(t => t.name === cmd.type);
      if (!type) return cmd.vesselId ? { why: 'Flagship no longer in reserve' } : cmd.receipt ? { why: 'Not available' } : {};
      const x = clampX(cmd.x),
        y = clampY(cmd.y),
        escort = (world.spaceShowcase || world.coopArrival) && find(cmd.escort);
      const target = escort && escort.player.team === player.team && escort.isMobile && !escort.hyper ? escort : null;
      const why = world.deployReinforcement(player, type, x, y, num(cmd.h), cmd.vesselId, target);
      return why ? { why } : {};
    }
    case 'special': {
      const sp = playerSpecial(world, player),
        sw = sp && sp.weapon,
        t = find(cmd.t);
      if (!sp) return {};
      if (!sw) return world.assignManual(sp.hp, t, player) ? {} : { why: 'Not a valid target' };
      if (!t || !sw.canTarget(t)) return { why: 'Not a valid target' };
      const why = sw.fire(t);
      return why ? { why } : {};
    }
    case 'withdraw':
      return world.retreat?.requestPartial(player, ids(own())) ? { ok: true } : { why: 'Cannot withdraw that group' };
    case 'retreat': {
      const retreat = world.retreat;
      const code = retreat?.request(player);
      return code ? { why: retreat.refusalText(code) } : {};
    }
    case 'left':
      player.left = true;
      return {};
  }
  return {};
}
