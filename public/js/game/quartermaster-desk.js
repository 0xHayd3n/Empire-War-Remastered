import { db } from '../gamedata.js';
import { forceKind } from './galaxy.js';
import { productionCandidates, waitingTransferQuote, transferWaitingJob } from './galacticproduction.js';
import { adjustCredits } from './galacticeconomy.js';
import { safeCallsign, crossesFloor, yardHeld } from './quartermaster-rules.js';
import { ownedLanding, availableLift, liftPreview, launchLift, reconChoices, startRecon } from './campaign-lift.js';
import { blocks } from './fleets.js';
import { campaignPlanet, currentOwner, targetOwner, allied } from './galacticvictory.js';
import { intelligence } from './galacticfog.js';

const pName = p => db.t(p.type.str('Text_ID')) || p.name;
const uName = u => db.t(u.type.str('Text_ID')) || u.type.name;
const nativeShips = owner => productionCandidates(owner, 'space').filter(t => ['starship', 'squadron'].includes(forceKind(t)));
const same = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();
export function victoryRows(game) {
  const g = game.galaxy,
    v = game.victory,
    points = g.planets.filter(campaignPlanet);
  if (!v) return [];
  const readable = p => p.owner === g.active || intelligence(g, p)?.discovered;
  const records = v.records.filter(r => same(r.player, g.active));
  const cycle = g.fiscal?.cycle || 0;
  const credits = Math.trunc(g.players.find(p => p.faction === g.active)?.credits || 0);
  const desc = {
    0: 'Control all campaign worlds',
    1: 'Eliminate specified opponents',
    2: 'Accumulate credits',
    3: 'Destroy the enemy superweapon',
    4: 'Reach the required share of galactic control',
    5: 'Take the enemy homeworld and defeat its leader',
    6: 'Destroy the last enemy planet with a superweapon',
    7: 'Destroy the opposing leader with a superweapon',
    8: 'Defeat enemy leaders',
    9: 'Control named worlds',
    10: 'Reach the cycle limit'
  };
  const rows = records.map(r => {
    let text = desc[r.type] || 'Scripted victory condition',
      targets = [];
    if (r.type === 0)
      text += ` · ${points.filter(p => readable(p) && allied(g.active, currentOwner(p)) && (p.owner === g.active || intelligence(g, p)?.ownerKnown)).length}/${points.length} known allied`;
    if (r.type === 2) text += ` · ${credits}/${Math.trunc(r.value)} credits`;
    if (r.type === 4)
      text += ` · ${points.length ? Math.round((100 * points.filter(p => same(targetOwner(p), g.active)).length) / points.length) : 0}% / ${Math.round(r.value * 100)}%`;
    if (r.type === 9) {
      targets = points.filter(p => readable(p) && r.names.some(n => same(n, p.name)));
      text += ` · ${targets.filter(p => p.owner === g.active).length}/${r.names.length} owned`;
    }
    if (r.type === 10) text += ` · cycle ${cycle + 1} of ${Math.trunc(r.value) + 1}`;
    return { text, targets };
  });
  const owns = points.filter(p => same(currentOwner(p), g.active)).length;
  rows.push({
    text: `Defeat risk · ${owns} worlds under your control. A rival reaching its victory condition can also end the campaign.`,
    targets: []
  });
  if (v.winner)
    rows.unshift({ text: `Result recorded: ${same(v.winner.player, g.active) ? 'your faction wins' : 'rival victory'}`, targets: [] });
  if (g.universalRules?.frontier)
    rows.unshift({ text: 'This mission uses its own objectives. See the Droid Log for frontier progress.', targets: [] });
  return rows;
}
export function stationHere(g, p) {
  return !!p && p.owner === g.active && !p.destroyed && p.station && (p.stationOwner || p.owner) === g.active;
}
export function establishDepot(g, p) {
  const b = g.quartermaster,
    funds = g.players.find(p => p.faction === g.active)?.credits || 0;
  if (
    !b ||
    !g.universalRules?.supply ||
    b.depot != null ||
    !stationHere(g, p) ||
    blocks(g, p.index, g.active) ||
    funds < 750 ||
    crossesFloor(g, g.active, 750)
  )
    return false;
  b.depot = p.index;
  b.depotAt = g.time + 8;
  adjustCredits(g, g.active, -750, true, 'other', p.index);
  return true;
}
export function earlyYard(g, p) {
  const funds = g.players.find(p => p.faction === g.active)?.credits || 0;
  if (!stationHere(g, p) || !yardHeld(g, p, g.active) || funds < 400 || crossesFloor(g, g.active, 400)) return false;
  delete g.quartermaster.yards[p.index];
  adjustCredits(g, g.active, -400, true, 'other', p.index);
  return true;
}
export function mountQuartermaster(game, parent, focus, writable) {
  const g = game.galaxy,
    p = g.planets[game.selected],
    own = g.active;
  const book = (g.quartermaster ||= { floor: 0, repeat: null, depot: null, depotAt: 0, capture: false, yards: {} });
  const panel = document.createElement('dialog');
  panel.className = 'replay-compare galaxy-desk quartermaster-desk';
  panel.setAttribute('aria-label', 'Quartermaster');
  const el = (tag, text, parent) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    parent?.append(n);
    return n;
  };
  const tabs = el('nav', '', panel),
    body = el('section', '', panel),
    live = () => panel.open && writable();
  const heading = text => el('h3', text, body);
  const push = (text, fn, into = body) => {
    const b = el('button', text, into);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const text = (label, value, max) => {
    const input = el('input', '', body);
    input.value = value;
    input.maxLength = max;
    input.setAttribute('aria-label', label);
    return input;
  };
  const pick = (label, items) => {
    const q = el('select', '', body);
    q.setAttribute('aria-label', label);
    for (const [id, name] of items) q.add(new Option(name, id));
    return q;
  };
  const refresh = () => {
    game.syncFleetViews?.();
    game.ui?.refresh();
    game.overview?.refresh();
  };
  const go = (world, label, into = body) =>
    push(
      label,
      () => {
        panel.close();
        focus(world);
      },
      into
    );
  const replace = fn => {
    body.replaceChildren();
    fn();
  };
  const fleets = () => g.fleets.filter(f => f.owner === own && f.planet === p?.index && !f.leg && f.units.length);
  const pages = {
    'Treasury & repeats': () => {
      heading('Treasury reserve floor');
      el('p', 'Manual construction asks again below the floor. Repeat production waits instead.', body);
      const floor = text('Treasury reserve floor', String(book.floor), 10);
      floor.type = 'number';
      floor.min = 0;
      floor.max = 1000000000;
      const status = el('p', '', body);
      status.setAttribute('role', 'status');
      push('Save reserve floor', () => {
        const n = Number(floor.value);
        if (live() && Number.isSafeInteger(n) && n >= 0 && n <= 1e9) {
          book.floor = n;
          status.textContent = `Reserve floor: ${n} credits`;
        }
      });
      heading('Repeat production');
      if (book.repeat) {
        const r = book.repeat;
        el('p', `${pName(g.planets[r.planet])} · ${r.type} · ${r.left} still to queue`, body);
        push('Stop submitting repeats', () => {
          if (live()) book.repeat = null;
          replace(pages['Treasury & repeats']);
        });
      } else if (stationHere(g, p)) {
        const choice = pick(
            'Ship to repeat',
            nativeShips(own).map(t => [t.name, db.t(t.str('Text_ID')) || t.name])
          ),
          count = text('Repeat quantity', '3', 2);
        count.type = 'number';
        count.min = 1;
        count.max = 20;
        push('Start repeat order', () => {
          const n = Number(count.value);
          if (live() && choice.value && Number.isInteger(n) && n > 0 && n <= 20 && stationHere(g, p)) {
            book.repeat = { planet: p.index, type: choice.value, left: n };
            replace(pages['Treasury & repeats']);
          }
        });
      } else el('p', 'Select a friendly shipyard first.', body);
    },
    'Transfer waiting build': () => {
      if (!stationHere(g, p)) return el('p', 'Select the originating yard first.', body);
      const jobs = p.production.space.slice(1).filter(q => q.owner === own && !q.ai && !q.repeat && q.left === q.total && !q.paid);
      if (!jobs.length) return el('p', 'No waiting orbital jobs can be transferred.', body);
      const job = pick(
        'Waiting build',
        jobs.map((q, i) => [i, uName(q)])
      );
      const details = el('section', '', body);
      const paint = () => {
        details.replaceChildren();
        const q = jobs[Number(job.value)];
        let n = 0;
        for (const to of g.planets) {
          const offer = waitingTransferQuote(g, p, to, q);
          if (!offer) continue;
          n++;
          el(
            'p',
            `${pName(to)} · ${offer.cost} total credits · ${offer.delta >= 0 ? '+' : ''}${offer.delta} now · about ${Math.ceil(offer.eta)}s`,
            details
          );
          push(
            `Transfer to ${pName(to)}`,
            () => {
              if (live() && transferWaitingJob(g, p, to, q, offer)) {
                refresh();
                replace(pages['Transfer waiting build']);
              } else el('p', 'Transfer refused: the order or funds changed, or it would cross the reserve floor.', details);
            },
            details
          );
        }
        if (!n) el('p', 'No eligible destination yard.', details);
      };
      job.onchange = paint;
      paint();
    },
    'Troop lift': () => {
      const choices = availableLift(g, p);
      if (!choices.length) return el('p', 'Select an owned world with transportable ground companies.', body);
      el(
        'p',
        'Select companies in priority order. A direct friendly landing is required; companies that do not fit stay on the ground.',
        body
      );
      const dest = pick(
        'Landing world',
        (g.links[p.index] || [])
          .map(l => g.planets[l.to])
          .filter(q => ownedLanding(g, q))
          .map(q => [q.index, pName(q)])
      );
      const mode = pick('Lift type', [
        ['convoy', 'Ground reinforcement convoy'],
        ['evac', 'Priority evacuation']
      ]);
      const ordered = [];
      const labels = el('section', '', body);
      for (const u of choices) {
        const l = el('label', '', labels),
          c = el('input', '', l);
        c.type = 'checkbox';
        l.append(' ' + uName(u));
        c.onchange = () => {
          if (c.checked) ordered.push(u);
          else ordered.splice(ordered.indexOf(u), 1);
          paint();
        };
      }
      const note = el('p', '', body);
      note.setAttribute('role', 'status');
      const go = push('Launch troop lift', () => {
        const q = dest.value !== '' && g.planets[+dest.value];
        const route = live() && launchLift(g, p, q, ordered, mode.value === 'evac');
        if (route) {
          refresh();
          replace(pages['Troop lift']);
          el('p', 'Convoy departed for the selected landing world.', body);
        } else paint();
      });
      const paint = () => {
        const to = dest.value !== '' && g.planets[+dest.value],
          offer = liftPreview(g, p, to, ordered);
        go.disabled = !offer;
        note.textContent = offer
          ? `${offer.taking.length} embark · ${offer.staying} selected stay · first: ${uName(offer.taking[0])}`
          : 'Select troops and an uncontested friendly landing world with space.';
      };
      dest.onchange = paint;
      paint();
    },
    'Recon flyby': () => {
      const f = fleets().find(f => reconChoices(g, f).length);
      if (!f) return el('p', 'Select the home world of an idle cloaked scout in its own fleet.', body);
      el('p', 'Survey one discovered adjacent world, then return home. A blocked return or loss of stealth cancels the plan.', body);
      for (const target of reconChoices(g, f))
        push(`Scout ${pName(target)}`, () => {
          if (live() && startRecon(g, f, target)) {
            refresh();
            replace(pages['Recon flyby']);
            el('p', 'Scout launched.', body);
          }
        });
    },
    'Supply & recommission': () => {
      heading('Forward supply depot');
      el('p', '750 credits · 8s to activate · this yard plus up to three uncontested adjacent friendly worlds.', body);
      if (book.depot != null) el('p', `Depot site: ${pName(g.planets[book.depot])}`, body);
      else if (g.universalRules?.supply && stationHere(g, p))
        push('Build supply depot', () => {
          if (live() && establishDepot(g, p)) replace(pages['Supply & recommission']);
          else el('p', 'Depot unavailable or below the reserve floor.', body);
        });
      else el('p', 'Supply lanes must be enabled. Select a friendly station.', body);
      heading('Captured yard recommissioning');
      el('p', 'Opt in to a 30s pause on new shipbuilding following capture. Pay 400 credits to finish early at a friendly station.', body);
      push(book.capture ? 'Disable new capture delays' : 'Enable captured yard delays', () => {
        if (live()) book.capture = !book.capture;
        replace(pages['Supply & recommission']);
      });
      if (p && yardHeld(g, p, own)) {
        el('p', `Yard paused · ${Math.ceil(book.yards[p.index] - g.time)}s`, body);
        push('Pay to recommission now', () => {
          if (live() && earlyYard(g, p)) replace(pages['Supply & recommission']);
          else el('p', 'Payment refused or no owned station.', body);
        });
      }
    },
    'Fleet callsigns': () => {
      const list = fleets();
      if (!list.length) return el('p', 'Select a world where your fleet is in orbit.', body);
      const choice = pick(
        'Fleet to name',
        list.map((f, i) => [i, `${f.callsign || 'Fleet ' + (i + 1)} · ${f.units.length} units`])
      );
      const value = text('Fleet callsign', list[0].callsign || '', 32);
      choice.onchange = () => {
        value.value = list[+choice.value].callsign || '';
      };
      push('Save callsign', () => {
        const f = list[+choice.value];
        if (!live() || !fleets().includes(f)) return;
        f.callsign = safeCallsign(value.value);
        refresh();
        replace(pages['Fleet callsigns']);
      });
    },
    'Victory tracker': () => {
      for (const { text, targets } of victoryRows(game)) {
        const r = el('p', text, body);
        for (const target of targets) go(target, pName(target), r);
      }
    }
  };
  const close = push('Close quartermaster', () => panel.close(), panel);
  for (const [name, open] of Object.entries(pages)) push(name, () => replace(open), tabs);
  panel.onclose = () => panel.remove();
  parent.append(panel);
  panel.showModal();
  close.focus();
  replace(pages['Treasury & repeats']);
}
