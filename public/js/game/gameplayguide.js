import { el } from './commandui.js';
import { sceneType, createScene } from './gameplayscene.js';
import { strategicMultiplier } from './galacticspeed.js';

const help = {
  portraitBadgeStyle: 'In Role icons + weight dots, the picture shows the class; the round dots below it show light through super-heavy. No dots means role only. Other styles are selectable.',
  portraitBadges: 'Shows the unit or building class in the lower-right corner of its portrait. Turn it off for the original mod artwork alone.',
  tacticalSpeed: 'Changes how quickly tactical battle time passes. At 2×, two battle seconds pass in one real second.',
  strategicSpeed: 'Changes the campaign clock. Tactical battles have a separate speed.',
  replayRate: 'Sets the starting playback speed, without changing the recording.',
  barMode: 'Compare a damaged unit, a selected unit, and a healthy unselected unit, from left to right.',
  barWidth: 'Changes the width of Remastered health gradients and health or shield bars, not a unit’s health.',
  barShields: 'Show a separate blue strip for units with shields.',
  radarScale: 'Resizes contacts on the minimap without changing camera zoom.',
  radarGrid: 'Shows the texture supplied by the mounted game beneath tactical contacts.',
  radarView: 'Shows the area covered by the strategy camera.',
  radarLine: 'Changes the weight of the camera footprint when it is visible.',
  labelScale: 'Scales planet names and income figures on the Galaxy Map.',
  labelOutline: 'Adds an outline to galaxy labels. Some mod fonts already use one.',
  whiteNames: 'Uses white instead of the faction’s label colour.',
  routeWidth: 'Changes the width of trade routes on the Galaxy Map, not fleet movement.',
  routeSparks: 'Shows moving traffic along trade routes.',
  fleetTracks: 'Chooses which fleets show their movement lines on the Galaxy Map.',
  saveBeforeBattle: 'Creates a separate campaign checkpoint before entering a tactical battle.',
  saveCycles: 'Sets how often the campaign writes its periodic checkpoint. It does not replace manual saves.',
  sightScale: 'Resizes the Battlefront reticle without changing aim.',
  sightOpacity: 'Changes how opaque the Battlefront reticle looks.',
  sightSpread: 'Lets the reticle expand with weapon spread. It does not change weapon accuracy.',
  targetHealth: 'Shows the name and remaining health of the unit under your reticle.',
  crosshair: 'Changes the shape of the Battlefront sight.',
  fireArcs: 'Chooses how to draw a piloted unit’s weapon arcs. Range and firing limits stay the same.',
  radarNorth: 'Locks north to the top of the Battlefront radar instead of rotating with you.',
  radarTerrain: 'Sets how clearly terrain shows beneath Battlefront radar contacts.',
  radarCone: 'Marks your viewing direction on the local radar.',
  optAutofire: 'Sets the initial autofire state of abilities that support it. You can still change an ability during battle.',
  optShooter: 'Choose first- or third-person Battlefront play instead of the strategy interface for eligible land battles.',
  optRecordBattles: 'Keeps space skirmish recordings for replaying a battle or investigating a bug.',
  optCaptureBars: 'Show capture progress above a contested point. This does not change how quickly it is captured.',
  optKeyLabels: 'Display keyboard shortcuts on command buttons. The bindings themselves stay the same.',
  optAllUnitIcons: 'Draw a unit icon even when that unit is not selected.',
  optMultiPlace: 'Continue placing reserves after the first reinforcement instead of returning to selection.',
  optReinforceTurn: 'Set a reinforcement’s facing before placing it.',
  optLineMove: 'Right-drag to spread selected units along the line you draw.',
  optClearShots: 'Let land units reposition when their current firing line is blocked.',
  optDirectControl: 'Allow direct control of an eligible selected unit.',
  'Auto-resolve galactic battles': 'Resolve galactic encounters without entering the tactical battle.',
  'Particle count': 'Caps the particles available for visual effects. Lower caps reduce rendering work, not damage.',
  'Fog of war': 'Hide unexplored or unobserved parts of the battlefield at the start of a new match.',
  'Pre-built bases': 'Start a solo skirmish with the initial base already built.',
  'Starting credits': 'Starting money for a new solo skirmish. This does not change a match already in progress.',
  'Local radar zoom': 'Changes the spacing of nearby contacts on the Battlefront radar.',
  'Campaign difficulty': 'Changes the difficulty of this campaign. New campaign defaults are separate.',
  'Starting difficulty': 'Preselects a difficulty for new campaigns. Existing saves are not changed.',
  'Show battle log': 'Shows events as they happen while you spectate.',
  'Battle log filter': 'Choose which events appear in the spectator log.',
  logMerge: 'Combine repeated events within this time window instead of listing each separately.',
  logRows: 'Limit how many event rows are drawn. This does not change the battle.',
  feedSeconds: 'Sets how long each elimination remains in the Battlefront feed.',
  'Tickets lost per infantry casualty':
    'Deduct this many reinforcement tickets for an infantry casualty in a new solo Battlefront skirmish.',
  'Tickets lost per vehicle casualty': 'Deduct this many reinforcement tickets for a lost vehicle in a new solo Battlefront skirmish.'
};
const fields = 'input:not([type="hidden"]),select';
function valueOf(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.dataset.stops) return JSON.parse(input.dataset.stops)[input.valueAsNumber];
  if (input.dataset.guideKey === 'strategicSpeed') return strategicMultiplier(input.valueAsNumber);
  return input.type === 'range' ? input.valueAsNumber : input.value;
}
const visible = n => n.isConnected && !n.closest('[hidden]') && n.getClientRects().length;
const nameOf = n => n.getAttribute('aria-label') || n.closest('.us-row')?.querySelector('.us-label')?.textContent || '';
function described(input, id, add) {
  const ids = new Set((input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
  if (add) ids.add(id);
  else ids.delete(id);
  if (ids.size) input.setAttribute('aria-describedby', [...ids].join(' '));
  else input.removeAttribute('aria-describedby');
}

export function gameplayGuide(main, game, signal) {
  const shell = main.parentNode,
    workspace = el('div', 'us-guided'),
    guide = el('aside', 'us-guide'),
    kicker = el('small'),
    title = el('h3'),
    setting = el('strong', 'us-guide-value'),
    desc = el('p'),
    stage = el('div', 'us-game-stage');
  guide.setAttribute('aria-label', 'Setting preview');
  desc.id = 'us-gameplay-help';
  stage.setAttribute('aria-hidden', 'true');
  stage.inert = true;
  const header = el('div', 'us-guide-heading');
  header.append(kicker, title, setting);
  guide.append(header, stage, desc);
  main.before(workspace);
  workspace.append(main, guide);
  // Other controls participating in the same scene can be in a different topic
  // (e.g. Battlefront's reticle shape and opacity). Read their actual current UI.
  const keys = new Map();
  for (const n of main.querySelectorAll('[data-guide-key],[data-view-option]')) keys.set(n.dataset.guideKey || n.dataset.viewOption, n);
  const rowField = n => n?.closest('.us-row')?.querySelector(fields);
  let active,
    queued = false,
    pending,
    sceneId,
    life,
    renderer,
    request;
  const cancel = () => {
    life?.abort();
    stage.replaceChildren();
    renderer = null;
    sceneId = null;
  };
  signal?.addEventListener('abort', cancel, { once: true });
  function render(type, mode, get, key) {
    request = { get, key };
    const id = type + ':' + (mode || '');
    if (!type) {
      cancel();
      guide.dataset.scene = 'summary';
      stage.hidden = true;
      kicker.textContent = 'Setting summary';
      return;
    }
    if (id === sceneId) {
      if (renderer) renderer.update(get, key);
      return;
    }
    cancel();
    sceneId = id;
    life = new AbortController();
    const ticket = life.signal;
    const surface = el('div', 'us-game-surface');
    stage.replaceChildren(surface);
    stage.hidden = false;
    guide.dataset.scene = 'loading';
    kicker.textContent = 'Loading game UI…';
    createScene(type, surface, game, mode, ticket)
      .then(view => {
        if (ticket.aborted || !surface.isConnected) return;
        if (!view) {
          render('', mode, get, key);
          return;
        }
        renderer = view;
        renderer.update(request.get, request.key);
        guide.dataset.scene = type;
        kicker.textContent = view.caption;
      })
      .catch(error => {
        if (!ticket.aborted && surface.isConnected) {
          console.warn('Settings HUD preview:', error);
          render('', mode, get, key);
        }
      });
  }
  function paint(input) {
    if (!input || !visible(input) || input.hasAttribute('data-topic-picker')) {
      input = [...main.querySelectorAll(fields)].find(n => !n.hasAttribute('data-topic-picker') && !n.disabled && visible(n));
    }
    if (active !== input) {
      if (active) {
        described(active, desc.id, false);
        active.closest('.us-row')?.removeAttribute('data-inspected');
      }
      active = input;
      if (input) {
        described(input, desc.id, true);
        input.closest('.us-row')?.setAttribute('data-inspected', '');
      }
    }
    if (!input) {
      title.textContent = 'Choose a setting';
      desc.textContent = 'Open a group to inspect its settings.';
      render('');
      setting.textContent = '';
      kicker.textContent = 'Gameplay';
      return;
    }
    const key = input.dataset.geometryField
        ? 'geometry:' + input.dataset.geometryField
        : input.dataset.layoutField
          ? 'layout:' + input.dataset.layoutField
          : input.dataset.guideKey || input.dataset.viewOption || nameOf(input),
      mode = input.closest('[data-layout-mode]'),
      current = valueOf(input);
    const get = k => {
      const n = mode?.querySelector(`[data-geometry-field="${k}"],[data-layout-field="${k}"]`) || keys.get(k);
      return k === key ? current : n ? valueOf(n) : undefined;
    };
    const label = nameOf(input),
      value =
        input.type === 'checkbox'
          ? current
            ? 'On'
            : 'Off'
          : (input.selectedOptions?.[0]?.textContent ?? input.getAttribute('aria-valuetext') ?? input.value);
    title.textContent = label;
    setting.textContent = value || '—';
    render(sceneType(key, mode, game, input), mode?.dataset.layoutMode, get, key);
    const note =
      input.closest('.us-row')?.title ||
      help[key] ||
      input.closest('fieldset')?.querySelector(':scope > .us-help')?.textContent ||
      input.closest('[data-scope]')?.dataset.scope ||
      'Applies to this mode’s interface.';
    desc.textContent = note;
  }
  function schedule(n) {
    pending = n;
    if (!queued) {
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (workspace.isConnected) paint(pending);
      });
    }
  }
  for (const event of ['focusin', 'input', 'change', 'click', 'keydown', 'toggle'])
    shell.addEventListener(
      event,
      e => {
        if (e.type === 'keydown' && !['Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        if (e.target.closest('.us-place-layer')) return;
        const input = rowField(e.target);
        if (input) {
          schedule(input);
          return;
        }
        if (e.target.closest('[role="tab"],summary,[data-topic-picker]')) schedule(null);
        else if (e.target.closest('button')) {
          const group = e.target.closest('fieldset');
          schedule(group?.contains(active) ? active : group?.querySelector(fields));
        }
      },
      event === 'toggle'
    );
  // Mouse users can inspect without changing the value, including a locked field.
  shell.addEventListener('pointerover', e => {
    if (e.pointerType === 'mouse' && !e.buttons) {
      const n = rowField(e.target);
      if (n && n !== active && !n.hasAttribute('data-topic-picker')) schedule(n);
    }
  });
  paint(null);
}
