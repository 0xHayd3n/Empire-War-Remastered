// Isolated setup in a real mounted land battle. Movement is entirely the game's own command and update.
exports.scoreCrowd = (frame, count, preset) =>
  frame.evaluate(
    async ({ count, preset }) => {
      const g = game,
        w = g.world;
      g.paused = true;
      g.noSave = true;
      w.aiSuspended = true;
      const rng = await import('/js/game/simrandom.js');
      const { x0, y0, x1, y1, h } = preset.lane;
      const { x: gx, y: gy, halfWidth } = preset.gate;
      const c = Math.cos(h),
        s = Math.sin(h),
        along = (x, y) => (x - gx) * c + (y - gy) * s;
      rng.seedSim(preset.seed);
      const selected = [];
      const roster =
        preset.roster ||
        Array.from({ length: Math.ceil(count / 2) }, (_, row) => ({
          type: 'Imperial_Stormtrooper_Squad',
          sizes: [9, 9],
          infantry: true,
          ahead: row * 65,
          side: 0
        }));
      for (const entry of roster) {
        const { type, sizes, infantry, ahead } = entry;
        const x = preset.roster ? x0 + c * ahead - s * entry.side : x0;
        const y = preset.roster ? y0 + s * ahead + c * entry.side : y0;
        const q = await w.spawn(type, x, y, h, preset.side);
        if (q?.mates?.length !== sizes.length) throw Error(`Native ${type} squad count changed`);
        for (const [index, team] of q.mates.entries()) {
          const compatible = infantry
            ? team.members.every(u => u.foot && u.type.name === 'Squad_Stormtrooper') && w.teamOf(team)
            : team.members.every(u => !u.foot && !u.flies && u.kind === 'VEHICLE' && u.type.name === type && u.need === 2) &&
              !w.teamOf(team);
          if (team.members.length !== sizes[index] || !compatible) throw Error(`Native ${type} formation or movement class changed`);
          // Pin the reference's 3×3 spacing; Nightly otherwise jitters native spawn offsets.
          const side = entry.side + (selected.length >= count ? 130 : (index - (sizes.length - 1) / 2) * 62);
          for (const [member, u] of team.members.entries()) {
            const dx = infantry ? (1 - Math.floor(member / 3)) * 12 : 0,
              dy = infantry ? ((member % 3) - 1) * 12 : 0;
            u.off.x = dx;
            u.off.y = dy;
            u.x = x0 + c * (dx + ahead) - s * (dy + side);
            u.y = y0 + s * (dx + ahead) + c * (dy + side);
            u.z = w.groundZ(u.x, u.y) + u.lift;
            u.heading = h;
            u.lastX = u.x;
            u.lastY = u.y;
            u.holder.position.set(u.x, u.y, u.z);
          }
          team.box = undefined;
          selected.push(team);
        }
      }
      selected.length = count;
      const units = selected.flatMap(q => q.members);
      for (const u of units) {
        if (!w.isOpen(u.x, u.y, u.need) || along(u.x, u.y) >= 0) throw Error(`Pinned start is outside the open entry: ${u.x},${u.y}`);
      }
      if (units.some((a, i) => units.slice(i + 1).some(b => Math.hypot(a.x - b.x, a.y - b.y) < a.hitRadius + b.hitRadius)))
        throw Error('Pinned soldiers overlap before the move');
      const terrain = {
        direct: w.clear(x0, y0, x1, y1, 1),
        gate: [-100, -75, -50, -25, 0, 25, 50, 75, 100].map(d => w.isOpen(gx - s * d, gy + c * d, 1)),
        ...(preset.roster && { vehicleGate: [-100, -75, -50, -25, 0, 25, 50, 75, 100].map(d => w.isOpen(gx - s * d, gy + c * d, 2)) })
      };
      if (!w.isOpen(x1, y1, 1) || !terrain.gate[4])
        throw Error(`The stock pinch or exit does not match the preset: ${JSON.stringify(terrain)}`);
      const start = selected.map(q => q.members.map(u => [u.type.name, u.x, u.y, u.heading, u.need, u.health]));
      // The live opening can reach different ticks while assets finish loading.
      w.time = 0;
      rng.seedSim(preset.seed);
      const result = g.command({ c: 'move', u: selected.map(q => q.id), x: x1, y: y1 });
      const slots = selected.map(q => {
        const at = result?.at?.get(q),
          path = (w.teamOf(q) || q.members[0]).path;
        return at && { x: at.x, y: at.y, waypoints: path?.map(p => [p.x, p.y]) || [] };
      });
      const completeOrder = slots.every(p => p && Math.hypot(p.x - x1, p.y - y1) <= 200);
      const track = selected.flatMap((q, squad) =>
        q.members.map((u, member) => ({
          u,
          squad,
          member,
          x: u.x,
          y: u.y,
          health: u.health,
          crossed: null,
          blocked: 0,
          impassable: 0,
          lastMoved: 0,
          minOther: Infinity
        }))
      );
      const others = w.units.filter(u => !units.includes(u));
      const simStart = w.time;
      const samples = [];
      let peakOverlap = null, peakMixedOverlap = null;
      for (let tick = 1; tick <= preset.ticks; tick++) {
        w.update(1 / 30);
        for (const t of track) {
          const { u, x, y } = t,
            a = along(x, y),
            b = along(u.x, u.y);
          if (t.crossed === null && a <= 0 && b > 0) {
            const k = -a / (b - a),
              px = x + (u.x - x) * k,
              py = y + (u.y - y) * k;
            if (Math.abs((py - gy) * c - (px - gx) * s) <= halfWidth) t.crossed = tick;
          }
          if (!u.dead && !w.isOpen(u.x, u.y, u.need)) {
            t.blocked++;
            if (!w.isOpen(u.x, u.y, (u.need & ~3) | 1)) t.impassable++;
          }
          if (tick % 15 === 0)
            for (const other of others) if (!other.dead) t.minOther = Math.min(t.minOther, Math.hypot(u.x - other.x, u.y - other.y));
          if (Math.hypot(u.x - x, u.y - y) > 0.02) t.lastMoved = tick;
          t.x = u.x;
          t.y = u.y;
        }
        if (preset.roster && tick % 5 === 0) {
          for (let a = 0; a < track.length; a++) {
            const A = track[a].u;
            if (A.dead) continue;
            for (let b = a + 1; b < track.length; b++) {
              const B = track[b].u;
              if (B.dead) continue;
              const radii = A.hitRadius + B.hitRadius,
                d = Math.hypot(A.x - B.x, A.y - B.y);
              const depth = radii - d;
              if (depth > (peakOverlap?.depth || 0)) peakOverlap = { tick, depth, radii, types: [A.type.name, B.type.name] };
              if (A.foot !== B.foot && depth > 0 && (!peakMixedOverlap || depth / radii > peakMixedOverlap.depth / peakMixedOverlap.radii))
                peakMixedOverlap = { tick, depth, radii, types: [A.type.name, B.type.name] };
            }
          }
        }
        if (tick % 30 === 0)
          samples.push([tick, track.filter(t => t.crossed !== null).length, track.filter(t => !t.u.foot && t.crossed !== null).length]);
      }
      const bodies = track.map(({ u, squad, member, health, crossed, blocked, impassable, lastMoved, minOther }) => {
        const target = slots[squad],
          dist = target ? Math.hypot(u.x - target.x, u.y - target.y) : null;
        const path = w.teamOf(u.squad)?.path?.length || u.path.length;
        return {
          squad,
          member,
          foot: !!u.foot,
          crossed,
          blocked,
          impassable,
          dist,
          end: [u.x, u.y],
          lastMoved,
          minOther: Number.isFinite(minOther) ? minOther : null,
          dead: !!u.dead,
          damage: Math.max(0, health - u.health),
          settled: !path && preset.ticks - lastMoved >= 30,
          arrived: !u.dead && crossed !== null && dist !== null && dist <= (u.foot ? 42 : 25) && !path && preset.ticks - lastMoved >= 30
        };
      });
      const summary = {
        accepted: completeOrder,
        crossed: bodies.filter(t => t.crossed !== null).length,
        arrived: bodies.filter(t => t.arrived).length,
        squadsArrived: selected.filter((_, i) => bodies.filter(t => t.squad === i).every(t => t.arrived)).length,
        blockedTicks: bodies.reduce((sum, t) => sum + t.blocked, 0),
        deaths: bodies.filter(t => t.dead).length,
        damaged: bodies.filter(t => t.damage > 0).length,
        minOther: Math.min(...bodies.map(t => t.minOther ?? Infinity)),
        seconds: +(w.time - simStart).toFixed(4)
      };
      if (preset.roster) {
        for (const [name, foot] of [
          ['infantry', true],
          ['walkers', false]
        ]) {
          const group = bodies.filter(body => body.foot === foot);
          summary[name] = {
            total: group.length,
            crossed: group.filter(body => body.crossed !== null).length,
            arrived: group.filter(body => body.arrived).length,
            belowClearanceTicks: group.reduce((sum, body) => sum + body.blocked, 0),
            impassableTicks: group.reduce((sum, body) => sum + body.impassable, 0),
            damaged: group.filter(body => body.damage || body.dead).length
          };
        }
      }
      return { start, terrain, slots, bodies, samples, summary, peakOverlap, peakMixedOverlap };
    },
    { count, preset }
  );
