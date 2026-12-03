import { db } from '../gamedata.js';
import { baseSpeed, blocks, orderMove } from './fleets.js';
import { transferFleetUnits } from './fleetmanagement.js';
import { intelligence } from './galacticfog.js';
import { productionBlock, productionCandidates, structureRequirements } from './galacticproduction.js';
import { planetMaxStarbase } from './planetstats.js';
import { enemy } from './galacticrelation.js';
import { adjustCredits } from './galacticeconomy.js';

const own = (g, p) => p && p.owner === g.active && !p.background && !p.destroyed && !p.restricted;
const shown = (g, p) => !!p && !p.background && (p.owner === g.active || intelligence(g, p)?.discovered);
const name = p => db.t(p.type.str('Text_ID')) || p.name;
const unitName = u => db.t(u.type.str('Text_ID')) || u.type.name;
const supports = g => g.universalPath === 1 && !g.humans && !g.observer && !!g.active;
const near = (a, b) => Math.hypot(...a.pos.map((v, i) => v - b.pos[i]));
const edge = (g, a, b) => !!a && !!b && (g.links[a.index] || []).some(l => l.to === b.index);

export function safeRally(g, from, to) {
  return (
    from !== to && own(g, from) && own(g, to) && edge(g, from, to) && !blocks(g, from.index, g.active) && !blocks(g, to.index, g.active)
  );
}
export function dispatchRally(g, product, notify) {
  const to = g.yardRallies?.[product.planet],
    from = g.planets[product.planet];
  if (!supports(g) || !Number.isInteger(to) || product.owner !== g.active || !product.record || product.record.carries) return false;
  const f = g.fleets.find(f => !f.leg && f.owner === g.active && f.planet === from.index && f.units.includes(product.record));
  if (!f || !safeRally(g, from, g.planets[to]) || !(baseSpeed({ ...f, units: [product.record] }) > 0)) return false;
  const rest = f.units;
  const rally = rest.length === 1 ? f : { ...f, units: [product.record], pos: null, path: [], dest: -1 };
  if (rally !== f) {
    f.units = rest.filter(u => u !== product.record);
    g.fleets.push(rally);
  }
  if (orderMove(g, rally, to, null, null, { human: true, path: [to] })) {
    notify?.(to);
    return true;
  }
  if (rally !== f) {
    f.units = rest;
    g.fleets.pop();
  }
  return false;
}
export function splitPreview(g, fleet, records) {
  if (!g.fleets.includes(fleet) || fleet.owner !== g.active || fleet.leg || fleet.path?.length || fleet.patrol) return null;
  const fleetUnits = fleet.units.filter(u => !u.dead),
    selected = fleetUnits.filter(u => records.has(u)),
    remainder = fleetUnits.filter(u => !records.has(u));
  const free = [0, 1, 2].find(slot => !g.fleets.some(f => f.planet === fleet.planet && !f.leg && (f.slot ?? 0) === slot));
  if (!selected.length || !remainder.length || free == null) return null;
  const stats = units => ({
    speed: baseSpeed({ ...fleet, units }),
    troops: units.filter(u => u.carries).length,
    value: units.reduce((sum, u) => sum + (u.carries || u.type).num('Build_Cost_Credits', 0), 0)
  });
  return { free, selected, task: stats(selected), reserve: stats(remainder) };
}
export function detach(g, fleet, records) {
  const preview = splitPreview(g, fleet, records);
  return preview ? transferFleetUnits(g, fleet, g.active, preview.free, preview.selected) : null;
}
export function activeCeasefire(g, planet, a, b) {
  const deal = g?.frontTruce;
  return !!(
    g?.universalRules?.frontTruce &&
    deal &&
    g.time < deal.until &&
    deal.p === planet &&
    own(g, g.planets[planet]) &&
    ((a === g.active && b === deal.enemy) || (b === g.active && a === deal.enemy))
  );
}
export function buyCeasefire(g, p) {
  if (!supports(g) || !g.universalRules?.frontTruce || !own(g, p) || g.frontTruce?.used) return false;
  if (blocks(g, p.index, g.active) || !(g.players.find(pl => pl.faction === g.active)?.credits >= 600)) return false;
  const opponent =
    p &&
    (g.links[p.index] || [])
      .map(l => g.planets[l.to])
      .find(world => shown(g, world) && intelligence(g, world)?.ownerKnown && enemy(g.active, world.owner));
  if (!opponent) return false;
  g.frontTruce = { p: p.index, enemy: opponent.owner, until: g.time + 40, used: true };
  adjustCredits(g, g.active, -600, true, 'other', p.index);
  return true;
}
export function restoreGalaxyDesk(g, saved) {
  const valid = p => Number.isInteger(p) && p >= 0 && p < g.planets.length;
  g.worldPins = supports(g) && Array.isArray(saved.worldPins) ? [...new Set(saved.worldPins.filter(valid))].slice(0, 24) : [];
  g.yardRallies = {};
  if (!supports(g)) return;
  for (const [from, to] of Object.entries(saved.yardRallies || {}))
    if (valid(+from) && valid(to) && edge(g, g.planets[+from], g.planets[to])) g.yardRallies[+from] = to;
  const d = saved.frontTruce;
  if (g.universalRules?.frontTruce && d?.used === true && valid(d.p) && typeof d.enemy === 'string' && Number.isFinite(d.until))
    g.frontTruce = { p: d.p, enemy: d.enemy, until: Math.min(d.until, g.time + 40), used: true };
  else g.frontTruce = null;
}
export function navBuild(g, p, type) {
  if (!own(g, p)) return null;
  const why = productionBlock(g, p.index, g.active, type),
    level = type.num('Required_Star_Base_Level', 0);
  const candidates = g.planets.filter(q => q !== p && own(g, q));
  const nearest = list => list.sort((a, b) => near(a, p) - near(b, p))[0];
  const now = nearest(candidates.filter(q => !productionBlock(g, q.index, g.active, type)));
  const upgrade = !now && why === 'Requires a starbase' && nearest(candidates.filter(q => q.station && planetMaxStarbase(q) >= level));
  return { why, now, upgrade, level, tech: type.num('Tech_Level', 0), structures: structureRequirements(type).flat().join(', ') };
}

export function mountGalaxyDesk(game, parent, focus, writable) {
  const g = game.galaxy,
    p = g.planets[game.selected];
  const panel = document.createElement('dialog');
  panel.className = 'replay-compare galaxy-desk';
  panel.setAttribute('aria-label', 'Galaxy tools');
  const tabs = document.createElement('nav'),
    body = document.createElement('section');
  const e = (tag, text, into = body) => Object.assign(into.appendChild(document.createElement(tag)), { textContent: text });
  const btn = (text, f, into) => {
    const b = e('button', text, into);
    b.type = 'button';
    b.onclick = f;
    return b;
  };
  const link = (text, planet) =>
    btn(text, () => {
      panel.close();
      focus(planet);
    });
  const can = () => panel.open && writable();
  const show = value => {
    body.replaceChildren();
    value();
  };
  const pages = {
    'Find worlds': () => {
      const search = e('input', '');
      search.type = 'search';
      search.setAttribute('aria-label', 'Search known worlds');
      const out = e('section', '');
      const paint = () => {
        out.replaceChildren();
        const pins = (g.worldPins ||= []);
        const results = g.planets.filter(q => shown(g, q) && name(q).toLowerCase().includes(search.value.trim().toLowerCase()));
        results.sort((a, b) => Number(pins.includes(b.index)) - Number(pins.includes(a.index)) || name(a).localeCompare(name(b)));
        for (const planet of results.slice(0, 40)) {
          const row = e('p', '', out),
            i = planet.index;
          btn(
            name(planet),
            () => {
              panel.close();
              focus(planet);
            },
            row
          );
          btn(
            pins.includes(i) ? `Unpin ${name(planet)}` : `Pin ${name(planet)}`,
            () => {
              if (!can()) return;
              if (pins.includes(i)) pins.splice(pins.indexOf(i), 1);
              else if (pins.length < 24) pins.push(i);
              paint();
            },
            row
          );
        }
        if (!results.length) e('p', 'No known worlds match.', out);
      };
      search.oninput = paint;
      paint();
    },
    'Shipyard rally': () => {
      if (!own(g, p) || !p.station) return e('p', 'Select a friendly shipyard on the galaxy map first.');
      e('p', `Shipyard: ${name(p)}. Only newly built jump-capable ships travel, via a direct friendly lane.`);
      const cur = g.yardRallies?.[p.index];
      if (Number.isInteger(cur))
        btn(`Clear rally to ${name(g.planets[cur])}`, () => {
          if (can()) delete g.yardRallies[p.index];
          show(pages['Shipyard rally']);
        });
      for (const q of g.planets.filter(q => safeRally(g, p, q)))
        btn(`Rally to ${name(q)}`, () => {
          if (can() && safeRally(g, p, q)) (g.yardRallies ||= {})[p.index] = q.index;
          show(pages['Shipyard rally']);
        });
    },
    'Fleet detachment': () => {
      const fleet = g.fleets.find(f => f.planet === p?.index && f.owner === g.active && !f.leg && f.units.length > 1);
      if (!fleet) return e('p', 'Select a system with a stationed fleet of at least two units.');
      const picked = new Set(),
        stats = e('p', ''),
        btnSplit = btn('Confirm detachment', () => {
          if (can() && detach(g, fleet, picked)) {
            game.mergeFleets();
            for (const f of g.fleets) if (!game.fleetViews.has(f)) game.fleetView(f);
            game.ui?.refresh();
            show(pages['Fleet detachment']);
          }
        });
      const paint = () => {
        const s = splitPreview(g, fleet, picked);
        btnSplit.disabled = !s;
        const describe = v => `${(v.speed * 30).toFixed(1)} map units/s · ${Math.round(v.value)} credits of units · ${v.troops} transports`;
        stats.textContent = s
          ? `Task force: ${describe(s.task)}. Reserve: ${describe(s.reserve)}. Value uses base build costs.`
          : 'Select part of an idle fleet. A free orbital slot is required.';
      };
      for (const u of fleet.units.filter(u => !u.dead)) {
        const l = e('label', ''),
          c = e('input', '', l);
        c.type = 'checkbox';
        l.append(unitName(u));
        c.onchange = () => {
          if (c.checked) picked.add(u);
          else picked.delete(u);
          paint();
        };
      }
      paint();
    },
    'Build prerequisites': () => {
      if (!own(g, p)) return e('p', 'Select a friendly production world first.');
      const choice = e('select', '');
      choice.setAttribute('aria-label', 'Production type');
      const types = [...new Set(productionCandidates(g.active, 'space'))].slice(0, 300);
      for (const type of types) choice.add(new Option(db.t(type.str('Text_ID')) || type.name, type.name));
      const out = e('section', '');
      const paint = () => {
        out.replaceChildren();
        const type = types.find(t => t.name === choice.value);
        if (!type) return;
        const s = navBuild(g, p, type);
        if (!s) return;
        e(
          'p',
          `${s.why ? db.t(s.why) || s.why : 'Ready to queue here'} · Starbase level ${s.level} · Tech ${s.tech}${s.structures ? ' · ' + s.structures : ''}`,
          out
        );
        const q = s.now || s.upgrade;
        if (q)
          btn(
            `${s.now ? 'Build at' : 'Check upgrade capacity at'} ${name(q)}`,
            () => {
              panel.close();
              focus(q);
            },
            out
          );
      };
      choice.onchange = paint;
      paint();
    },
    'Front ceasefire': () => {
      if (!g.universalRules?.frontTruce) return e('p', 'Enable Limited ceasefire in campaign setup.');
      if (g.frontTruce?.used) {
        const d = g.frontTruce;
        e('p', `${name(g.planets[d.p])} · ${d.enemy} · ${Math.max(0, Math.ceil(d.until - g.time))}s remaining`);
        if (d.until > g.time)
          btn('End ceasefire early', () => {
            if (can()) d.until = g.time;
            show(pages['Front ceasefire']);
          });
        return;
      }
      if (!own(g, p)) return e('p', 'Select an owned frontier world next to a known hostile world.');
      e('p', `Ceasefire over ${name(p)} only · 600 credits · 40s. Existing conflicts are not covered. No global alliance changes.`);
      btn('Offer ceasefire', () => {
        if (can() && buyCeasefire(g, p)) show(pages['Front ceasefire']);
        else e('p', 'Offer unavailable: check orbit, adjacent intelligence and credits.');
      });
    }
  };
  const close = btn('Close galaxy tools', () => panel.close(), panel);
  for (const [label, paint] of Object.entries(pages)) btn(label, () => show(paint), tabs);
  panel.prepend(tabs, body);
  panel.onclose = () => panel.remove();
  parent.append(panel);
  panel.showModal();
  close.focus();
  show(pages['Find worlds']);
}
