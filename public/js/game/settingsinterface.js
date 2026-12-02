import { itemLibrary } from './settingsitems.js';
import { hudLayoutSettings } from './settingshudlayout.js';
import { setViewOption, viewChoices, viewOptions } from './viewpreferences.js';
import { el, action } from './commandui.js';
import { insignia } from './portraitclass.js';
import { roles, symbols } from './tacticalsymbols.js';
import { badgeGlyph } from './portraitbadge.js';
import { categories, group, select, check, stepped, percent } from './settingsfields.js';
import { layoutModes, layoutChoices, layoutFieldKeys, widgetLabels, readLayout, saveLayoutField } from './interfacelayout.js';

export function interfaceSettings(panel, game) {
  const common = group(panel, 'All modes');
  const pause = select(
    common,
    'Pause presentation',
    [
      ['frozen', 'Frozen edges'],
      ['traditional', 'Traditional (game or mod)']
    ],
    viewOptions.pausePresentation,
    value => {
      setViewOption('pausePresentation', value);
      game.pauseView?.sync();
    }
  );
  pause.dataset.viewOption = 'pausePresentation';
  common.append(
    el(
      'p',
      'us-help',
      'Frozen edges puts Pause / Play at the top center. Traditional restores the mod’s Galaxy Map pause banner and uses its own pause controls in battle.'
    )
  );
  select(common, 'Overhead battle badges', [
    ['remastered', 'Remastered · model portraits'], ['classic', 'Original · authored icons']
  ], viewOptions.unitBadgeStyle, v => setViewOption('unitBadgeStyle', v));
  const badges = check(common, 'Portrait class symbols', viewOptions.portraitBadges, v => {
    setViewOption('portraitBadges', v);
    badgeStyle.disabled = !v;
  });
  badges.dataset.viewOption = 'portraitBadges';
  const badgeStyle = select(common, 'Class symbol artwork', [
    ['roleDots', 'Role icons + weight dots (white outline)'], ['roleDotsSolid', 'Role icons + weight dots (solid blue)'], ['precisionLine', 'Role icons + weight dots (precision outlines)'], ['legacyPolish', 'Role icons + weight dots (original polished)'], ['flatDots', 'Role icons + weight dots (flat)'], ['words', 'Plain class labels'], ['databank', 'Galactic databank glyphs'], ['tactical', 'Tactical map symbols'], ['remastered', 'Remastered silhouettes'], ['classic', 'Classic monochrome symbols']
  ], viewOptions.portraitBadgeStyle, v => {
    setViewOption('portraitBadgeStyle', v);
    if (key.open) drawKey();
  });
  badgeStyle.dataset.viewOption = 'portraitBadgeStyle';
  badgeStyle.disabled = !viewOptions.portraitBadges;
  const key = el('details', 'portrait-key'), body = el('div');
  key.append(el('summary', '', 'Class symbol key'), body);
  function drawKey() {
    const words = viewOptions.portraitBadgeStyle === 'words';
    const dots = ['roleDots','roleDotsSolid','precisionLine','legacyPolish','flatDots'].includes(viewOptions.portraitBadgeStyle);
    const tactical = dots || words || ['databank','tactical'].includes(viewOptions.portraitBadgeStyle);
    body.replaceChildren(el('p','us-help',dots
      ? 'The picture is the role: footprints for infantry, a shield for a tank, a crate for transport. Dots along the bottom show weight: 1 light, 2 medium, 3 heavy, 4 super-heavy. No dots means role only.'
      : words
      ? 'Read the class on the portrait. L = light, M = medium, H = heavy, SH = super-heavy. No letter means no weight is given. Small portraits shorten long names.'
      : tactical
      ? 'The center glyph is the role. Count the lit cells below it: one for light, two for medium, three for heavy, four for super-heavy. No blocks means no weight is specified.'
      : 'This earlier artwork identifies broad classes. Choose Galactic databank glyphs or Tactical map symbols to distinguish specialist roles and weights.'));
    const groups = new Map();
    for (const id of Object.keys(tactical ? symbols : insignia)) {
      const {role,label} = symbols[id], section = roles[role][1];
      if (!groups.has(section)) {
        const list = el('ul'); groups.set(section,list); body.append(el('h4','',section),list);
      }
      const row = el('li'), glyph = badgeGlyph(body.ownerDocument, id);
      glyph.setAttribute('aria-hidden','true'); row.append(glyph,tactical ? label : insignia[id][0]); groups.get(section).append(row);
    }
    body.dataset.style = viewOptions.portraitBadgeStyle;
  }
  key.addEventListener('toggle', () => { if (key.open && body.dataset.style !== viewOptions.portraitBadgeStyle) drawKey(); });
  common.append(key);
  const { pages } = categories(panel, 'Interface', Object.values(layoutModes));
  for (const [mode, name] of Object.entries(layoutModes)) {
    const page = pages[name],
      layout = readLayout(mode),
      controls = {};
    page.classList.add('us-columns');
    const fields = group(page, `${name} interface`),
      updateHudEditor = hudLayoutSettings(page, mode, game),
      panels = group(page, 'Panels and artwork');
    if (mode === 'galaxy') {
      const scene = group(page, 'Galactic Conquest map');
      const look = select(scene, 'Galaxy appearance', [
        ['cinematic', 'Cinematic · 3D spiral'], ['authored', 'Original (game or mod)']
      ], viewOptions.galaxyLook, value => { setViewOption('galaxyLook', value); syncPlanetControls(); });
      look.dataset.viewOption = 'galaxyLook';
      const mapPortraits = check(scene, 'Use rendered unit portraits on the galaxy map', viewOptions.galaxyUnitPortraits, v => setViewOption('galaxyUnitPortraits', v));
      mapPortraits.dataset.viewOption = 'galaxyUnitPortraits';
      const annotations = select(scene, 'Map overlays', [
        ['clean', 'Clean · details on selection'], ['full', 'Full · game or mod']
      ], viewOptions.galaxyAnnotations, v => setViewOption('galaxyAnnotations', v));
      annotations.dataset.viewOption = 'galaxyAnnotations';
      const nightLabels = ['Near black', 'Natural', 'Lifted', 'Bright'];
      const finishControl = (key,label,format) => {
        const input = stepped(scene,label,viewChoices(key),viewOptions[key],value => setViewOption(key,value),format);
        input.dataset.viewOption = key;
        return input;
      };
      const night = finishControl('planetNightFill','Planet shadow brightness',v => nightLabels[viewChoices('planetNightFill').indexOf(v)]);
      const limb = finishControl('planetLimb','Atmospheric edge light',percent);
      function syncPlanetControls() { night.disabled = limb.disabled = viewOptions.galaxyLook !== 'cinematic'; }
      syncPlanetControls();
      scene.append(el('p', 'us-help', 'One three-dimensional galaxy for every campaign. Stars, glowing dust and dark lanes are rendered at your display resolution. Planets, fleets and routes belong to the active campaign.'));
      const planet = group(page, 'Planet view'),
        view = select(
          planet,
          'Planet view',
          [
            ['surface', 'Surface command'],
            ['organizer', 'Original fleet organizer']
          ],
          viewOptions.planetView,
          value => setViewOption('planetView', value)
        );
      view.dataset.viewOption = 'planetView';
      const ground = select(planet, 'Ground placement display', [
        ['tablet', 'Circular holotable · fleets only'], ['rectangular', 'Rectangular tablet · fleets only'], ['terrain', 'Terrain and planet details']
      ], viewOptions.groundDisplay, value => setViewOption('groundDisplay', value));
      ground.dataset.viewOption = 'groundDisplay';
      const print = select(planet, 'New hologram maps', [
        ['relief', 'Terrain relief · faster'], ['photo', 'Terrain photograph · includes scenery']
      ], viewOptions.surveyPrint, value => setViewOption('surveyPrint', value));
      print.dataset.viewOption = 'surveyPrint';
      const portraits = select(planet, 'Roster portraits', [
        ['prepared', 'Saved renders · game icons for missing images'], ['live', 'Also render missing portraits during play']
      ], viewOptions.rosterPortraits, v => setViewOption('rosterPortraits', v));
      portraits.dataset.viewOption = 'rosterPortraits';
      const glass = select(planet, 'Roster pad finish', [['auto','Liquid Glass (follow device transparency)'],['liquid','Liquid Glass (always)'],['static','Static glass']], viewOptions.rosterGlass, v => setViewOption('rosterGlass', v));
      glass.dataset.viewOption = 'rosterGlass';
      planet.append(
        el(
          'p',
          'us-help',
          'Surface command opens the planet’s battlefield with fleet boxes, garrisons and placement. Original fleet organizer keeps the mounted game’s planet overview and production controls; foreign worlds keep their intelligence view. Either way, zoom out to return to the galaxy.'
        )
      );
    }
    panels.append(el('p', 'us-help', 'Dock the panels you use. They appear when the active mod has something to show.'));
    fields.append(el('p', 'us-help', 'Use the same layout across mods. Available orders, units and abilities come from the active mod.'));
    page.dataset.layoutMode = mode;
    const library = itemLibrary(page, mode, game, layout);
    function apply() {
      const shared = layout.presentation === 'shared';
      for (const [key, input] of Object.entries(controls)) if (key !== 'presentation') input.disabled = !shared;
      updateHudEditor();
      library.update();
    }
    const labels = {
      presentation: 'Presentation',
      composition: 'Deck layout',
      dock: 'Command dock',
      radar: 'Minimap position',
      strip: 'Selection and production',
      spacing: 'Button spacing',
      artwork: 'Command artwork',
      cardSize: 'Card size',
      ...widgetLabels(mode),
      priority: 'Command priority'
    };
    for (const key of layoutFieldKeys(mode)) {
      const parent = ['presentation', 'composition', 'dock', 'radar', 'strip', 'spacing'].includes(key) ? fields : panels;
      controls[key] = select(parent, labels[key], layoutChoices(mode, key), layout[key], value => {
        layout[key] = value;
        saveLayoutField(mode, key, value);
        const deck = (game.ui?.bar || game.ui)?.commandDeck;
        if (deck?.mode === mode) {
          deck.apply(layout);
          deck.bar.nativeHudLayout?.refresh();
        }
        apply();
      });
      controls[key].dataset.layoutField = key;
    }
    action(
      fields,
      `Restore ${name} layout`,
      () => {
        library.reset();
        for (const [key, input] of Object.entries(controls)) {
          const defaultValue = layoutChoices(mode, key)[0][0];
          if (input.value === defaultValue) continue;
          input.value = defaultValue;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      },
      'us-secondary'
    );
    apply();
  }
}
