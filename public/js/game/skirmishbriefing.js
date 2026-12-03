import { iconUrl } from '../icons.js';
import { operationSetup, element, action, field } from './operationsetup.js';
import { skirmishSummary } from './skirmishsummary.js';
import { dynamicTitle, isDynamic, resizeDynamic } from './dynamicmap.js';
import { battlefieldAtlas } from './operationatlas.js';
import { soloLibrary } from './solooperationlibrary.js';
import { sidebarTabs } from './universalsidebartabs.js';
import { skirmishBattlefront } from './skirmishbattlefront.js';
import { gateApplies } from './signal-gate.js';
import { extractApplies } from './capture-extract.js';
import { shieldbreakerLand } from './shieldbreaker.js';
import { practiceRosters } from './practice-range.js';
import { supportApplies } from './tactical-support.js';
import { skirmishTeams } from './skirmishteams.js';
import { travelDraft, applyTravel } from './skirmishtravel.js';
import { readDetachment } from './tacticalroster.js';
import { activeLanguage } from '../language.js';
import { expansion } from '../edition.js';
import { convoyEligible } from './convoy-run.js';
import { loadContent } from '../content.js';
import { unitCompare } from './unitcompare.js';
import { missionBuilder } from './holdout-mission.js';
import { CHALLENGE_EXT, challengeCompatibility, downloadChallenge, makeChallenge, readChallenge } from './battle-challenges.js';

import { warGamePicker } from './war-game-picker.js';
import { canOfferWarGame } from './war-game-rules.js';

export function showSkirmishBriefing(model, { factions, cancel, start, editor, profiles }) {
  const { st, official, customMaps, teamsUsed, remember } = model;
  let battle,
    atlas,
    catalog = [];
  const invalidNumbers = new Set();
  const numberIssue = () =>
    invalidNumbers.size ? `Enter a non-negative whole number for ${[...invalidNumbers].join(' and ').toLowerCase()}.` : '';
  const close = () => {
    remember();
    teams.dispose();
    atlas.close();
    ui.root.remove();
  };
  const ui = operationSetup({
    title: 'Skirmish Battles',
    library: 'Battlefields',
    profiles,
    back: () => {
      close();
      cancel();
    },
    launch: () => {
      const setup = model.setup();
      if (!ui.go.disabled && setup && setup.mapFile === battle?.file && ui.root.isConnected) {
        if (convoy.checked && convoyAvailable(setup)) setup.convoyRun = true;
        else if (scout.checked && convoyAvailable(setup)) setup.scoutCounters = true;
        else if (drill.checked && drillAvailable(setup)) setup.fighterDrill = true;
        else if (relay.checked && convoyAvailable(setup)) setup.spaceRelays = true;
        else if (race.checked && convoyAvailable(setup)) setup.shipyardRace = true;
        else if (practice.checked && convoyAvailable(setup)) setup.practiceRange = { a: practiceA.value, b: practiceB.value, distance: practiceDistance.value };
        else if (style !== 'native' && convoyAvailable(setup)) setup.commanderStyle = style;
        if (shield.checked && shieldAvailable(setup)) setup.shieldbreaker = true;
        else if (extract.checked && extractAvailable(setup)) setup.captureExtract = true;
        else if (gate.checked && gateAvailable(setup)) setup.signalGate = true;
        if (defender.checked && gateAvailable(setup) && !setup.shieldbreaker && !setup.captureExtract) setup.defenderPlan = true;
        if (doctrine.checked && doctrineAvailable(setup) && !setup.shieldbreaker && !setup.captureExtract && !setup.signalGate &&
            !setup.convoyRun && !setup.scoutCounters && !setup.fighterDrill && !setup.spaceRelays && !setup.shipyardRace && !setup.practiceRange)
          setup.tacticalDoctrine = true;
        for (const [key, mode, input] of support) {
          if (input.checked && supportAvailable(setup, mode)) setup[key] = true;
        }
        launchReady(setup);
      }
    }
  });
  async function launchReady(setup) {
    ui.root.inert = true;
    try {
      await Promise.all((setup.skirmishRosters || []).map(ref=>readDetachment(ref,setup.mode,activeLanguage)));
    } catch (e) {
      ui.root.inert = ui.root.hidden = false;
      ui.status.textContent = e.message;
      ui.go.focus();
      return;
    }
    close();
    start(setup);
  }
  ui.detail.remove();
  const summary = skirmishSummary(ui, model);
  const { current, selection } = ui.operation;
  let validDraft = applyTravel(model, selection?.draft, current, factions);
  const bfRules = skirmishBattlefront(model);
  const compare = unitCompare();
  const warGames = warGamePicker(launchReady);
  const convoy = element('input');
  convoy.type = 'checkbox';
  const convoyField = element('label', 'op-check');
  convoyField.hidden = true;
  convoyField.append(convoy, document.createTextNode('Convoy Run · Rebels escort, Empire intercepts (no saves)'));
  const scout = element('input');
  scout.type = 'checkbox';
  const scoutField = element('label', 'op-check');
  scoutField.hidden = true;
  scoutField.append(scout, document.createTextNode('Scouting AI · counters sighted bombers (no saves)'));
  const drill = element('input');
  drill.type = 'checkbox';
  const drillField = element('label', 'op-check');
  drillField.hidden = true;
  drillField.append(drill, document.createTextNode('Fighter Screen drill · protect a Rebel cruiser (no saves)'));
  const relay = element('input');
  relay.type = 'checkbox';
  const relayField = element('label', 'op-check');
  relayField.hidden = true;
  relayField.append(relay, 'Space Relay Control · hold two of three relays (no saves)');
  const practice = element('input'), practiceBox = element('div'), practiceLabel = element('label', 'op-check');
  practice.type = 'checkbox';
  practiceLabel.append(practice, 'Tactical practice range · one unit per side');
  const list = (text, entries = []) => {
    const pick = element('select'), label = element('label');
    pick.setAttribute('aria-label', text);
    for (const entry of entries) pick.add(new Option(entry, entry));
    label.append(text + ' ', pick);
    return [pick, label];
  };
  const [practiceA, practiceALabel] = list('Side 1 unit'), [practiceB, practiceBLabel] = list('Side 2 unit'),
    [practiceDistance, practiceDistanceLabel] = list('Starting distance', ['close', 'long']);
  practiceBox.append(practiceLabel, practiceALabel, practiceBLabel, practiceDistanceLabel);
  const race = element('input'), raceField = element('label', 'op-check');
  race.type = 'checkbox';
  raceField.append(race, 'Shipyard Race · build a capital ship and hold the jump beacon (no saves)');
  const toggles = [convoy, scout, drill, relay, practice, race];
  for (const toggle of toggles) toggle.onchange = () => {
    if (toggle.checked) for (const other of toggles) if (other !== toggle) other.checked = false;
  };
  const extract = element('input'), extractField = element('label', 'op-check');
  extract.type = 'checkbox';
  extractField.append(extract, 'Capture & Extract · return the data core with infantry (no saves)');
  const extractAvailable = setup => expansion() && extractApplies(setup, current === 'stock' && battle?.source === 'stock');
  const supportAvailable = (setup, mode) => expansion() && supportApplies(setup, current === 'stock' && battle?.source === 'stock', mode);
  const support = [
    ['pointDefense', 'space', 'Point-defense escorts · screen capital ships from incoming missiles'],
    ['carrierRecovery', 'space', 'Carrier recovery · return damaged squadrons to their carrier'],
    ['sensorDecoys', 'space', 'Sensor decoys · lure one idle enemy fighter squadron'],
    ['fieldEngineers', 'land', 'Field engineers · infantry can patch nearby damaged armor once']
  ].map(([key, mode, title]) => {
    const input = element('input'), row = element('label', 'op-check');
    input.type = 'checkbox';
    row.append(input, title);
    return [key, mode, input, row];
  });
  const doctrine = element('input'), doctrineField = element('label', 'op-check');
  doctrine.type = 'checkbox';
  doctrineField.append(doctrine, 'Tactical choices · optional field orders (no saves)');
  const doctrineAvailable = setup => !!setup && (convoyAvailable(setup) || gateAvailable(setup));
  const shield = element('input'), shieldField = element('label', 'op-check');
  shield.type = 'checkbox';
  shieldField.append(shield, 'Shieldbreaker · land assault followed by a timed orbital attack');
  const shieldAvailable = s => expansion() && shieldbreakerLand(s, current === 'stock' && battle?.source === 'stock');
  const defender = element('input'), defenderField = element('label','op-check');
  defender.type = 'checkbox';
  defenderField.append(defender, 'Defender deployment · position opening companies before combat');
  const gate = element('input');
  gate.type = 'checkbox';
  const gateField = element('label', 'op-check');
  gateField.hidden = true;
  gateField.append(gate, document.createTextNode('Signal Gate · a Kuat capture point controls an armor shortcut'));
  const gateAvailable = setup => expansion() && gateApplies(setup, current === 'stock' && battle?.source === 'stock');
  const convoyAvailable = setup => !!setup && convoyEligible(setup, { stock: current === 'stock' && battle?.source === 'stock', foc: expansion() });
  const drillAvailable = setup => {
    if (!convoyAvailable(setup)) return false;
    const p = setup.players.find(p => p.human);
    return (p.skirmishFaction || setup.teamFactions[p.team])?.toUpperCase() === 'REBEL';
  };
  const challengeBox = element('details', 'us-disclosure');
  const challengeHeading = element('summary');
  challengeHeading.textContent = 'Battle challenges';
  const challengeStatus = element('p', 'op-origin');
  challengeStatus.setAttribute('role', 'status');
  const picker = element('input');
  picker.type = 'file';
  picker.accept = CHALLENGE_EXT;
  picker.setAttribute('aria-label', 'Open battle challenge file');
  let imported = null;
  const validChallengeMaps = () => [...official.space, ...customMaps.space, ...(battle?.domain === 'space' && battle.file ? [battle.file] : [])];
  let style = 'native';
  const personality = field('Commander personality', [['native','Authored AI'], ['raider','Raider · seize resource points'], ['fortress','Fortress · hold near its station']], style, v => { style = v; });
  const mission = missionBuilder({ setup: () => ui.go.disabled ? null : model.setup(), eligible: draft => convoyAvailable(draft) && draft.preBuilt !== false, mount: loadContent, maps: validChallengeMaps, factions, selected: () => battle, start: launchReady });
  const startCard = action('Start imported challenge', async () => {
    if (!imported || !ui.root.isConnected || ui.root.inert) return;
    const issue = challengeCompatibility(imported, await loadContent(), validChallengeMaps(), factions, battle);
    if (issue) { challengeStatus.textContent = issue; return; }
    launchReady(imported.setup);
  });
  startCard.disabled = true;
  const exportCard = action('Download battle challenge', async () => {
    const setup = model.setup();
    const card = !ui.go.disabled && !convoy.checked && !scout.checked && !drill.checked && !relay.checked && style === 'native' && makeChallenge(setup, await loadContent());
    if (!card) { challengeStatus.textContent = 'Choose a ready two-team space skirmish with native factions and standard rules.'; return; }
    downloadChallenge(card);
    challengeStatus.textContent = 'Challenge downloaded. Only map, rosters, rules, and requirements are included.';
  });
  picker.onchange = async () => {
    imported = null;
    startCard.disabled = true;
    const file = picker.files?.[0];
    if (!file) return;
    try {
      const card = await readChallenge(file);
      if (picker.files?.[0] !== file) return;
      const content = await loadContent();
      if (picker.files?.[0] !== file || !ui.root.isConnected) return;
      const issue = challengeCompatibility(card, content, validChallengeMaps(), factions, battle);
      if (issue) throw Error(issue);
      imported = card;
      const { mapFile, teamFactions, players } = card.setup;
      challengeStatus.textContent = `${mapFile} · ${teamFactions.join(' vs ')} · ${players.length} seats. Ready to start.`;
      startCard.disabled = false;
    } catch (error) {
      if (picker.files?.[0] === file && ui.root.isConnected) challengeStatus.textContent = error.message;
    }
  };
  challengeBox.append(challengeHeading, exportCard, picker, startCard, challengeStatus);
  ui.operation.travel = () => travelDraft(model);
  ui.operation.beforeTravel = () => {
    if (!numberIssue()) return true;
    showTab(2);
    settings.querySelector('[aria-invalid="true"]')?.focus();
    return false;
  };
  function showTab(i) {
    teams.dismiss();
    tabs.select(i);
    if (i === 1) teams.enter();
  }
  const tabs = sidebarTabs('skirmish', 'Skirmish setup', ['Battlefield', 'Teams', 'Settings'], showTab);
  const [fields, forces, settings] = tabs.panels;
  fields.classList.add('op-battlefields');
  fields.append(ui.list.parentElement);
  ui.body.append(tabs.bar, ...tabs.panels);
  const dynamic = action(
    'Choose generated space map',
    () => {
      const file = resizeDynamic('medium');
      atlas.selectGenerated({ file, domain: 'space', title: dynamicTitle(file), mod: catalog.find(p => p.id === current)?.name });
    },
    'op-generated'
  );
  if (model.dynamic.length) ui.tools.append(dynamic);
  function validate() {
    compare.update(st.mode, st.teamFactions.filter(Boolean));
    convoyField.hidden = !convoyAvailable(model.setup());
    scoutField.hidden = convoyField.hidden;
    relayField.hidden = convoyField.hidden;
    if (relayField.hidden) relay.checked = false;
    personality.hidden = convoyField.hidden;
    mission.hidden = convoyField.hidden;
    if (personality.hidden) { style = 'native'; personality.querySelector('select').value = style; }
    gateField.hidden = !gateAvailable(model.setup());
    if (gateField.hidden) gate.checked = false;
    const setup = model.setup();
    warGames.update(canOfferWarGame(setup, { stock: current === 'stock' && battle?.source === 'stock', foc: expansion() }) ? setup.mode : null);
    doctrineField.hidden = !doctrineAvailable(setup);
    if (doctrineField.hidden) doctrine.checked = false;
    shieldField.hidden = !shieldAvailable(setup);
    if (shieldField.hidden) shield.checked = false;
    defenderField.hidden = !gateAvailable(setup);
    if (defenderField.hidden) defender.checked = false;
    extractField.hidden = !extractAvailable(setup);
    if (extractField.hidden) extract.checked = false;
    raceField.hidden = !convoyAvailable(setup) || setup?.preBuilt === false;
    if (raceField.hidden) race.checked = false;
    practiceBox.hidden = !convoyAvailable(setup);
    if (practiceBox.hidden) practice.checked = false;
    else for (const [i, pick] of [practiceA, practiceB].entries()) {
      const p = setup.players[i], side = (p.skirmishFaction || setup.teamFactions[p.team]).toUpperCase();
      if (side === pick.dataset.faction) continue;
      pick.dataset.faction = side;
      pick.replaceChildren(...practiceRosters[side].map(type => new Option(type.replace(/_/g, ' '), type)));
    }
    for (const [, mode, input, row] of support) {
      row.hidden = !supportAvailable(model.setup(), mode);
      if (row.hidden) input.checked = false;
    }
    drillField.hidden = !drillAvailable(model.setup());
    if (convoyField.hidden) { convoy.checked = false; scout.checked = false; }
    if (drillField.hidden) drill.checked = false;
    bfRules.update(battle?.domain === 'land' && !!battle.file && model.slots.some(s => s.kind === 'you' && s.team >= 0));
    const count = teamsUsed().length,
      supported = count >= 2 && (count === 2 || isDynamic(battle?.file));
    const rosterIssue = battle?.file && model.rosterError();
    ui.go.disabled = !catalog.length || !battle?.file || !supported || !validDraft || !!rosterIssue || !!numberIssue();
    edit.disabled = !catalog.length || !battle?.file || !supported || !!rosterIssue || !!numberIssue();
    summary.show(
      battle,
      catalog.find(p => p.id === current)
    );
    ui.status.textContent = numberIssue()
      ? numberIssue()
      : !validDraft
        ? 'The transferred roster is unavailable. Review both teams before starting.'
        : rosterIssue
          ? rosterIssue
          : battle?.loading
            ? 'Reading battlefield…'
            : count > 2 && !isDynamic(battle?.file)
              ? 'Three or more teams need a generated space map. Choose one in Battlefield or move players onto two teams.'
              : !battle?.file
                ? ''
                : !supported
                  ? 'Add an opponent in Teams.'
                  : [...new Set(model.slots.filter(s=>s.kind!=='closed' && s.team>=0 && !model.isNativeSeat(s)).map(s=>{
                      const ref=model.sourceOf(s),p=model.profileOf(s),note=p?.availability?.[ref.faction]?.[battle.domain+'Note'];
                      return note ? `${p.commanders[ref.faction].family}: ${note}` : null;
                    }).filter(Boolean))].join(' · ');
  }
  async function advanced() {
    if (ui.operation.beforeTravel() === false) return;
    ui.root.inert = true;
    try {
      const ok = await editor({
        start: launchReady,
        cancel: () => {
          ui.root.hidden = false;
          settingsView();
          atlas.refresh();
          edit.focus();
        }
      });
      if (ok) ui.root.hidden = true;
      else ui.status.textContent = 'The original staging dialog is unavailable.';
    } catch {
      ui.status.textContent = 'The original staging dialog is unavailable.';
    } finally {
      ui.root.inert = false;
    }
  }
  const edit = action('Players & options', advanced);
  function settingsView() {
    settings.replaceChildren();
    invalidNumbers.clear();
    for (const [key, title, art] of [
      ['credits', 'Starting credits', 'i_icon_credit.tga'],
      ['popCap', 'Unit cap', 'i_icon_planet_pop.tga']
    ]) {
      const label = element('label', 'op-field op-quantity'),
        caption = element('span', 'op-quantity-label'),
        input = element('input'),
        src = iconUrl(art);
      if (src) {
        const icon = element('img');
        icon.src = src;
        icon.alt = '';
        caption.append(icon);
      }
      caption.append(title);
      Object.assign(input, { type: 'number', inputMode: 'numeric', min: '0', step: '1', required: true, value: st[key] });
      input.setAttribute('aria-label', title);
      input.oninput = () => {
        const n = input.valueAsNumber,
          ok = input.validity.valid && Number.isSafeInteger(n) && n >= 0;
        input.setAttribute('aria-invalid', String(!ok));
        if (ok) {
          st[key] = n;
          invalidNumbers.delete(title);
        } else invalidNumbers.add(title);
        validate();
      };
      label.append(caption, input);
      if (key === 'popCap') {
        const hint = element('small', 'op-number-hint', '0 uses the faction default.');
        hint.id = 'op-unit-cap-hint';
        input.setAttribute('aria-describedby', hint.id);
        label.append(hint);
      }
      settings.append(label);
    }
    for (const [key, title] of [
      ['fog', 'Fog of war'],
      ['preBuilt', 'Pre-built bases']
    ]) {
      const label = element('label', 'op-check'),
        check = element('input');
      check.type = 'checkbox';
      check.checked = st[key];
      check.onchange = () => {
        st[key] = check.checked;
      };
      label.append(check, document.createTextNode(title));
      settings.append(label);
    }
    settings.append(warGames.root, convoyField, scoutField, drillField, relayField, practiceBox, raceField, gateField, extractField, shieldField, defenderField, doctrineField, ...support.map(s => s[3]), personality, bfRules.root, compare.root, challengeBox, mission, edit);
  }
  settingsView();
  const teams = skirmishTeams(forces, model, {
    ui,
    profiles: () => catalog,
    advanced,
    change: () => {
      validDraft = true;
      validate();
    }
  });
  document.body.append(ui.root);
  atlas = battlefieldAtlas(ui, {
    onPlanet: () => showTab(0),
    files: { space: [...official.space, ...customMaps.space], land: [...official.land, ...customMaps.land] },
    initialDomain: st.mode,
    change: info => {
      battle = info;
      // Keep the authored map and seat assignments even if this combination
      // cannot start. A third team is never silently merged or moved to space.
      if (battle.file) model.selectPlanet(battle, true);
      teams.render();
      validate();
    }
  });
  soloLibrary()
    .then(data => {
      if (!ui.root.isConnected) return;
      catalog = data.profiles;
      model.configureRosters(catalog, current);
      teams.render();
      validate();
      if (selection?.draft?.pick || !validDraft) showTab(1);
    })
    .catch(() => {}); // The atlas displays the catalog error and disables Start.
  ui.focus();
  return true;
}
