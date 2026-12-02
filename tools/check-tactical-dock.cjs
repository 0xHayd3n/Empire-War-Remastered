// Exercise the default tactical layout in a disposable mounted match; no game assets are copied.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const mode = process.argv.slice(2).find(s => !s.startsWith('--')) || 'land';
const profile = process.env.UI_TEST_BATTLE || 'stock';
const checkTools = process.argv.includes('--tools');
const battleLineSmoke = process.argv.includes('--battle-line-smoke');
const battleLine = battleLineSmoke || process.argv.includes('--battle-line');
const landProduction = process.argv.includes('--land-production');
const quickOnly = process.argv.includes('--quick-tools-only');
const pausePlanOnly = process.argv.includes('--pause-plan-only');
const diamondHudOnly = process.argv.includes('--diamond-hud-only');
assert(['land', 'space'].includes(mode), 'Pass land or space');
assert(!landProduction || (battleLine && mode === 'land' && profile === 'stock'), '--land-production requires stock land --battle-line');
// The docked pause plan is a space Battle line control; the scenario switches layouts itself,
// so it needs neither --battle-line nor a land run.
assert(!pausePlanOnly || mode === 'space', '--pause-plan-only requires space');
assert(!pausePlanOnly || !quickOnly, 'Run --pause-plan-only and --quick-tools-only separately');
// This path owns its layout switches and runs without --battle-line.
assert(!diamondHudOnly || (!quickOnly && !pausePlanOnly), 'Run --diamond-hud-only on its own');
// Tactical commands that the battle-line dock presents as map controls. A mod profile may
// not mount one; the baseline rect decides which are required.
const mapControlIds = ['b_play_pause_t', 'b_fast_forward_t', 'b_camera_t', 'b_droid_help_tactical', 'b_story_arc_t', 'b_option_t', 'b_retreat'];
// Battle line splits the same live command nodes: play/pause and speed stay in the map
// strip. Retreat and menu sit in the corner bank; the advisor and objectives
// use their shared presentations. Keep native actions parked for authored restore.
const mapStripIds = ['b_play_pause_t', 'b_fast_forward_t'];
const cornerControlIds = ['b_camera_t', 'b_retreat', 'b_option_t'];
// Battle line quick tools are split across three hosts: the centered rail keeps only the
// battle camera picker, the map strip carries the layer and objective pickers (plus land's
// native foliage switch) in front of play/pause and speed, and the utility bank carries
// space's waypoint picker. Which host owns a key is fixed, not mode-dependent.
const quickToolHosts = { camera: 'center', layers: 'map', objectives: 'map', foliage: 'map', waypoints: 'utility' };
const quickToolKeys = {
  land: { center: ['camera'], map: ['layers', 'objectives', 'foliage'], utility: [] },
  space: { center: ['camera'], map: ['layers', 'objectives'], utility: ['waypoints'] }
};

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    // The deeper comparisons deliberately start from the authored/Compact fixture.
    // The launch smoke starts with untouched layout prefs to catch a wrong default.
    if (!battleLineSmoke) await page.addInitScript(mode => {
      if (location.pathname === '/play.html')
        localStorage.setItem(`swr-ui-layout-v1-${mode}`, JSON.stringify({ presentation: 'original', composition: 'stacked' }));
    }, mode);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(45000);
    if (process.argv.includes('--checkout')) await require('./use-checkout-universal.cjs').useCheckout(page, { fiber: true });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
    const f = page.frameLocator('#game'),
      settings = f.getByRole('dialog', { name: 'Settings', exact: true }),
      tab = name => settings.getByRole('tab', { name, exact: true }),
      back = () => settings.getByRole('button', { name: 'Back', exact: true }).click();
    if (mode === 'land') {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await tab('Gameplay').click();
      await require('./gameplay-test-fields.cjs').topic(settings, 'battlefront');
      await settings.getByLabel('Battlefront mode (land battles)').uncheck();
      await back();
    }
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    await f.locator('.op-setup').getByRole('searchbox').fill(`Kuat ${mode}`);
    await f.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${profile}"]`).first().click();
    await f.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click();
    const radar = f.locator('#cmdbar > #minimap'),
      pause = f.locator('#cmdbar [data-component="B_PLAY_PAUSE_T"]'),
      dock = f.locator('#cmdbar[data-tactical-dock]'),
      frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await radar.waitFor({ timeout: 150000 });
    await Promise.all([page, f].map(scope => scope.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 150000 })))
      .catch(error => {
        if (errors.length) throw new Error(`The battle briefing did not clear: ${errors.join('; ')}`, { cause: error });
        throw error;
      });
    await frame.waitForFunction(() => window.game?.world?.units?.length && !game.cine?.on && !game.controlsLocked, null, {
      timeout: 150000
    });
    const evidence = mkdtempSync(join(tmpdir(), `tactical-dock-${mode}-${profile}-`));
    console.log('Evidence:', evidence);
    const settle = () => frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    async function pauseBattle() {
      if (!(await frame.evaluate(() => game.paused))) await pause.click();
      assert(await frame.evaluate(() => game.paused));
    }
    // The authored top-center pause control is the same live player pause. Battle line moves
    // play/pause into its map strip, so the duplicate resume must be out of the way only there.
    // Probe visibility rather than a mechanism: `hidden` and CSS hiding both count.
    const pauseUiProbe = () =>
      frame.evaluate(() => {
        const n = document.querySelector('.game-pause-ui > .game-pause-play'),
          button = n,
          cs = n && getComputedStyle(n),
          r = n?.getBoundingClientRect();
        return {
          present: !!n,
          hidden: n?.hidden ?? null,
          display: cs?.display ?? '',
          visibility: cs?.visibility ?? '',
          opacity: cs?.opacity ?? '',
          rects: n ? n.getClientRects().length : 0,
          label: button?.getAttribute('aria-label') || '',
          visible:
            !!n &&
            !n.hidden &&
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            cs.opacity !== '0' &&
            !!n.getClientRects().length &&
            !!r?.width &&
            !!r?.height
        };
      });
    const pauseUiLoose = ({ present, hidden, display, rects }) => !present || hidden || display === 'none' || rects === 0;
    async function expectPauseUi(want, label) {
      await frame
        .waitForFunction(
          want => {
            const n = document.querySelector('.game-pause-ui > .game-pause-play'),
              cs = n && getComputedStyle(n);
            const visible =
              !!n && !n.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0' && !!n.getClientRects().length;
            return visible === want;
          },
          want,
          { timeout: 5000 }
        )
        .catch(() => {});
      const p = await pauseUiProbe();
      assert(p.present, `The mounted paused view exists for ${label}`);
      if (want) {
        assert(!pauseUiLoose(p), `Top-center play/pause is restored for ${label}: ${JSON.stringify(p)}`);
        assert.equal(p.visible, true, `Top-center play/pause is visible for ${label}: ${JSON.stringify(p)}`);
        assert(/resume/i.test(p.label), `The restored top-center control offers Resume for ${label}: ${p.label}`);
      } else assert(!p.visible, `Battle line hides the duplicate top-center resume: ${JSON.stringify(p)}`);
      return p;
    }
    async function layoutField(label, from, to) {
      await f.locator('#cmdbar [data-component="B_OPTION_T"]').click();
      await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
      await tab('Gameplay').click();
      await tab('UI Layout').click();
      await tab(mode === 'land' ? 'Land' : 'Space').click();
      const field = settings.getByRole('combobox', { name: label, exact: true });
      // A focused scenario may not know the stored starting value; checks keep pinning it.
      if (from != null) assert.equal(await field.inputValue(), from);
      await field.selectOption(to);
      await back();
      await f.locator('[data-id="IDC_GAME_OPTIONS_RESUME"]:visible').click();
      await pauseBattle();
      await settle();
    }
    // Battle line roster geometry: the selected hslot grows into a rectangular frame around
    // the native portrait, keeps the art inside the card, marks the class in the lower foreground
    // and shows a faction crest plus a health rail spanning the card.
    const rosterProbe = () =>
      frame.evaluate(() => {
        const mm = document.getElementById('minimap').getBoundingClientRect().height,
          out = { mm, visible: [] };
        for (const s of game.ui.bar.slots) {
          const it = s.item,
            el = s.el,
            r = el.getBoundingClientRect(),
            cs = getComputedStyle(el);
          if (!it || it.build || !it.unit || !el.classList.contains('on') || cs.display === 'none' || !r.width) continue;
          const ic = el.querySelector('.ic'),
            before = getComputedStyle(el, '::before'),
            after = ic ? getComputedStyle(ic, '::after') : null,
            portrait = ic?.querySelector('.surface-portrait') || null,
            pr = portrait?.getBoundingClientRect(),
            ics = ic?.getBoundingClientRect(),
            mark = el.querySelector(':scope > .deck-unit-class'),
            mr = mark?.getBoundingClientRect(),
            mcs = mark ? getComputedStyle(mark) : null,
            crest = ic?.querySelector(':scope > .deck-unit-crest'),
            cr = crest?.getBoundingClientRect(),
            inline = el.querySelector('.hbar.hp'),
            rail =
              inline ||
              [...document.querySelectorAll('#cmdbar .hbar.hp')].find(n => {
                const b = n.getBoundingClientRect();
                return b.width > 0 && b.left >= r.left - 2 && b.right <= r.right + 2 && Math.abs(b.bottom - r.bottom) < 8;
              }),
            rb = rail && rail.getBoundingClientRect(),
            fill = rail && rail.firstElementChild,
            units = it.group || [it.unit];
          out.visible.push({
            id: it.unit.id,
            group: !!it.group,
            width: r.width,
            height: r.height,
            top: r.top,
            left: r.left,
            right: r.right,
            bottom: r.bottom,
            clip: ic ? getComputedStyle(ic).clipPath : 'none',
            // The render box must not exceed the card: a bust scale above 1 crops the portrait.
            art: pr
              ? {
                  width: pr.width,
                  height: pr.height,
                  inside: pr.top >= r.top - 1 && pr.bottom <= r.bottom + 1 && pr.height <= r.height + 1
                }
              : after && after.content !== 'none'
                ? {
                    width: Number.parseFloat(after.width),
                    height: Number.parseFloat(after.height),
                    inside: Number.parseFloat(after.height) <= r.height + 1
                  }
                : null,
            classMark:
              mark && mr && mcs
                ? {
                    width: mr.width,
                    height: mr.height,
                    center: mr.left + mr.width / 2,
                    top: mr.top,
                    bottom: mr.bottom,
                    z: mcs.zIndex,
                    visible: mcs.display !== 'none' && mcs.visibility !== 'hidden' && mr.width > 0 && mr.height > 0,
                    afterArt: !ic || !!(ic.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING)
                  }
                : null,
            crest:
              crest && cr
                ? {
                    hasArt: crest.classList.contains('has-art'),
                    source: crest.dataset.crestSource,
                    mask: getComputedStyle(crest).maskImage,
                    oversized: Number.parseFloat(getComputedStyle(crest).maskSize) > 100,
                    width: cr.width,
                    height: cr.height,
                    inside:
                      !!ics && cr.left >= ics.left - 1 && cr.right <= ics.right + 1 && cr.top >= ics.top - 1 && cr.bottom <= ics.bottom + 1
                  }
                : null,
            beforeContent: before.content,
            beforeClip: before.clipPath,
            beforeWidth: Number.parseFloat(before.width),
            mask: cs.getPropertyValue('--roster-class-mask').trim(),
            faction: cs.getPropertyValue('--roster-faction').trim(),
            rail: rb && rb.width ? { width: rb.width, height: rb.height, left: rb.left, right: rb.right, bottom: rb.bottom } : null,
            health: units.reduce((n, u) => n + (u.dead ? 0 : Math.max(0, Math.min(1, u.healthFrac || 0))), 0) / units.length,
            fill: fill && rb && rb.width ? fill.getBoundingClientRect().width / rb.width : null,
            input: el.hasAttribute('data-roster-input'),
            role: el.getAttribute('role'),
            label: el.getAttribute('aria-label')
          });
        }
        return out;
      });
    // Resolve the painted colour of an SVG stroke. currentColor comes back as rgb().
    const whiteStroke = value => {
      const m = /rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(value || '');
      return !!m && Math.min(+m[1], +m[2], +m[3]) >= 200;
    };
    const sameSlot = (handle, id) =>
      frame.evaluate(([n, id]) => game.ui.bar.slots.some(s => s.el === n && s.item?.unit?.id === id), [handle, id]);
    // Contextual selection summary in the Commands deck. It is copy and a portrait
    // painted from the mounted selection model, so the expectation is computed from
    // that same model rather than from a fixture label.
    const selectionProbe = () =>
      frame.evaluate(async () => {
        const panel = document.querySelector('#cmdbar .shared-command-deck .deck-selection-profile'),
          portrait = panel?.querySelector('.deck-selection-portrait'),
          stats = panel?.querySelector('.deck-selection-stats'),
          box = panel?.getBoundingClientRect(),
          sel = game.ui.selection.filter(u => !u.dead && u.type),
          lead = sel[0],
          values = sel.map(u => u.healthFrac).filter(Number.isFinite),
          pct = f => `${Math.round(100 * Math.min(1, Math.max(0, f)))}%`;
        const { db } = await import('/js/gamedata.js');
        const { portraitClassLabel } = await import('/js/game/portraitbadge.js');
        return {
          count: document.querySelectorAll('#cmdbar .shared-command-deck .deck-selection-profile').length,
          present: !!panel,
          portrait: !!portrait,
          stats: !!stats,
          hidden: panel?.hidden,
          visible: !!box?.width && !!box?.height,
          kind: panel?.dataset.selection,
          text: panel?.textContent.replace(/\s+/g, ' ').trim() || '',
          portraitHidden: portrait?.hidden,
          art: portrait?.dataset.artSource || '',
          expected: !lead
            ? null
            : sel.length === 1
              ? {
                  name: db.t(lead.type.str('Text_ID')) || lead.type.name.replaceAll('_', ' '),
                  role: portraitClassLabel(lead.type),
                  health: Number.isFinite(lead.healthFrac) ? pct(lead.healthFrac) : '',
                  shield: !lead.isSquad && lead.maxShield > 0 ? pct(lead.shieldBarDown ? 0 : lead.shield / lead.maxShield) : ''
                }
              : {
                  count: sel.length,
                  avg: values.length ? pct(values.reduce((sum, f) => sum + f, 0) / values.length) : ''
                }
        };
      });
    async function checkSelectionProfile() {
      await frame.evaluate(() => {
        game.ui.select([]);
        game.ui.bar.refresh();
      });
      await settle();
      const empty = await selectionProbe();
      assert.equal(empty.count, 1, 'The Commands deck carries one contextual selection profile');
      assert(empty.present && empty.portrait && empty.stats, 'The profile exposes a portrait and stats');
      assert(empty.hidden === false && empty.visible, 'The profile is shown while the battle line is composed');
      assert.equal(empty.kind, 'empty', 'The profile reports an empty selection');
      assert(empty.text.includes('No unit selected'), `Empty profile names the empty state: ${empty.text}`);
      assert.equal(empty.portraitHidden, true, 'The empty profile hides its portrait');
      assert(!/\d+%/.test(empty.text), `The empty profile states no health: ${empty.text}`);
      // One real unit: name, class, health and (when the type has one) shield percent.
      await frame.evaluate(id => {
        const u = (game.world.squads || game.world.units).find(x => x.id === id);
        if (u) game.ui.select([u]);
        game.ui.bar.refresh();
      }, unit);
      await settle();
      const one = await selectionProbe();
      assert.equal(one.kind, 'unit', 'One selected unit reports as a single unit');
      assert.equal(one.hidden, false, 'A live selection keeps the profile shown');
      assert.equal(one.portraitHidden, false, 'The single-unit profile shows its portrait');
      assert(one.art && one.art !== 'empty', `The portrait is populated by the mounted selection: ${one.art}`);
      assert(one.text.includes(one.expected.name), `Profile names ${one.expected.name}: ${one.text}`);
      if (one.expected.role) assert(one.text.includes(one.expected.role), `Profile shows class ${one.expected.role}: ${one.text}`);
      assert(one.text.includes(one.expected.health), `Profile shows live health ${one.expected.health}: ${one.text}`);
      if (one.expected.shield)
        assert(one.text.includes(one.expected.shield), `Profile shows the shield share ${one.expected.shield}: ${one.text}`);
      // Weapon range is informational copy in the profile, not a toggle in the quick hosts. The
      // note is a focusable span whose tooltip carries the same numbers the profile computes.
      const range = await frame.evaluate(() => {
        const note = document.querySelector('#cmdbar .deck-selection-profile .deck-range-note'),
          tip = note?.querySelector('.deck-range-tip'),
          r = note?.getBoundingClientRect(),
          lead = game.ui.selection.filter(u => !u.dead && u.type)[0],
          space = game.ui.bar.commandDeck?.mode === 'space',
          actors = (lead?.members || lead?.fighters || [lead]).filter(u => u && !u.dead),
          max = Math.round(
            Math.max(
              0,
              ...actors.map(u =>
                Math.max(
                  u.maxRange || u.range || 0,
                  ...(space ? (u.hardpoints || []).filter(h => h.isWeapon && h.alive).map(h => h.range || 0) : [])
                )
              )
            )
          ),
          min = Math.round(actors[0]?.type?.num('Targeting_Min_Attack_Distance', 0) || 0);
        return {
          notes: document.querySelectorAll('#cmdbar .deck-selection-profile .deck-range-note').length,
          tag: note?.tagName.toLowerCase() || '',
          role: note?.getAttribute('role') || '',
          tab: note?.tabIndex ?? null,
          shown: !!r?.width && !!r?.height && note?.hidden === false && getComputedStyle(note).display !== 'none',
          described: note?.getAttribute('aria-describedby') || '',
          tipId: tip?.id || '',
          tipDisplay: tip ? getComputedStyle(tip).display : '',
          // A button would let the note issue an order; the note is read-only copy.
          button: !!note?.closest('button') || note?.getAttribute('role') === 'button',
          text: note?.textContent.replace(/\s+/g, ' ').trim() || '',
          expected: max > 0 ? `Maximum weapon range: ${max}${min > 0 ? ` · Minimum: ${min}` : ''}` : '',
          expectedMax: max
        };
      });
      assert.equal(range.notes, 1, 'The profile carries one weapon range note');
      assert.equal(range.tag, 'span', `The range note is an informational span: ${range.tag}`);
      assert.equal(range.button, false, 'The range note is not a button');
      assert.equal(range.tab, 0, 'The range note is keyboard focusable');
      if (range.expectedMax > 0) {
        assert(range.shown, 'A unit with weapons shows its range note');
        assert(range.text.includes('Range'), `The range note keeps its label: ${range.text}`);
        assert(range.described && range.described === range.tipId, 'The range note points at its tooltip');
        assert.equal(range.tipDisplay, 'none', 'The range tooltip waits for hover or focus');
        await frame.evaluate(() => document.querySelector('#cmdbar .deck-selection-profile .deck-range-note')?.focus());
        await settle();
        const focused = await frame.evaluate(() => {
          const note = document.querySelector('#cmdbar .deck-selection-profile .deck-range-note'),
            tip = note?.querySelector('.deck-range-tip');
          return {
            active: document.activeElement === note,
            tip: tip?.textContent.replace(/\s+/g, ' ').trim() || '',
            shown: tip ? getComputedStyle(tip).display !== 'none' : false
          };
        });
        assert(focused.active, 'The range note takes keyboard focus');
        assert(focused.shown, 'Focusing the range note reveals its tooltip');
        assert.equal(focused.tip, range.expected, `The tooltip carries the live range: ${focused.tip}`);
        await frame.evaluate(() => document.querySelector('#cmdbar .deck-selection-profile .deck-range-note')?.blur());
      } else assert.equal(range.shown, false, 'A unit without weapons hides the range note');
    }
    // Fleet stances are an existing space panel: the deck hosts the mounted node and
    // its live buttons, and follows the panel's own availability. Land mounts none.
    // The banks carry no prose: the stance title/line and any readout stay out of the deck.
    const stanceProbe = () =>
      frame.evaluate(() => {
        const panel = game.ui.fleetStances,
          node = panel?.node || null,
          host = document.querySelector('#cmdbar .deck-stance-host'),
          buttons = node ? [...node.querySelectorAll('button')] : [],
          shown = n => !!n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden';
        return {
          hosts: document.querySelectorAll('#cmdbar .deck-stance-host').length,
          hostInDeck: !!host?.closest('.shared-command-deck'),
          children: host ? host.childElementCount : 0,
          hosted: !!node && !!host?.contains(node),
          label: node?.getAttribute('aria-label') || '',
          buttons: buttons.map(b => b.textContent.trim()),
          live: !!panel && buttons.every((b, i) => b === panel.buttons[i]),
          hasOwner: !!panel,
          hidden: node?.hidden ?? null,
          available: panel ? panel.read().available : null,
          prose: node
            ? [...node.querySelectorAll(':scope > strong, :scope > small')].filter(n => shown(n) && n.textContent.trim()).length
            : 0,
          readout: [...document.querySelectorAll('#cmdbar .deck-stance-readout')]
            .filter(n => shown(n) && n.textContent.trim())
            .map(n => n.textContent.trim())
        };
      });
    async function checkFleetStances() {
      const before = await stanceProbe();
      assert.equal(before.hosts, 1, 'The Commands deck reserves one stance host');
      assert(before.hostInDeck, 'The stance host sits inside the shared Commands deck');
      if (!before.hasOwner) {
        assert.equal(before.children, 0, 'A profile without Fleet stances leaves the host empty');
        assert.equal(await dock.locator('.deck-stance-host button').count(), 0, 'No stance is invented without an owner');
        return;
      }
      assert(before.hosted, 'The deck hosts the mounted Fleet stances panel');
      assert.equal(before.label, 'Fleet stances', 'The hosted panel keeps its accessible name');
      assert.deepEqual(before.buttons, ['Hold position', 'Stay with flagship', 'Screen fleet'], 'No stance is invented');
      assert(before.live, 'The hosted stance buttons remain the mounted controls');
      assert.equal(before.hidden, !before.available, 'The stance host follows the panel availability');
      assert.equal(before.prose, 0, 'The stance bank carries no title or line prose');
      assert.deepEqual(before.readout, [], 'No stance prose sits under the command banks');
      // Availability belongs to the panel: a blocked placement hides it in place.
      const toggled = await frame.evaluate(() => {
        const panel = game.ui.fleetStances,
          prior = game.ui.placing;
        try {
          game.ui.placing = {};
          panel.update();
          const blocked = panel.node.hidden;
          game.ui.placing = prior;
          panel.update();
          return { blocked, shown: !panel.node.hidden, available: panel.read().available };
        } finally {
          game.ui.placing = prior;
        }
      });
      assert(toggled.blocked, 'An unavailable space selection hides Fleet stances');
      assert.equal(toggled.shown, toggled.available, 'Restored availability returns the stance host');
      await settle();
      const after = await stanceProbe();
      assert(after.hosted && after.hosts === 1, 'The stance panel stays hosted through an availability change');
      assert.equal(after.hidden, !after.available, 'The stance host still follows the panel');
      assert.deepEqual(after.readout, [], 'Restored availability adds no stance prose under the banks');
    }
    async function checkLandStances() {
      const land = await stanceProbe();
      assert.equal(land.children, 0, 'Land leaves the stance host empty');
      assert.equal(await dock.locator('.deck-stance-host button').count(), 0, 'Land adds no artificial stances');
      assert.equal(land.available, null, 'Land has no Fleet stances owner');
      assert(!/Hold position|Stay with flagship|Screen fleet/.test(land.label), 'Land names no Fleet stance');
      assert.deepEqual(land.readout, [], 'Land adds no stance prose under the banks');
    }
    // Guard and Stop stay the mounted Orders: presented together as position orders,
    // still the same live nodes with the same keyboard and click routes.
    const mountedOrders = () =>
      frame.evaluate(() =>
        ['C_BUTTON04', 'C_BUTTON05'].filter(
          id => !!game.ui.bar.rect(id.toLowerCase()) && !!game.ui.bar.root.querySelector(`[data-component="${id}"]`)
        )
      );
    async function checkPositionOrders() {
      const group = dock.locator('.shared-command-deck .deck-position-orders');
      assert.equal(await group.count(), 1, 'The Commands deck presents one position-order group');
      assert.equal(await group.getAttribute('role'), 'group', 'Position orders keep their group role');
      const ids = await group.evaluate(g => [...g.querySelectorAll('[data-component]')].map(n => n.dataset.component).sort());
      const expected = await mountedOrders();
      if (mode === 'land' && profile === 'stock')
        assert.deepEqual(expected, ['C_BUTTON04', 'C_BUTTON05'], 'Stock land mounts Guard and Stop');
      assert.deepEqual(ids, expected.sort(), `Position orders hold the mounted Guard and Stop: ${ids.join(', ')}`);
      if (!ids.length) return;
      const guard = ids.includes('C_BUTTON05') ? group.locator('[data-component="C_BUTTON05"]') : null,
        stop = ids.includes('C_BUTTON04') ? group.locator('[data-component="C_BUTTON04"]') : null;
      const live = await frame.evaluate(
        ([g, s]) => (!g || game.ui.bar.orderButtons[5] === g) && (!s || game.ui.bar.orderButtons[4] === s),
        [guard ? await guard.elementHandle() : null, stop ? await stop.elementHandle() : null]
      );
      assert(live, 'Position orders remain the mounted order buttons');
      const opener = dock.locator('.deck-position-toggle');
      const picker = dock.locator('.deck-position-picker');
      assert.equal(await opener.locator('.deck-order-glyph').count(), 1);
      assert(!(await picker.evaluate(n => n.open)), 'Position orders start closed');
      if (guard) assert(!(await guard.isVisible()));
      await opener.press('Enter');
      assert(await picker.evaluate(n => n.open), 'One icon opens the position picker');
      assert.equal(await frame.evaluate(() => game.ui.armed), null, 'Opening choices does not arm an order');
      await opener.press('Escape');
      assert(!(await picker.evaluate(n => n.open)), 'Escape closes the picker');
      assert(await opener.evaluate(n => document.activeElement === n), 'Escape returns focus to the opener');
      await opener.press('Enter');
      for (const [locator, label] of [
        [guard, 'Guard'],
        [stop, 'Stop']
      ]) {
        if (!locator) continue;
        assert.equal(await locator.getAttribute('role'), 'button', `${label} keeps its button role`);
        assert.equal(await locator.getAttribute('tabindex'), '0', `${label} stays keyboard reachable`);
        assert(await locator.isVisible(), `${label} is visible in the battle line`);
        assert(await locator.evaluate(n => !!(n.getAttribute('aria-label') || n.dataset.deckLabel)), `${label} keeps an accessible name`);
        assert(await locator.locator('.deck-order-glyph').isVisible(), `${label} paints an icon`);
      }
      // Guard: the second activation cancels, exactly as in the compact deck.
      if (guard) {
        await guard.press('Enter');
        assert.equal(await frame.evaluate(() => game.ui.armed), 'guard', 'Guard arms through the live control');
        assert(!(await picker.evaluate(n => n.open)), 'Selecting an order closes the picker');
        await opener.press('Enter');
        await guard.press('Enter');
        assert(await frame.evaluate(() => !game.ui.armed), 'Guard cancels through the live control');
      }
      // Stop: intercept the route; no order reaches the paused battle.
      if (stop) {
        await frame.evaluate(() => {
          window.__dockStop = { calls: 0, own: Object.hasOwn(game.ui, 'stop'), original: game.ui.stop };
          game.ui.stop = () => window.__dockStop.calls++;
        });
        try {
          if (!(await picker.evaluate(n => n.open))) await opener.press('Enter');
          await stop.press('Enter');
          assert.equal(await frame.evaluate(() => window.__dockStop.calls), 1, 'Stop reaches the live ui.stop route');
        } finally {
          await frame.evaluate(() => {
            const p = window.__dockStop;
            if (!p) return;
            if (p.own) game.ui.stop = p.original;
            else delete game.ui.stop;
            delete window.__dockStop;
          });
        }
      }
    }
    const camera = () =>
      frame.evaluate(mode => {
        const p = mode === 'land' ? game.view : game.ui.r.rig;
        return [p.x, p.y];
      }, mode);
    async function centerMap(x, y) {
      const rect = await radar.boundingBox();
      await page.mouse.click(rect.x + x * rect.width, rect.y + y * rect.height);
      await settle();
      return camera();
    }
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    async function clickPair() {
      const a = await centerMap(0.32, 0.36),
        b = await centerMap(0.72, 0.65);
      assert(distance(a, b) > 10, `The minimap did not recenter: ${a} → ${b}`);
      return [a, b];
    }
    await pauseBattle();
    if (battleLineSmoke) {
      const initial = dock.and(f.locator('#cmdbar[data-battle-line][data-diamond-radar]'));
      assert(await initial.isVisible(), 'A fresh launch opens the Battle Line HUD without changing any layout settings');
      await expectPauseUi(false, 'fresh Battle Line HUD');
      await page.mouse.move(640, 420);
      await page.screenshot({ path: join(evidence, 'battle-line-default.png') });
      await layoutField('Deck layout', 'battleline', 'stacked');
      await layoutField('Presentation', 'shared', 'original');
    }
    assert.equal(await dock.count(), 0, 'The authored HUD is available when chosen');
    // The authored HUD keeps its top-center resume while paused; Battle line must not.
    await expectPauseUi(true, 'original HUD');
    // Remember the authored homes so a later restore can prove it moved the same live nodes.
    await frame.evaluate(() => {
      const bar = game.ui.bar,
        home = n => (n?.parentNode instanceof Element ? n.parentNode : null);
      window.__dockHomes = { planet: home(bar.tPlanet), tech: home(bar.tTech), credits: home(bar.tCredits), population: home(bar.tPop) };
      window.__dockNodes = { planet: bar.tPlanet, tech: bar.tTech, credits: bar.tCredits, population: bar.tPop };
    });
    const native = await radar.elementHandle(),
      authoredBox = await radar.boundingBox(),
      authored = await clickPair();
    await page.screenshot({ path: join(evidence, 'authored.png') });
    // Capture which tactical commands this profile actually mounts before docking moves them.
    const expectedMapIds = await frame.evaluate(ids => {
      const bar = game.ui.bar;
      return ids.filter(id => !!bar.rect(id) && !!bar.root.querySelector(`[data-component="${id.toUpperCase()}"]`));
    }, mapControlIds);
    assert(expectedMapIds.length > 0 || profile !== 'stock', 'Expected mounted tactical map controls in the stock HUD');
    if (mode === 'land' && profile === 'stock')
      assert(mapControlIds.filter(id => id !== 'b_retreat').every(id => expectedMapIds.includes(id)), 'Stock tactical HUD mounts its core map controls');
    const tool = mode === 'space' ? f.getByLabel('Hardpoint priority') : f.getByLabel('Ground route preview');
    const toolSelector = mode === 'space' ? '.space-hardpoint-priority select' : '.land-route-preview input';
    const drawer = dock.locator('.deck-battle-tools');
    const drawerSummary = drawer.locator(':scope > summary');
    const authoredTool = checkTools ? await tool.elementHandle() : null;
    const sameTool = () => authoredTool.evaluate((n, sel) => n === document.querySelector(sel), toolSelector);
    let priority;
    // Battle tools stay owned by their one section in both compositions: Battle line hides
    // the summary while Compact deck restores its title and original position.
    const toolsProbe = () =>
      frame.evaluate(() => {
        const panel = document.querySelector('#cmdbar .deck-battle-tools'),
          summary = panel?.querySelector(':scope > summary'),
          body = panel?.querySelector(':scope > .deck-battle-tools-body'),
          sr = summary?.getBoundingClientRect(),
          parent = panel?.parentElement || null;
        return {
          count: document.querySelectorAll('#cmdbar .deck-battle-tools').length,
          inDeck: !!panel?.closest('.shared-command-deck'),
          body: !!body,
          title: summary?.textContent.replace(/\s+/g, ' ').trim() || '',
          summaryVisible:
            !!sr &&
            sr.width > 0 &&
            sr.height > 0 &&
            getComputedStyle(summary).visibility !== 'hidden' &&
            summary.getClientRects().length > 0,
          parentClass: parent ? String(parent.className) : '',
          index: parent ? [...parent.children].indexOf(panel) : -1,
          open: panel?.open ?? null,
          hidden: panel?.hidden ?? null,
          visible: !!panel && panel.getClientRects().length > 0 && !panel.hidden
        };
      });
    // The Battle line reuses the shared deck as one details shell with its summary hidden
    // and the panel forced open; the optional Battle tools disclosure follows the same rule.
    // Compact restores both summaries. Tactical tools keeps its own summary in the body.
    const deckShellProbe = () =>
      frame.evaluate(() => {
        const deck = document.querySelector('#cmdbar .shared-command-deck'),
          summary = deck?.querySelector(':scope > summary'),
          tools = deck?.querySelector('.deck-battle-tools'),
          toolsSummary = tools?.querySelector(':scope > summary'),
          body = tools?.querySelector(':scope > .deck-battle-tools-body'),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b?.width && !!b?.height && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          tag: deck?.tagName.toLowerCase() || '',
          flat: deck?.hasAttribute('data-flat') ?? null,
          open: deck?.open ?? null,
          summaryText: summary?.textContent.trim() || '',
          summaryVisible: shown(summary),
          toolsOpen: tools?.open ?? null,
          toolsHidden: tools?.hidden ?? null,
          toolsVisible: shown(tools),
          toolsSummaryVisible: shown(toolsSummary),
          bodyVisible: shown(body)
        };
      });
    // Space Production is not a second Battle line summary: the live panel waits in an
    // inert parking slot while the queue cards carry progress. Compact restores the disclosure.
    const productionProbe = () =>
      frame.evaluate(() => {
        const host = document.querySelector('#cmdbar .deck-production-host'),
          node = document.querySelector('#cmdbar .space-production'),
          tools = node?.closest('.deck-battle-tools-body'),
          summary = node?.querySelector(':scope > summary'),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b?.width && !!b?.height && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          hosts: document.querySelectorAll('#cmdbar .deck-production-host').length,
          hostHidden: host?.hidden ?? null,
          hostShown: shown(host),
          node: !!node,
          inHost: !!host && !!node && host.contains(node),
          inTools: !!tools,
          nodeShown: shown(node),
          nodeHidden: node?.hidden ?? null,
          nodeOpen: node?.open ?? null,
          summaryShown: shown(summary),
          summaryText: summary?.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) || ''
        };
      });
    // Battle line keeps the old Battle tools panel only as an existence shell: it is hidden or
    // emptied while the quick tools rail presents the live controls, so assert the shells and
    // never a visible Tactical tools summary.
    async function checkToolReachability(label) {
      const p = await frame.evaluate(() => {
        const body = document.querySelector('#cmdbar .deck-battle-tools-body'),
          deck = document.querySelector('#cmdbar .shared-command-deck'),
          tools = document.querySelector('#cmdbar .deck-battle-tools'),
          desk = body?.querySelector('.tactical-desk'),
          deskSummary = desk?.querySelector(':scope > summary'),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b?.width && !!b?.height && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          deckOpen: deck?.open ?? null,
          deckSummaryVisible: shown(deck?.querySelector(':scope > summary')),
          toolsOpen: tools?.open ?? null,
          toolsVisible: shown(tools),
          toolsSummaryVisible: shown(tools?.querySelector(':scope > summary')),
          bodyVisible: shown(body),
          desk: !!desk,
          deskVisible: shown(desk),
          deskHidden: desk?.hidden ?? null,
          deskSummaryVisible: shown(deskSummary)
        };
      });
      assert.equal(p.deckOpen, true, `${label}: the Commands shell is forced open`);
      assert.equal(p.deckSummaryVisible, false, `${label}: the Commands summary is not a parent dropdown`);
      assert.equal(p.toolsSummaryVisible, false, `${label}: the Battle tools summary is not a parent dropdown`);
      if (p.toolsVisible) assert.equal(p.toolsOpen, true, `${label}: a shown Battle tools shell is forced open`);
      assert.equal(p.deskSummaryVisible, false, `${label}: no visible Tactical tools summary remains`);
      if (p.deskVisible) assert.equal(p.deskHidden, false, `${label}: a shown Tactical tools panel stays laid out`);
      return p;
    }
    // Battle line command banks: one wrapper holds two explicit CSS grids of square
    // controls. Utilities are 2x4; the existing Orders group becomes the 4x3 order bank.
    const bankProbe = () =>
      frame.evaluate(() => {
        const bank = document.querySelector('#cmdbar .deck-command-banks'),
          tracks = s => (s || 'none').trim().split(/\s+/).filter(Boolean).length,
          describe = node => {
            if (!node) return null;
            const cs = getComputedStyle(node),
              r = node.getBoundingClientRect();
            return {
              display: cs.display,
              columns: tracks(cs.gridTemplateColumns),
              rows: tracks(cs.gridTemplateRows),
              visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
              items: [...node.querySelectorAll('[data-utility-tile], :scope > [data-deck-action], :scope > details > summary')]
                .filter(n => n.getClientRects().length)
                .map(n => {
                  const b = n.getBoundingClientRect();
                  return {
                    tag: n.tagName.toLowerCase(),
                    label: (n.getAttribute('aria-label') || n.textContent).replace(/\s+/g, ' ').trim().slice(0, 40),
                    width: b.width,
                    height: b.height
                  };
                })
            };
          },
          utility = document.querySelector('#cmdbar .deck-command-banks .deck-utility-grid'),
          orders = document.querySelector('#cmdbar .deck-command-banks .deck-order-grid'),
          picker = utility?.querySelector('.deck-position-picker'),
          count = picker?.querySelector('.deck-choice-count'),
          cr = count?.getBoundingClientRect();
        return {
          banks: document.querySelectorAll('#cmdbar .deck-command-banks').length,
          wrappers: bank ? bank.querySelectorAll('.deck-bank-pair > .deck-bank').length : 0,
          grids: bank
            ? [...bank.querySelectorAll('.deck-bank-pair > .deck-bank > :is(.deck-order-grid, .deck-utility-grid)')].filter(
                n => getComputedStyle(n).display === 'grid'
              ).length
            : 0,
          utility: describe(utility),
          orders: describe(orders),
          orderGroup: orders ? { role: orders.getAttribute('role'), label: orders.getAttribute('aria-label') } : null,
          positionPicker: picker
            ? {
                inUtility: !!utility?.contains(picker),
                inOrders: !!orders?.contains(picker),
                toggles: picker.querySelectorAll(':scope > summary').length,
                choices: picker.querySelectorAll('.deck-position-orders > [data-deck-action]').length,
                count: count?.textContent.replace(/\s+/g, ' ').trim() || '',
                countVisible: !!cr && cr.width > 0 && cr.height > 0 && getComputedStyle(count).visibility !== 'hidden'
              }
            : null
        };
      });
    async function checkCommandBanks() {
      const banks = await bankProbe(),
        mounted = await mountedOrders();
      assert.equal(banks.banks, 1, 'The Battle line dock presents one command bank wrapper');
      assert.equal(banks.wrappers, 2, `The command bank pair holds two bank wrappers: ${banks.wrappers}`);
      assert.equal(banks.grids, 2, `Two bank wrappers each hold one CSS grid: ${banks.grids}`);
      for (const [name, grid, columns, rows] of [
        ['utility', banks.utility, 2, 4],
        ['order', banks.orders, 4, 3]
      ]) {
        assert(grid, `The command bank presents a ${name} grid`);
        assert.equal(grid.display, 'grid', `The ${name} bank is a CSS grid`);
        assert(grid.visible, `The ${name} bank is visible`);
        assert.equal(grid.columns, columns, `The ${name} bank uses ${columns} columns: ${grid.columns}`);
        assert.equal(grid.rows, rows, `The ${name} bank uses ${rows} rows: ${grid.rows}`);
        assert(grid.items.length > 0, `The ${name} bank holds visible controls`);
        for (const item of grid.items)
          assert(
            Math.abs(item.width - item.height) <= 1.5,
            `The ${name} bank control ${item.label} is square: ${item.width}x${item.height}`
          );
      }
      assert.deepEqual(banks.orderGroup, { role: 'group', label: 'Orders' }, 'The existing Orders group becomes the order bank');
      if (banks.positionPicker) {
        assert(banks.positionPicker.inUtility, 'Position orders move into the utility bank');
        assert.equal(banks.positionPicker.inOrders, false, 'Position orders leave the order bank');
        assert.equal(banks.positionPicker.toggles, 1, 'Position orders stay one details disclosure with one opener');
        assert.equal(banks.positionPicker.choices, mounted.length, `The picker holds the ${mounted.length} mounted position orders`);
      } else assert.equal(mounted.length, 0, 'Mounted position orders keep their one picker');
      if (mounted.length) {
        assert(banks.positionPicker.countVisible, `The position picker shows a visible choice count: ${banks.positionPicker.count}`);
        assert(
          banks.positionPicker.count.includes(String(mounted.length)),
          `The choice count reports its ${mounted.length} mounted choices: ${banks.positionPicker.count}`
        );
      }
      const tools = await toolsProbe();
      assert.equal(tools.count, 1, 'Battle line keeps one Battle tools section');
      assert(tools.inDeck && tools.body, 'Battle tools stay owned by the Commands deck');
      assert.equal(tools.summaryVisible, false, 'Battle line hides the Battle tools summary');
      // The old panel survives as an existence shell: hidden or emptied, with no visible
      // Tactical tools summary. The quick tools rail owns the live controls instead.
      assert.equal((await tacticalToolsProbe()).visibleSummaries, 0, 'Battle line shows no visible Tactical tools summary');
      // One details shell, not another dropdown: the outer Commands summary is hidden and
      // the deck is forced open, exactly like the docked Battle tools section.
      const shell = await deckShellProbe();
      assert.equal(shell.tag, 'details', 'Battle line reuses the shared deck details shell');
      assert.equal(shell.flat, true, 'Battle line uses the flat shell mode');
      assert.equal(shell.open, true, 'Battle line forces the Commands shell open');
      assert.equal(shell.summaryVisible, false, 'Battle line hides the outer Commands summary');
      if (tools.visible) {
        assert.equal(shell.toolsOpen, true, 'Battle line forces the Battle tools section open');
        assert.equal(shell.toolsHidden, false, 'Docked Battle tools stay laid out');
        assert.equal(shell.bodyVisible, true, 'Docked Battle tools are visible without a summary click');
        if (mode === 'space') await checkToolReachability('Battle line');
      }
      return banks;
    }
    // Battle line quick tools: each host is a labelled control surface. The centered rail has
    // only the battle camera picker; the map strip has the layer/objective pickers and land's
    // native foliage switch; the utility bank has space's waypoint picker. Every picker is a
    // keyboard button with an explicit flyout, and only one flyout opens at a time.
    const quickRail = () => dock.locator(':scope > .deck-quick-tools');
    const mapTools = () => dock.locator(':scope > .deck-map-controls .deck-map-tools');
    const utilityGrid = () => dock.locator('.deck-utility-grid');
    const quickHostFor = name => (name === 'center' ? quickRail() : name === 'map' ? mapTools() : utilityGrid());
    const quickTileControl = key =>
      quickHostFor(quickToolHosts[key]).locator(`button[data-quick-tool="${key}"], label[data-quick-tool="${key}"] > input`);
    const quickState = keys =>
      frame.evaluate(list => {
        const shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          },
          name = n => {
            const by = n.getAttribute('aria-labelledby'),
              label = n.closest('label') || (n.id ? document.querySelector(`label[for="${n.id}"]`) : null);
            return (
              (n.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() ||
              (by ? (document.getElementById(by)?.textContent || '').replace(/\s+/g, ' ').trim() : '') ||
              (label?.textContent || (n.matches('button') ? n.textContent : '') || '').replace(/\s+/g, ' ').trim()
            );
          };
        const hostOf = n =>
          n.closest('#cmdbar > .deck-quick-tools')
            ? 'center'
            : n.closest('.deck-map-tools')
              ? 'map'
              : n.closest('.deck-utility-grid')
                ? 'utility'
                : 'other';
        return list.map(key => {
          // The tile's own marker sits on a button, or on the label that wraps a native switch.
          const tile = [...document.querySelectorAll('#cmdbar [data-quick-tool]')].find(n => n.dataset.quickTool === key),
            control = tile?.matches('button, [role="button"]') ? tile : tile?.querySelector('input, button, [role="button"]'),
            flyout = document.getElementById(control?.getAttribute('aria-controls')),
            icon = tile?.querySelector('svg, .deck-quick-glyph, [class*="glyph"], [class*="icon"]'),
            ir = icon?.getBoundingClientRect(),
            r = tile?.getBoundingClientRect();
          return {
            key,
            host: tile ? hostOf(tile) : '',
            tile: !!tile,
            tag: control?.tagName.toLowerCase() || '',
            type: control?.getAttribute('type') || '',
            expanded: control?.getAttribute('aria-expanded') ?? null,
            name: (control && name(control)) || (tile && name(tile)) || '',
            text: (tile?.textContent || '').replace(/\s+/g, ' ').trim(),
            icon: !!icon,
            iconDrawn: !!ir && ir.width > 0 && ir.height > 0,
            width: r?.width || 0,
            height: r?.height || 0,
            visible: shown(tile),
            flyoutOpen: !!flyout && shown(flyout),
            controls: [...(flyout?.querySelectorAll('input, select, button, [role="button"], [role="slider"]') || [])]
              .filter(shown)
              .map(c => ({ tag: c.tagName.toLowerCase(), disabled: !!c.disabled, tab: c.tabIndex, name: name(c) }))
          };
        });
      }, keys);
    const openFlyouts = () =>
      frame.evaluate(
        () =>
          [...document.querySelectorAll('#cmdbar .deck-quick-flyout')].filter(n => {
            const b = n.getBoundingClientRect(),
              cs = getComputedStyle(n);
            return !!b.width && !!b.height && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          }).length
      );
    async function openQuickTile(key) {
      const control = await quickTileControl(key);
      assert(await control.evaluate(n => !!n), `Quick tile ${key} exposes a control`);
      assert(await control.evaluate(n => n.tagName !== 'INPUT'), `Quick tile ${key} is a keyboard picker`);
      await control.evaluate(n => n.focus());
      await control.press('Enter');
      await settle();
      return control;
    }
    const quickProbe = () =>
      frame.evaluate(() => {
        const rail = document.querySelector('#cmdbar > .deck-quick-tools'),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          rails: document.querySelectorAll('#cmdbar > .deck-quick-tools').length,
          standalone: !!rail && rail.parentElement?.id === 'cmdbar',
          isolated:
            !!rail &&
            !rail.closest('.shared-command-context') &&
            !rail.closest('.shared-command-deck') &&
            !rail.closest('.deck-battle-tools') &&
            !rail.closest('.deck-corner-controls') &&
            !rail.closest('.deck-map-controls'),
          visible: shown(rail),
          tiles: rail ? rail.querySelectorAll('.deck-quick-tile[data-quick-tool]').length : 0
        };
      });
    // The rail is standalone and centered immediately above the roster at both widths. Narrow
    // layout stacks the Tactical command above the rail instead of flush against the roster.
    async function checkQuickToolsGeometry(width) {
      if (!(await quickRail().count())) return null;
      const [quick, context] = await Promise.all([
        quickRail().boundingBox(),
        dock.locator(':scope > .shared-command-context').boundingBox()
      ]);
      assert(quick && quick.width > 0 && quick.height > 0, `The quick tools rail has a box at ${width}px`);
      assert(context && context.width > 0, `The roster command context has a box at ${width}px`);
      assert(quick.x >= -1 && quick.y >= -1 && quick.x + quick.width <= width + 1, `The quick rail stays on screen at ${width}px`);
      assert(
        quick.y + quick.height <= context.y + 1,
        `The quick rail sits immediately above the roster at ${width}px: ${Math.round(quick.y + quick.height)} vs ${Math.round(context.y)}`
      );
      assert(
        context.y - (quick.y + quick.height) <= 16,
        `The quick rail hugs the roster at ${width}px: gap ${Math.round(context.y - (quick.y + quick.height))}`
      );
      assert(
        Math.abs(quick.x + quick.width / 2 - (context.x + context.width / 2)) <= 1.5,
        `The quick rail is centered on the roster at ${width}px`
      );
      if (width <= 600) {
        const commands = await dock.locator(':scope > .shared-command-deck').boundingBox();
        assert(
          commands.y + commands.height <= quick.y + 1,
          `Narrow layout stacks the Tactical command above the quick rail: ${Math.round(commands.y + commands.height)} vs ${Math.round(quick.y)}`
        );
      }
      return quick;
    }
    async function checkQuickTools(width = 1280) {
      assert.equal(await quickRail().count(), 1, `Battle line presents one quick tools rail at ${width}px`);
      await quickRail()
        .waitFor({ state: 'visible', timeout: 12000 })
        .catch(() => {});
      const p = await quickProbe();
      assert(p.standalone && p.isolated, 'The quick tools rail is a standalone #cmdbar child');
      assert(
        p.visible,
        `The quick tools rail stays visible at rest at ${width}px: ${JSON.stringify(
          await frame.evaluate(() => {
            const d = game.ui.tacticalDesk;
            return {
              desk: !!d,
              mounted: !!d?.quick,
              available: d?.live(),
              menus: !!game.menus?.open,
              locked: game.controlsLocked,
              over: game.over,
              layout: game.ui.bar.commandDeck.layout
            };
          })
        )}`
      );
      // The centered rail is one camera picker; every other quick control moved to a host that
      // sits next to the thing it drives.
      const spec = quickToolKeys[mode];
      assert.equal(p.tiles, 1, `The centered rail carries only the battle camera picker: ${p.tiles}`);
      const [tile] = await quickState(spec.center);
      assert.equal(tile.host, 'center', `The battle camera tile sits in the centered rail: ${tile.host}`);
      assert(tile.tile && tile.visible, 'The battle camera tile is visible');
      assert(tile.icon && tile.iconDrawn, 'The battle camera tile paints an icon');
      assert.equal(tile.name, 'Battle camera', `The battle camera tile keeps its accessible label: ${tile.name}`);
      assert.equal(tile.tag, 'button', 'The battle camera tile is a keyboard picker');
      assert.equal(tile.expanded, 'false', 'The battle camera tile starts collapsed');
      const before = await camera(),
        armed = await frame.evaluate(() => game.ui.armed ?? null);
      assert.equal(await openFlyouts(), 0, 'No quick flyout is open at rest');
      await frame.evaluate(() => {
        window.__dockQuick = { calls: [], command: game.command };
        game.command = (...args) => window.__dockQuick.calls.push(args);
        window.__dockCine = { calls: 0, toggle: game.cine.toggle };
        game.cine.toggle = () => window.__dockCine.calls++;
      });
      try {
        const opener = await openQuickTile('camera');
        const opened = (await quickState(['camera']))[0];
        assert.equal(opened.expanded, 'true', 'Keyboard opens the battle camera picker');
        assert(opened.flyoutOpen, 'The battle camera picker shows its flyout');
        assert.equal(await openFlyouts(), 1, 'One keyboard picker opens one flyout');
        // The picker holds the original camera controls, not a second copy, plus the switch
        // that asks the native cinematic camera to take over.
        const native = await frame.evaluate(() => {
          const d = game.ui.tacticalDesk;
          return {
            hosted: !!d.camera.closest('.deck-quick-flyout'),
            buttons: [...d.camera.querySelectorAll('button')].map(b => b.textContent.trim())
          };
        });
        assert(native.hosted, 'The original camera controls live in the battle camera picker');
        for (const label of ['Save view 1', 'Go to view 1'])
          assert(native.buttons.includes(label), `The camera picker keeps ${label}: ${native.buttons.join(', ')}`);
        const flyout = quickRail().getByRole('group', { name: 'Battle camera' });
        const cine = flyout.getByRole('button', { name: 'Cinematic view' });
        assert.equal(await cine.count(), 1, 'The camera picker offers the cinematic view command');
        const go = flyout.getByRole('button', { name: 'Go to view 1' });
        assert(await go.isDisabled(), 'An unsaved camera bookmark is disabled');
        await cine.click();
        await settle();
        assert.equal(await frame.evaluate(() => window.__dockCine.calls), 1, 'Cinematic view toggles the native cinematic camera');
        assert.equal(await openFlyouts(), 0, 'The cinematic command closes its picker');
        await openQuickTile('camera');
        await flyout.getByRole('button', { name: 'Save view 1' }).click();
        assert(!(await go.isDisabled()), 'Saving a bookmark enables the original recall');
        await go.press('Escape');
        await settle();
        const closed = (await quickState(['camera']))[0];
        assert.equal(closed.expanded, 'false', 'Escape closes the battle camera picker');
        assert.equal(closed.flyoutOpen, false, 'Escape leaves no quick flyout open');
        assert.equal(await openFlyouts(), 0, 'No quick flyout survives Escape');
        assert(await opener.evaluate(n => n === document.activeElement), 'Escape restores focus to its opener');
        assert.deepEqual(await frame.evaluate(() => window.__dockQuick.calls), [], 'Quick tools issue no orders');
        assert.equal(await frame.evaluate(() => game.ui.armed ?? null), armed, 'Quick tools arm nothing');
        assert.deepEqual(await camera(), before, 'Quick tools do not pan the camera');
      } finally {
        await frame.evaluate(() => {
          const p = window.__dockQuick;
          if (p) {
            game.command = p.command;
            delete window.__dockQuick;
          }
          const c = window.__dockCine;
          if (c) {
            game.cine.toggle = c.toggle;
            delete window.__dockCine;
          }
        });
      }
    }
    // Battle line map tools: the live layer and objective pickers moved into the map strip in
    // front of play/pause and speed, and land's clear-foliage switch stays a direct native
    // checkbox. Space keeps its waypoint list in the utility bank instead.
    async function checkMapTools(width = 1280) {
      const spec = quickToolKeys[mode],
        p = await frame.evaluate(() => {
          const shown = n => {
              const b = n?.getBoundingClientRect(),
                cs = n && getComputedStyle(n);
              return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
            },
            root = document.querySelector('#cmdbar > .deck-map-controls'),
            order = [],
            walk = node => {
              for (const child of node.children)
                if (child.matches('.deck-map-tools')) walk(child);
                else if (child.dataset.quickTool) order.push(child.dataset.quickTool);
                else if (child.dataset.component) order.push(child.dataset.component.toLowerCase());
            };
          if (root) walk(root);
          return {
            tools: document.querySelectorAll('#cmdbar > .deck-map-controls .deck-map-tools').length,
            order,
            tiles: [...document.querySelectorAll('#cmdbar .deck-map-tools [data-quick-tool]')].filter(shown).map(n => n.dataset.quickTool)
          };
        });
      assert.equal(p.tools, 1, `Battle line presents one map tools group at ${width}px`);
      assert.deepEqual(
        p.tiles.slice().sort(),
        spec.map.slice().sort(),
        `Map tools present ${spec.map.join(', ')} on ${mode}: ${p.tiles.join(', ')}`
      );
      // The map tools lead the strip; play/pause and speed still follow in the same strip.
      assert.deepEqual(p.order.slice(0, spec.map.length), spec.map, `Map tools lead the strip: ${p.order.join(', ')}`);
      assert.deepEqual(
        p.order.slice(spec.map.length).sort(),
        expectedStrip().sort(),
        `Playback follows the map tools: ${p.order.join(', ')}`
      );
      for (const key of spec.map) {
        const [t] = await quickState([key]);
        assert.equal(t.host, 'map', `Map tool ${key} sits in the map strip: ${t.host}`);
        assert(t.tile && t.visible, `Map tool ${key} is visible`);
        assert(t.icon && t.iconDrawn, `Map tool ${key} paints an icon`);
        assert(t.name, `Map tool ${key} keeps an accessible label: ${t.text}`);
        if (key === 'foliage') {
          assert.equal(t.tag, 'input', 'The foliage switch is a native checkbox');
          assert.equal(t.type, 'checkbox', 'The foliage switch stays a checkbox');
          assert(t.expanded !== 'true', 'The foliage switch is not a disclosure');
        } else {
          assert.equal(t.tag, 'button', `Map picker ${key} is a keyboard picker`);
          assert.equal(t.expanded, 'false', `Map picker ${key} starts collapsed`);
        }
      }
      const natives = await frame.evaluate(() => {
        const d = game.ui.tacticalDesk,
          boxes = [...document.querySelectorAll('#cmdbar #deck-quick-layers input[type="checkbox"]')],
          hosted = n => !!n?.closest('.deck-quick-flyout');
        return {
          layers: boxes.length,
          live: boxes.every(b => b.isConnected),
          objectives: hosted(d.objectiveList),
          canopyHost: d.canopy?.closest('[data-quick-tool]')?.dataset.quickTool || ''
        };
      });
      assert(natives.layers >= 1 && natives.live, 'The original layer switches move into the layers picker');
      assert(natives.objectives, 'The original objective list moves into the objectives picker');
      if (mode === 'land') assert.equal(natives.canopyHost, 'foliage', 'The original foliage switch is the map tile');
      await openQuickTile('layers');
      const layersFlyout = mapTools().getByRole('group', { name: 'Minimap layers' }),
        boxes = layersFlyout.locator('input[type="checkbox"]');
      assert((await boxes.count()) >= 1, 'The layers picker keeps its live switches');
      const box = boxes.first(),
        was = await box.isChecked();
      await box.evaluate(n => n.focus());
      await box.press('Space');
      await settle();
      assert.equal(await box.isChecked(), !was, 'A layer switch toggles in place');
      assert.equal(
        await frame.evaluate(() => game.ui.tacticalDesk.layers.objectives),
        !was,
        'The layer switch drives the mounted layer state'
      );
      await box.press('Space');
      await settle();
      assert.equal(await box.isChecked(), was, 'The layer switch restores its original state');
      const objectivesOpener = await openQuickTile('objectives');
      const pair = await quickState(['layers', 'objectives']);
      assert.equal(pair[0].expanded, 'false', 'Opening the objectives picker closes the layers picker');
      assert.equal(pair[0].flyoutOpen, false, 'One map flyout opens at a time');
      assert.equal(pair[1].expanded, 'true', 'The objectives picker opens from the keyboard');
      assert.equal(await openFlyouts(), 1, 'Exactly one map flyout is visible');
      const objectivesFlyout = mapTools().getByRole('group', { name: 'Jump to objective' });
      assert((await objectivesFlyout.locator('button, p').count()) >= 1, 'The objectives picker lists live objectives or its empty note');
      assert(
        await frame.evaluate(() => !!game.ui.tacticalDesk.objectiveList.closest('.deck-quick-flyout')),
        'The objectives picker holds the original list'
      );
      await objectivesOpener.press('Escape');
      await settle();
      if (mode === 'land') {
        const control = await quickTileControl('foliage'),
          wasFoliage = await control.isChecked();
        await control.evaluate(n => n.focus());
        await control.press('Space');
        await settle();
        assert.equal(await control.isChecked(), !wasFoliage, 'The foliage switch toggles from the keyboard');
        assert.equal(
          await frame.evaluate(() => game.ui.tacticalDesk.canopy.checked),
          !wasFoliage,
          'The map tile is the one native foliage value'
        );
        assert.equal(await openFlyouts(), 0, 'The foliage switch opens no picker');
        await control.press('Space');
        await settle();
        assert.equal(await control.isChecked(), wasFoliage, 'The foliage switch restores its original state');
      } else {
        assert.equal(await utilityGrid().locator('button[data-quick-tool="waypoints"]').count(), 1, 'Space carries one waypoint picker');
        const opener = await openQuickTile('waypoints');
        assert.equal((await quickState(['waypoints']))[0].flyoutOpen, true, 'The waypoint picker opens from the utility bank');
        // The panel overlays the centered rail, which owns every flyout that is not the map's.
        const group = quickRail().getByRole('group', { name: 'Edit queued waypoints' });
        assert((await group.locator('li').count()) >= 1, 'The waypoint picker keeps its live list');
        assert(
          await frame.evaluate(() => !!game.ui.tacticalDesk.routeList.closest('.deck-quick-flyout')),
          'The waypoint picker holds the original list'
        );
        await opener.press('Escape');
        await settle();
        assert.equal(await openFlyouts(), 0, 'Escape stows the waypoint picker');
      }
      // Relocating the live controls dropped the old filter, pace, watchlist and range switches.
      const old = await frame.evaluate(() => {
        const desk = game.ui.tacticalDesk,
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          mounted: !!desk.quick,
          deskHidden: !shown(desk.node),
          keys: [...document.querySelectorAll('#cmdbar [data-quick-tool]')].map(n => n.dataset.quickTool).sort(),
          filter: shown(desk.filter),
          pace: !!desk.pace && shown(desk.pace),
          watch: !!desk.watches && shown(desk.watches),
          range: !!desk.showRange && shown(desk.showRange),
          summaries: [...document.querySelectorAll('#cmdbar summary')].filter(n => shown(n) && /tactical tools/i.test(n.textContent)).length
        };
      });
      assert(old.mounted, 'The tactical desk hands its controls to the quick hosts');
      assert(old.deskHidden, 'The relocated desk body is hidden while the quick hosts are live');
      assert.deepEqual(
        old.keys,
        [...spec.center, ...spec.map, ...spec.utility].sort(),
        `Quick hosts carry only the relocated tiles: ${old.keys.join(', ')}`
      );
      assert.equal(old.filter, false, 'No filter button survives in the quick hosts');
      assert.equal(old.pace, false, 'No formation pace select survives in the quick hosts');
      assert.equal(old.watch, false, 'No ability watchlist survives in the quick hosts');
      assert.equal(old.range, false, 'No weapon range switch survives in the quick hosts');
      assert.equal(old.summaries, 0, 'Battle line shows no Tactical tools summary in the quick hosts');
    }
    // A stationary right-mouse hold over empty ground turns the native move into a formation
    // pace. A quick press, drift past the stationary radius, or a modified release keeps the
    // native pace. Real Playwright presses prove the browser route; the intercepted command
    // shows the exact order each release would have sent.
    async function checkMovePaceHold() {
      assert.equal(mode, 'space', 'The held-move pace applies to the space battle line');
      await pauseBattle();
      const unitId = await frame.evaluate(() => {
        const { ui, world } = game,
          unit = (world.squads || world.units).find(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad));
        if (!unit) return null;
        ui.arm(null);
        ui.select([unit]);
        ui.bar.refresh();
        return unit.id;
      });
      assert(unitId != null, 'Expected a mobile ship for the held-move pace');
      await settle();
      // Defensively sample a point the native canvas owns, with no ship under it and real ground
      // behind it, so the press reaches the same route a player's right button would.
      const point = await frame.evaluate(() => {
        const ui = game.ui,
          canvas = ui.r.dom,
          rect = canvas.getBoundingClientRect();
        for (let y = 0.22; y <= 0.6; y += 0.04)
          for (let x = 0.34; x <= 0.74; x += 0.04) {
            const px = rect.left + rect.width * x,
              py = rect.top + rect.height * y;
            if (document.elementFromPoint(px, py) !== canvas) continue;
            if (ui.pick(px, py) || ui.contextShipAt(px, py)) continue;
            if (!ui.r.pickGround(px, py)) continue;
            return { x: px, y: py };
          }
        return null;
      });
      assert(point, 'The mounted space field exposes an empty ground point for a held move');
      const host = await page.locator('#game').boundingBox();
      assert(host && host.width > 0, 'The mounted game frame has a box');
      const x = host.x + point.x,
        y = host.y + point.y;
      await frame.evaluate(() => {
        window.__dockPace = { calls: [], command: game.command };
        game.command = (...args) => window.__dockPace.calls.push(args[0]);
      });
      const moves = calls => calls.filter(c => c?.c === 'move' && Array.isArray(c.u) && c.u.includes(unitId));
      const holdRelease = async (hold, { sampleAt = 0, drift = 0 } = {}) => {
        // A fresh right press must not pair with the previous one as a hazard double click,
        // which would set the native fast flag and never start the pace hold.
        await page.waitForTimeout(600);
        const start = await frame.evaluate(() => window.__dockPace.calls.length);
        await page.mouse.move(x, y);
        await page.mouse.down({ button: 'right' });
        let hintAt = '';
        if (drift) {
          await page.waitForTimeout(80);
          await page.mouse.move(x + drift, y, { steps: 4 });
          await page.waitForTimeout(60);
        }
        if (sampleAt) {
          await page.waitForTimeout(sampleAt);
          hintAt = await frame.evaluate(() => {
            const h = document.querySelector('.deck-pace-hint');
            return h && !h.hidden ? h.textContent.replace(/\s+/g, ' ').trim() : '';
          });
        }
        const left = hold - sampleAt - (drift ? 140 : 0);
        if (left > 0) await page.waitForTimeout(left);
        await page.mouse.up({ button: 'right' });
        await settle();
        return { calls: await frame.evaluate(n => window.__dockPace.calls.slice(n), start), hintAt };
      };
      try {
        // A quick press stays the plain native move: no pace property at all.
        const plain = await holdRelease(80);
        const plainMoves = moves(plain.calls);
        assert.equal(plainMoves.length, 1, `A quick press sends one move: ${JSON.stringify(plain.calls)}`);
        assert(!('formationPace' in plainMoves[0]), `A quick press keeps the native pace: ${JSON.stringify(plainMoves[0])}`);
        assert(!plain.calls.some(c => c && 'formationPace' in c), 'A quick press paces nothing else either');
        // Holding just over a second slows the formation to 75% and shows the pace hint.
        const slow = await holdRelease(1250, { sampleAt: 250 });
        const paced = moves(slow.calls);
        assert.equal(paced.length, 1, `A held press sends one move: ${JSON.stringify(slow.calls)}`);
        assert.equal(paced[0].formationPace, '75%', `A 1.2s held move slows to 75%: ${JSON.stringify(paced[0])}`);
        assert.equal(slow.hintAt, 'Normal speed', `The held move shows the native pace hint: ${slow.hintAt}`);
        // Two seconds or more slows the formation to 50%.
        const slower = await holdRelease(2250, { sampleAt: 2150 });
        const pacedSlow = moves(slower.calls);
        assert.equal(pacedSlow.length, 1, `A long hold sends one move: ${JSON.stringify(slower.calls)}`);
        assert.equal(pacedSlow[0].formationPace, '50%', `A 2.2s held move slows to 50%: ${JSON.stringify(pacedSlow[0])}`);
        assert.equal(slower.hintAt, '50% of slowest ship', `The long hold shows its pace hint: ${slower.hintAt}`);
        assert(
          await frame.evaluate(() => {
            const h = document.querySelector('.deck-pace-hint');
            return !h || h.hidden;
          }),
          'The pace hint hides when the button is released'
        );
        // Drifting past the stationary radius abandons the hold instead of pacing the move.
        const drift = await holdRelease(1250, { drift: 18, sampleAt: 400 });
        assert(!drift.calls.some(c => c && 'formationPace' in c), `A drifted press keeps the native pace: ${JSON.stringify(drift.calls)}`);
        assert.equal(drift.hintAt, '', 'A drifted press shows no pace hint');
      } finally {
        await page.mouse.up({ button: 'right' }).catch(() => {});
        await frame.evaluate(() => {
          if (!window.__dockPace) return;
          game.command = window.__dockPace.command;
          delete window.__dockPace;
        });
      }
    }
    // Tactical tools keeps one live panel. Battle line hides its summary and hands the live
    // controls to the quick rail; Compact restores the original disclosure in the drawer.
    const tacticalToolsProbe = () =>
      frame.evaluate(() => {
        const shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          },
          desks = [...document.querySelectorAll('#cmdbar .tactical-desk')],
          summaries = [...document.querySelectorAll('#cmdbar summary')].filter(n => shown(n) && /tactical tools/i.test(n.textContent));
        return {
          desks: desks.length,
          inTools: desks.filter(n => !!n.closest('.deck-battle-tools')).length,
          deskShown: desks.filter(shown).length,
          deskSummaryShown: desks.filter(n => shown(n.querySelector(':scope > summary'))).length,
          visibleSummaries: summaries.length,
          summaryText: summaries.map(n => n.textContent.replace(/\s+/g, ' ').trim())
        };
      });
    // Where the mounted battle tool landed: a quick rail tile or the old docked bank.
    const toolHost = () =>
      frame.evaluate(sel => {
        const node = document.querySelector(sel),
          tile = node?.closest('.deck-quick-tile'),
          control = tile?.querySelector('input, button, [role="button"]');
        return {
          mounted: !!node,
          quick: tile?.dataset.quickTool || '',
          utility: !!node?.closest('.deck-utility-grid'),
          toolsBody: !!node?.closest('.deck-battle-tools-body'),
          expanded: control?.getAttribute('aria-expanded') ?? null
        };
      }, toolSelector);
    const checkMap = async () => {
      assert(await native.evaluate(node => node === document.querySelector('#cmdbar > #minimap')), 'Same native canvas');
      const b = await radar.boundingBox();
      assert(Math.abs(b.width - authoredBox.width) < 1 && Math.abs(b.height - authoredBox.height) < 1, 'Same map size');
      const locations = await clickPair();
      // CSS pixel rounding is different at the two positions: allow 2% of the travel, not a changed world target.
      for (const [i, pos] of locations.entries())
        assert(distance(pos, authored[i]) <= Math.max(2, 0.02 * distance(...authored)), `Map point changed: ${pos} vs ${authored[i]}`);
    };
    // Map controls: the same live command nodes. Play/pause and speed stay in one labelled
    // strip above the map; camera, advisor, objectives and menu get their own top-left bank.
    const mapControls = dock.locator(':scope > .deck-map-controls'),
      mapPlayback = mapControls.locator(':scope > .deck-map-playback'),
      cornerControls = dock.locator(':scope > .deck-corner-controls');
    const expectedStrip = () => expectedMapIds.filter(id => mapStripIds.includes(id)),
      // The native camera command parks in a hidden slot while the tactical desk's quick camera
      // picker is mounted, so the corner bank omits it only in that composition.
      expectedCorner = quickCamera => expectedMapIds.filter(id => cornerControlIds.includes(id) && !(quickCamera && id === 'b_camera_t'));
    const controlGlyphs = strip =>
      strip.evaluate(root =>
        [...root.querySelectorAll(':scope > [data-component]')].map(node => {
          const g = node.querySelector('.deck-map-glyph'),
            r = g?.getBoundingClientRect();
          return {
            id: node.dataset.component,
            svg: !!g && g.namespaceURI === 'http://www.w3.org/2000/svg' && g.tagName.toLowerCase() === 'svg',
            paths: g ? g.querySelectorAll('path').length : 0,
            w: r?.width || 0,
            h: r?.height || 0,
            signed: !!(node.getAttribute('aria-label') || node.textContent.trim()),
            action: node.hasAttribute('data-deck-action')
          };
        })
      );
    async function assertControlGlyphs(strip, label) {
      const glyphs = await controlGlyphs(strip);
      for (const g of glyphs) {
        assert(g.svg, `${label} ${g.id} draws an SVG glyph`);
        assert(g.paths >= 1, `${label} ${g.id} glyph has a path`);
        assert(g.w > 0 && g.h > 0, `${label} ${g.id} glyph is visible: ${g.w}x${g.h}`);
        assert(g.signed, `${label} ${g.id} keeps an accessible label`);
        assert(g.action, `${label} ${g.id} keeps its keyboard action`);
      }
      return glyphs;
    }
    const mountedIds = strip =>
      strip.evaluate(root => [...root.querySelectorAll(':scope > [data-component]')].map(n => n.dataset.component.toLowerCase()));
    async function checkMapControls() {
      assert.equal(await mapControls.count(), 1, 'The dock presents one map control strip');
      const expected = expectedStrip();
      assert.equal(await mapPlayback.count(), 1, 'The map strip owns one playback group');
      const mounted = await mountedIds(mapPlayback);
      assert.deepEqual(
        mounted.slice().sort(),
        expected.slice().sort(),
        `Map controls moved: ${mounted.join(', ')} vs baseline ${expected.join(', ')}`
      );
      assert(!mounted.includes('b_option_t'), 'Menu leaves the map strip for the corner bank');
      await assertControlGlyphs(mapPlayback, 'Map control');
      // Same pause route as the authored HUD, reached by keyboard on the kept node.
      const mapPause = mapPlayback.locator('[data-component="B_PLAY_PAUSE_T"]');
      if (expected.includes('b_play_pause_t')) {
        assert.equal(await mapPause.count(), 1, 'Pause stays in the map controls');
        const before = await frame.evaluate(() => !!game.paused);
        await mapPause.press('Enter');
        await frame.waitForFunction(p => !!game.paused !== p, before);
        await mapPause.press('Enter');
        await frame.waitForFunction(p => !!game.paused === p, before);
      }
    }
    async function checkCornerControls() {
      const quickCamera = await frame.evaluate(() => !!game.ui.tacticalDesk?.quick),
        expected = expectedCorner(quickCamera),
        mounted = (await cornerControls.count()) ? await mountedIds(cornerControls) : [];
      if (!expected.length) {
        // A profile may mount none of these commands; never invent a corner bank.
        assert.equal(mounted.length, 0, `No corner control is invented: ${mounted.join(', ')}`);
        return;
      }
      assert.equal(await cornerControls.count(), 1, 'The dock presents one corner control bank');
      assert.deepEqual(
        mounted.slice().sort(),
        expected.slice().sort(),
        `Corner controls moved: ${mounted.join(', ')} vs baseline ${expected.join(', ')}`
      );
      assert.equal(
        await cornerControls.locator('[data-component="B_PLAY_PAUSE_T"], [data-component="B_FAST_FORWARD_T"]').count(),
        0,
        'Play/pause and speed stay out of the corner bank'
      );
      // With the quick camera picker live, the native camera command waits in a hidden slot
      // instead of the corner bank; without that desk it stays a normal corner command.
      if (quickCamera) {
        const parked = await frame.evaluate(() => {
          const deck = game.ui.bar.commandDeck,
            nodes = [...game.ui.bar.root.ownerDocument.querySelectorAll('[data-component]')].filter(
              n => n.dataset.component.toLowerCase() === 'b_camera_t'
            );
          return {
            present: nodes.length,
            parked: nodes.filter(n => !!deck?.cameraParking && deck.cameraParking.contains(n)).length,
            hidden: !!deck?.cameraParking?.hidden,
            corner: nodes.filter(n => !!n.closest('.deck-corner-controls')).length
          };
        });
        if (parked.present) {
          assert(parked.parked >= 1, 'The native camera command parks while the quick camera picker exists');
          assert.equal(parked.corner, 0, 'The parked camera leaves the corner bank');
          assert(parked.hidden, 'The camera parking slot stays hidden');
        }
      } else if (expectedMapIds.includes('b_camera_t'))
        assert(mounted.includes('b_camera_t'), 'Without the quick camera picker the camera stays in the corner bank');
      await assertControlGlyphs(cornerControls, 'Corner control');
      const box = await cornerControls.boundingBox();
      assert(box && box.width > 0 && box.height > 0, 'Corner controls have a box');
      assert(box.x >= -1 && box.x <= 48, `Corner controls sit at the left edge: x=${box.x}`);
      assert(box.y >= -1 && box.y <= 96, `Corner controls sit at the top edge: y=${box.y}`);
      // Same menu route as the authored HUD, reached by keyboard on the moved node.
      const mapMenu = cornerControls.locator('[data-component="B_OPTION_T"]');
      if (expected.includes('b_option_t')) {
        assert.equal(await mapMenu.count(), 1, 'Menu moved into the corner controls');
        await mapMenu.press('Enter');
        await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').waitFor();
        await f.locator('[data-id="IDC_GAME_OPTIONS_RESUME"]:visible').click();
        await settle();
        await pauseBattle();
      }
    }
    async function checkMapControlFit(width) {
      if (!expectedMapIds.length) return;
      const [box, canvas] = await Promise.all([mapControls.boundingBox(), dock.locator(':scope > #minimap').boundingBox()]);
      assert(box && box.width > 0 && box.height > 0, `Map controls have a box at ${width}px`);
      assert(box.x >= -1 && box.x + box.width <= width + 1, `Map controls stay inside ${width}px: ${JSON.stringify(box)}`);
      assert(box.y >= -1, `Map controls start on screen at ${width}px: y=${box.y}`);
      assert(
        box.y + box.height <= canvas.y + 1,
        `Map controls sit above the map at ${width}px: ${Math.round(box.y + box.height)} vs ${Math.round(canvas.y)}`
      );
      const spillOf = strip =>
        strip.evaluate(root => {
          const p = root.getBoundingClientRect();
          return [...root.querySelectorAll(':scope > [data-component]')]
            .map(n => ({ n, r: n.getBoundingClientRect() }))
            .filter(
              ({ r }) => r.width > 0 && (r.left < p.left - 1 || r.right > p.right + 1 || r.top < p.top - 1 || r.bottom > p.bottom + 1)
            )
            .map(({ n }) => n.dataset.component);
        });
      assert.deepEqual(await spillOf(mapControls), [], `Map controls fit their strip at ${width}px`);
      // The corner bank keeps the same edge at both widths and never spills.
      if (await cornerControls.count()) {
        const cornerBox = await cornerControls.boundingBox();
        assert(cornerBox && cornerBox.width > 0 && cornerBox.height > 0, `Corner controls have a box at ${width}px`);
        assert(
          cornerBox.x >= -1 && cornerBox.x + cornerBox.width <= width + 1 && cornerBox.y >= -1 && cornerBox.y + cornerBox.height <= 801,
          `Corner controls stay inside ${width}px: ${JSON.stringify(cornerBox)}`
        );
        assert(cornerBox.x <= 48 && cornerBox.y <= 96, `Corner controls stay at the top left at ${width}px: ${JSON.stringify(cornerBox)}`);
        assert.deepEqual(await spillOf(cornerControls), [], `Corner controls fit their bank at ${width}px`);
      }
    }
    // The minimap heading carries the live map name and tech/era instead of a compass.
    // The heading node is not pinned by the request, so this reads the frame's whole text.
    const headingProbe = () =>
      frame.evaluate(() => {
        const frame = document.querySelector('#cmdbar > .deck-radar-frame'),
          after = frame ? getComputedStyle(frame, '::after') : null;
        return {
          present: !!frame,
          text: (frame?.textContent || '').replace(/\s+/g, ' ').trim(),
          after: after?.content || 'none',
          ariaHidden: frame?.getAttribute('aria-hidden') ?? null,
          planet: frame?.querySelector('.deck-slope-name')?.textContent?.trim() || game.ui.bar.tPlanet?.textContent?.trim() || '',
          tech: game.ui.bar.tTech?.textContent?.replace(/\s+/g, ' ').trim() || ''
        };
      });
    // Resource rows keep the mounted .ht nodes rather than copies. Depth under #cmdbar is
    // left to the implementation; the top-right placement is the contract.
    const resourcesProbe = () =>
      frame.evaluate(() => {
        const rect = n => {
            const b = n?.getBoundingClientRect();
            return b ? { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom } : null;
          },
          rows = [...document.querySelectorAll('#cmdbar .deck-resource-readout[data-resource]')];
        return {
          rows: rows.map(r => ({
            key: r.dataset.resource,
            text: (r.textContent || '').replace(/\s+/g, ' ').trim(),
            ht: r.querySelectorAll('.ht').length,
            credits: !!game.ui.bar.tCredits && r.contains(game.ui.bar.tCredits),
            population: !!game.ui.bar.tPop && r.contains(game.ui.bar.tPop),
            rect: rect(r)
          })),
          live: {
            credits: game.ui.bar.tCredits?.textContent?.replace(/\s+/g, ' ').trim() || '',
            population: game.ui.bar.tPop?.textContent?.replace(/\s+/g, ' ').trim() || ''
          }
        };
      });
    async function checkBattleLineChrome() {
      const h = await headingProbe();
      assert(h.present, 'Battle line keeps one minimap frame');
      assert(
        !/north|\bn\s*↑/i.test(h.text) && !/north|\bn\s*↑/i.test(h.after),
        `The minimap heading carries no north marker: ${JSON.stringify({ text: h.text, after: h.after })}`
      );
      assert(h.planet && h.text.includes(h.planet), `The heading names the live map ${h.planet}: ${h.text}`);
      assert(
        (h.tech && h.text.includes(h.tech)) || /tech|era/i.test(h.text),
        `The heading carries the live tech/era ${JSON.stringify(h.tech)}: ${h.text}`
      );
      assert(h.ariaHidden !== 'true', 'The live minimap heading is exposed rather than decorative');
      const r = await resourcesProbe();
      assert.deepEqual(r.rows.map(row => row.key).sort(), ['credits', 'population'], 'Battle line presents one readout per resource');
      for (const row of r.rows) {
        assert.equal(row.ht, 1, `The ${row.key} row carries one live .ht node`);
        assert(row.key === 'credits' ? row.credits : row.population, `The ${row.key} row wraps the mounted .ht node`);
        assert(row.text.includes(r.live[row.key]), `The ${row.key} row shows the live value ${r.live[row.key]}: ${row.text}`);
        assert(row.rect && row.rect.width > 0 && row.rect.height > 0, `The ${row.key} row is visible`);
      }
      await expectPauseUi(false, 'Battle line');
    }
    // A genuine queue order, not a fixture. The mirror only applies queued orders while
    // the battle runs, so the checks below wake it first and return to the paused state.
    const pendingQueue = () =>
      frame.evaluate(() => {
        const w = game.world,
          p = game.ui.player;
        let n = 0;
        for (const u of w.units) {
          if (u.dead || !u.buildQueues.size) continue;
          for (const [, q] of w.queuesOf(u, p)) n += q.length;
        }
        return n;
      });
    // An authentic affordable ship or unit, never an upgrade or research option.
    const issueProduction = () =>
      frame.evaluate(async () => {
        const { ui, world: w } = game,
          p = ui.player;
        const { db } = await import('/js/gamedata.js');
        const { isUpgradeType } = await import('/js/game/sim.js');
        for (const b of w.buildersOf(p))
          for (const type of w.buildOptions(b, p)) {
            if (isUpgradeType(type) || w.cantBuild(b, type, p)) continue;
            const result = game.command({ c: 'build', b: b.id, type: type.name });
            if (result?.why) throw Error(result.why);
            return db.t(type.str('Text_ID')) || type.name.replaceAll('_', ' ');
          }
        throw Error('No affordable ship or unit build option in the mounted skirmish');
      });
    // Native Kuat starts at 2/2. Stage ownership of its existing +3 point
    // to isolate production from the time it takes to walk infantry there.
    async function issueLandProduction() {
      return frame.evaluate(() => {
        const { world: w, me, ui } = game,
          barracks = ui.view.units.find(q => q.side === me && q.type.name === 'E_Ground_Barracks'),
          type = barracks && ui.view.buildOptions(barracks).find(t => t.name === 'Imperial_Stormtrooper_Squad'),
          point = w.points.find(p => p.type.name === 'Reinforcement_Point_Plus3_Cap' && p.side < 0);
        if (!barracks || !type || !point) throw Error('Expected stock Kuat’s Empire barracks and neutral +3 point');
        const reason = ui.view.cantBuild(barracks, type);
        if (!/Population limit/i.test(reason || '')) throw Error(`Expected the initial population block, got ${reason}`);
        if (!game.paused) throw Error('Expected a paused ground fixture');
        point.side = me;
        w.showOwner(point);
        if (w.popCap(me) !== 5 || ui.view.cantBuild(barracks, type)) throw Error('Staging the point did not unlock production');
        const result = game.command({ c: 'build', b: barracks.id, type: type.name });
        const item = w.queues[me].units.find(q => q.type === type);
        if (result?.why || !item) throw Error(result?.why || 'No live land production order');
        w.updateEconomy(item.total * 0.15);
        if (!w.queues[me].units.includes(item) || !(item.left > 0 && item.left < item.total)) throw Error('Land build did not advance');
        ui.bar.refresh();
        return { type: type.name, map: game.setup.mapFile, cap: w.popCap(me), backend: game.gpuOn ? 'webgpu' : 'webgl' };
      });
    }
    const queueCards = () => dock.locator('.deck-cells .hqueue[data-deck-queue]');
    // Queue progress rides the live queue cards, not the Space Production summary. The card
    // must show a 3D portrait (prepared still or rendered model) and its bottom progress rail.
    async function checkQueueCards() {
      let resumed = false;
      try {
        if (landProduction || !(await pendingQueue())) {
          if (!landProduction && (await frame.evaluate(() => game.paused))) {
            await pause.click();
            await frame.waitForFunction(() => !game.paused);
            resumed = true;
          }
          const receipt = landProduction ? await issueLandProduction() : await issueProduction();
          console.log('Queue check production:', receipt);
          await settle();
        }
        await queueCards().first().waitFor({ timeout: 45000 });
        // The 3D portrait resolves asynchronously (prepared file or rendered model).
        await frame
          .waitForFunction(
            () =>
              [...document.querySelectorAll('#cmdbar .deck-cells .hqueue[data-deck-queue]')].some(q => {
                const ic = q.querySelector(':scope > .ic');
                return !!q.getClientRects().length && (ic?.dataset.artSource === 'prepared' || ic?.dataset.artSource === 'model');
              }),
            null,
            { timeout: 45000 }
          )
          .catch(() => {});
        await settle();
        const probe = await frame.evaluate(() => {
          const cells = document.querySelector('#cmdbar .deck-cells'),
            list = [...document.querySelectorAll('#cmdbar .deck-cells .hqueue[data-deck-queue]')],
            rect = n => {
              const b = n?.getBoundingClientRect();
              return b ? { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom } : null;
            };
          return {
            cells: !!cells,
            cellsBox: rect(cells),
            galacticBuild: list.filter(n => n.classList.contains('galactic-build')).length,
            cards: list.map(n => {
              const r = n.getBoundingClientRect(),
                ic = n.querySelector(':scope > .ic'),
                before = ic ? getComputedStyle(ic, '::before') : null,
                after = ic ? getComputedStyle(ic, '::after') : null,
                rail = n.querySelector('.deck-build-progress'),
                rb = rail?.getBoundingClientRect(),
                fill = rail && parseFloat(getComputedStyle(rail, '::after').width) / rail.clientWidth;
              return {
                width: r.width,
                height: r.height,
                visible: !!r.width && !!r.height && getComputedStyle(n).display !== 'none',
                art: ic
                  ? {
                      source: ic.dataset.artSource || '',
                      image: ic.style.backgroundImage,
                      img: ic.querySelector('.surface-portrait')?.getAttribute('src') || ''
                    }
                  : null,
                scanline: /repeating-linear-gradient/.test(before?.backgroundImage || ''),
                hologram: /grayscale.*hue-rotate/.test(
                  (ic?.querySelector('.surface-portrait') ? getComputedStyle(ic.querySelector('.surface-portrait')) : after)?.filter || ''
                ),
                rail: rb
                  ? {
                      width: rb.width,
                      height: rb.height,
                      bottom: rb.bottom,
                      inside:
                        rb.left >= r.left - 2 &&
                        rb.right <= r.right + 2 &&
                        rb.bottom <= r.bottom + 2 &&
                        rb.bottom >= r.bottom - Math.max(4, r.height * 0.5)
                    }
                  : null,
                fill
              };
            })
          };
        });
        assert(probe.cells, 'Battle line keeps one selection cells row');
        assert(probe.cards.length >= 1, 'A genuine production queue shows a progress card inside .deck-cells');
        assert.equal(probe.galacticBuild, 0, 'Queue progress cards are not production build cards');
        const shown = probe.cards.filter(c => c.visible);
        assert(shown.length >= 1, `Queue progress cards are visible: ${JSON.stringify(probe.cards)}`);
        const ready = shown.filter(c => c.art?.source === 'prepared' || c.art?.source === 'model');
        assert(ready.length >= 1, `A queue card paints its 3D portrait within 45s: ${JSON.stringify(shown.map(c => c.art?.source))}`);
        for (const c of ready)
          assert(
            c.art.source === 'prepared' ? !!c.art.image && c.art.image !== 'none' : !!c.art.img,
            `The ${c.art.source} queue portrait keeps its painted source: ${JSON.stringify(c.art)}`
          );
        assert(
          shown.every(c => c.scanline),
          `Every queue card paints the hologram scanline overlay: ${JSON.stringify(shown.map(c => c.scanline))}`
        );
        assert(
          shown.every(c => c.hologram),
          'Queue portraits carry the hologram tint'
        );
        for (const c of shown.slice(0, 5)) {
          assert(
            c.height > 8 && Math.abs(c.width - c.height * 0.76) < 2,
            `A queue card matches the roster aspect ratio: ${JSON.stringify(c)}`
          );
          assert(c.rail, `A queue card carries a .deck-build-progress bottom rail: ${JSON.stringify(c)}`);
          assert(
            c.rail.height > 0 && c.rail.inside && Math.abs(c.rail.width - c.width) <= 1,
            `The build rail spans its card: ${JSON.stringify(c.rail)}`
          );
          assert(typeof c.fill === 'number' && c.fill >= 0 && c.fill <= 1, `The queue rail fill is live: ${c.fill}`);
        }
        console.log('Queue cards:', JSON.stringify(shown.map(c => ({ art: c.art, rail: !!c.rail, fill: c.fill }))));
        return probe;
      } finally {
        if (resumed) await pauseBattle();
      }
    }
    // Abilities follow their unit card in battle line and return to the original deck layer
    // otherwise, always the live HUD buttons from game.ui.bar.abilityButtons.
    const abilityPlacement = () =>
      frame.evaluate(() => {
        const bar = game.ui.bar,
          recs = bar.abilityButtons || [],
          dock = document.getElementById('cmdbar'),
          owned = new Set(recs.map(r => r.b)),
          habs = [...dock.querySelectorAll('.hab')];
        const rows = recs.map(({ b, def, units, slot: index }) => {
          const holder = b.closest('.deck-unit-abilities'),
            card = holder ? holder.closest('.deck-card-slot') : null,
            hslot = card ? [...card.children].find(n => n.classList.contains('hslot')) : null,
            slot = bar.slots.find(s => s.el === hslot),
            item = slot?.item,
            slotUnits = item ? item.group || (item.unit ? [item.unit] : []) : [];
          return {
            kind: def.kind,
            live: units.some(u => !u.dead),
            units: units.map(u => u.id),
            slotUnits: slotUnits.map(u => u.id),
            anchor: bar.slots[index]?.el === hslot,
            groupUnits: item?.panel?.map(u => u.id) || [],
            connected: b.isConnected,
            tab: b.tabIndex,
            holder: !!holder,
            holderHabs: holder ? holder.querySelectorAll('.hab').length : 0,
            card: !!card,
            hslot: !!hslot,
            hslotBox: hslot?.getBoundingClientRect().toJSON(),
            rackBox: holder?.getBoundingClientRect().toJSON(),
            rackClip: holder && getComputedStyle(holder).clipPath,
            rackBacking: holder && getComputedStyle(holder).backgroundColor,
            rackDecoration: holder && getComputedStyle(holder, '::before').content,
            icons: holder
              ? [...holder.querySelectorAll('.deck-ability-glyph, .deck-ability-image')].map(icon => {
                  const g = icon.getBoundingClientRect(),
                    gc = getComputedStyle(icon);
                  return {
                    kind: icon.classList.contains('deck-ability-glyph') ? 'glyph' : 'ink',
                    width: g.width,
                    height: g.height,
                    stroke: gc.stroke,
                    mask: (gc.maskImage || gc.webkitMaskImage || 'none') !== 'none',
                    background: gc.backgroundColor
                  };
                })
              : [],
            buttons: holder
              ? [...holder.querySelectorAll('.hab')].map(b => {
                  const g = b.getBoundingClientRect(),
                    icon = b.querySelector('.deck-ability-glyph, .deck-ability-image'),
                    gr = icon?.getBoundingClientRect();
                  return {
                    centerX: g.left + g.width / 2,
                    icons: icon ? 1 : 0,
                    iconCenter: gr ? gr.left + gr.width / 2 : null
                  };
                })
              : [],
            sibling: !!holder && !!hslot && holder.parentNode === hslot.parentNode && holder !== hslot,
            inLayer: !!b.closest('.deck-abilities'),
            inCommands: !!b.closest('.shared-command-deck'),
            label: !!(b.getAttribute('aria-label') || b.textContent.trim() || b.title)
          };
        });
        return {
          recs: rows,
          habs: habs.length,
          linked: habs.filter(n => owned.has(n)).length,
          racks: dock.querySelectorAll('.deck-unit-abilities').length,
          layerHabs: dock.querySelectorAll('.deck-abilities .hab').length,
          deckLayers: dock.querySelectorAll('.shared-command-context .deck-abilities').length,
          commandLayers: dock.querySelectorAll('.shared-command-deck .deck-abilities').length
        };
      });
    const abilityUnits = rows => rows.map(r => `${r.kind}:${r.units.slice().sort().join(',')}`).sort();
    async function checkLineAbilities(label, expectLive) {
      const p = await abilityPlacement();
      if (expectLive)
        assert(
          p.recs.some(r => r.live),
          `${label}: a live ability is exposed`
        );
      for (const r of p.recs) {
        assert(r.connected, `${label}: ability ${r.kind} stays mounted`);
        assert(r.holder && r.card && r.hslot, `${label}: ability ${r.kind} sits in a card slot rack`);
        assert(r.sibling, `${label}: ability rack for ${r.kind} is a sibling of the card's .hslot`);
        assert(!r.inLayer && !r.inCommands, `${label}: ability ${r.kind} leaves the Commands column`);
        assert(r.tab === 0, `${label}: ability ${r.kind} is keyboard reachable`);
        assert(r.holderHabs >= 1, `${label}: ability rack for ${r.kind} holds its button`);
        assert(
          Math.abs(r.rackBox.left - r.hslotBox.left) <= 2 && Math.abs(r.rackBox.right - r.hslotBox.right) <= 2,
          `${label}: both edges of the ability strip for ${r.kind} align with its card`
        );
        assert(
          r.rackClip === 'none' && r.rackBacking !== 'rgba(0, 0, 0, 0)' && r.rackDecoration === 'none',
          `${label}: ability strip for ${r.kind} has a solid rectangular backing`
        );
        for (const icon of r.icons) {
          assert(icon.width > 0 && icon.height > 0, `${label}: ability icon for ${r.kind} is visible`);
          if (icon.kind === 'glyph')
            assert(whiteStroke(icon.stroke), `${label}: ability glyph for ${r.kind} uses a white stroke: ${icon.stroke}`);
          else assert(icon.mask && whiteStroke(icon.background), `${label}: ability ink for ${r.kind} is masked white artwork`);
        }
        for (const b of r.buttons) {
          assert(b.icons <= 1, `${label}: ability button for ${r.kind} draws a single icon`);
          if (b.iconCenter != null)
            assert(
              Math.abs(b.iconCenter - b.centerX) <= 2,
              `${label}: ability icon for ${r.kind} is centered in its button: ${b.iconCenter} vs ${b.centerX}`
            );
        }
        assert(r.label, `${label}: ability ${r.kind} has an accessible name`);
        assert(r.units.length > 0, `${label}: ability ${r.kind} still owns recipients`);
        assert(r.anchor, `${label}: ability ${r.kind} is anchored to its first visible card`);
        for (const id of r.units)
          assert(
            r.groupUnits.includes(id) || r.slotUnits.includes(id),
            `${label}: ability ${r.kind} belongs to the card group showing ${id}`
          );
      }
      assert.equal(p.linked, p.habs, `${label}: every ability button in the dock is a live HUD button`);
      assert.equal(p.habs, p.recs.length, `${label}: ability buttons are not duplicated`);
      if (p.recs.length) assert(p.racks >= 1, `${label}: the card exposes a unit ability rack`);
      assert.equal(p.layerHabs, 0, `${label}: the shared abilities layer is empty`);
      assert.equal(p.commandLayers, 0, `${label}: abilities do not join the Commands column`);
      return abilityUnits(p.recs);
    }
    async function checkCompactAbilities(label, expected) {
      const p = await abilityPlacement();
      assert.equal(p.deckLayers, 1, `${label}: compact deck keeps one abilities layer`);
      assert.equal(p.racks, 0, `${label}: compact deck leaves no per-card racks`);
      for (const r of p.recs) {
        assert(r.inLayer && !r.holder && !r.card && !r.inCommands, `${label}: ability ${r.kind} returns to the abilities layer`);
        assert(r.connected, `${label}: ability ${r.kind} stays mounted after restore`);
      }
      assert.equal(p.linked, p.habs, `${label}: restore keeps only live ability buttons`);
      assert.equal(p.habs, p.recs.length, `${label}: restore duplicates no ability button`);
      if (expected && p.recs.length) assert.deepEqual(abilityUnits(p.recs), expected, `${label}: abilities keep their original recipients`);
    }
    async function checkAbilityKeyboard(label) {
      const rec = await frame.evaluate(() => {
        const r = (game.ui.bar.abilityButtons || []).find(
          r => r.b.isConnected && r.b.tabIndex === 0 && r.b.getBoundingClientRect().width > 0 && r.units.some(u => !u.dead)
        );
        return r ? { kind: r.def.kind, ids: r.units.map(u => u.id) } : null;
      });
      if (!rec) return false;
      // Intercept the route rather than the battle: no order, targeting or combat executes.
      await frame.evaluate(() => {
        const ui = game.ui;
        window.__dockAbility = { calls: [], own: Object.hasOwn(ui, 'useAbility'), original: ui.useAbility };
        ui.useAbility = (kind, units) => window.__dockAbility.calls.push({ kind, ids: (units || []).map(u => u.id) });
      });
      try {
        const button = await frame.evaluateHandle(
          kind => (game.ui.bar.abilityButtons || []).find(r => r.def.kind === kind)?.b || null,
          rec.kind
        );
        assert(await button.evaluate(n => !!n), `${label}: live ability button is addressable`);
        await button.evaluate(n => n.focus());
        assert(await button.evaluate(n => n === document.activeElement), `${label}: ability button takes keyboard focus`);
        await button.press('Enter');
        const call = await frame.evaluate(() => window.__dockAbility.calls[0] || null);
        assert(call, `${label}: keyboard activation reaches ui.useAbility`);
        assert.equal(call.kind, rec.kind, `${label}: keyboard passes the same ability kind`);
        assert.deepEqual(call.ids.slice().sort(), rec.ids.slice().sort(), `${label}: keyboard passes the same recipients`);
        assert.equal(await frame.evaluate(() => window.__dockAbility.calls.length), 1, `${label}: one activation calls ui.useAbility once`);
      } finally {
        await frame.evaluate(() => {
          const p = window.__dockAbility;
          if (!p) return;
          if (p.own) game.ui.useAbility = p.original;
          else delete game.ui.useAbility;
          delete window.__dockAbility;
          if (String(game.ui.armed || '').startsWith('ability:')) game.ui.arm(null);
          document.activeElement?.blur();
        });
      }
      return true;
    }
    // The profile decides which live abilities exist; select one ability unit when the
    // seeded pick had none so stock land exercises its stormtrooper ability.
    const seedAbilities = () =>
      frame.evaluate(() => {
        const { ui, world } = game;
        if ((ui.bar.abilityButtons || []).length) return false;
        const all = [...new Set([...(world.squads || []), ...(world.units || [])])].filter(
          u => !u.dead && u.player === ui.player && (u.abilities || []).length
        );
        if (!all.length) return false;
        ui.select([all[0]]);
        ui.bar.refresh();
        return true;
      });
    if (quickOnly) {
      await layoutField('Presentation', 'original', 'shared');
      await frame.evaluate(() => {
        const { ui, world } = game;
        const unit = (world.squads || world.units).find(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad));
        if (!unit) throw Error('Expected a selected unit for the quick tools test');
        ui.select([unit]);
        ui.bar.refresh();
      });
      await settle();
      await page.screenshot({ path: join(evidence, 'quick-tools-before.png') });
      await layoutField('Deck layout', 'stacked', 'battleline');
      await checkQuickTools();
      assert.equal((await tacticalToolsProbe()).visibleSummaries, 0, 'No parent Tactical tools tab in Battle line');
      await checkMapTools();
      if (mode === 'land')
        assert(
          await frame.evaluate(() => document.querySelector('#cmdbar .deck-map-tools [data-quick-tool="foliage"]')?.matches('label')),
          'The map strip keeps the original foliage label'
        );
      // Weapon range is informational copy in the selection profile, never a quick switch.
      const rangeNote = await frame.evaluate(() => {
        const note = document.querySelector('#cmdbar .deck-selection-profile .deck-range-note'),
          box = note?.getBoundingClientRect();
        return {
          notes: document.querySelectorAll('#cmdbar .deck-selection-profile .deck-range-note').length,
          tag: note?.tagName.toLowerCase() || '',
          tab: note?.tabIndex ?? null,
          described: note?.getAttribute('aria-describedby') || '',
          shown: !!box?.width && !!box?.height && note.hidden === false,
          button: !!note?.closest('button'),
          quick: document.querySelectorAll('#cmdbar [data-quick-tool="range"], #cmdbar [data-quick-tool="pace"]').length
        };
      });
      assert.equal(rangeNote.notes, 1, 'The selection profile carries one range note');
      assert.equal(rangeNote.tag, 'span', `The range note is an informational span: ${rangeNote.tag}`);
      assert.equal(rangeNote.tab, 0, 'The range note is keyboard focusable');
      assert.equal(rangeNote.button, false, 'The range note is not an order button');
      assert(rangeNote.described, 'The range note describes itself with its tooltip');
      assert.equal(rangeNote.quick, 0, 'No range or pace switch survives as a quick tile');
      // The centered rail is the camera picker: its flyout carries the original save/go controls.
      // The earlier quick-tools check saved view 1, so this proves a second live bookmark.
      const cameraButton = await openQuickTile('camera');
      const flyout = quickRail().getByRole('group', { name: 'Battle camera' });
      const recall = flyout.getByRole('button', { name: 'Go to view 2' });
      assert(await recall.isDisabled(), 'An unsaved camera bookmark is disabled');
      await flyout.getByRole('button', { name: 'Save view 2' }).click();
      assert(!(await recall.isDisabled()), 'Saving a bookmark updates the original camera controls');
      await page.screenshot({ path: join(evidence, 'quick-tools-flyout.png') });
      await recall.press('Escape');
      assert(await cameraButton.evaluate(n => document.activeElement === n), 'Escape from inside the flyout restores opener focus');
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await frame.waitForFunction(w => innerWidth === w, width);
        await settle();
        await checkQuickToolsGeometry(width);
        const mapTiles = await quickState(quickToolKeys[mode].map);
        assert(
          mapTiles.every(tile => tile.iconDrawn && tile.width >= 22 && tile.height >= 26),
          `Map tools retain readable footprints at ${width}px: ${JSON.stringify(mapTiles)}`
        );
        const groups = dock.locator('.deck-roster-group-label');
        assert(await groups.first().isVisible(), 'A named role group is visible below the selected card');
        await page.screenshot({ path: join(evidence, `quick-tools-${width}.png`) });
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, 1280);
      await settle();
      if (mode === 'space') await checkMovePaceHold();
      await layoutField('Deck layout', 'battleline', 'stacked');
      await settle();
      assert(!(await quickRail().isVisible()), 'Compact hides the quick rail');
      assert.equal(await openFlyouts(), 0, 'Compact stows every quick picker');
      await drawerSummary.press('Enter');
      assert(await drawer.locator('.tactical-desk > summary').isVisible(), 'Compact restores the Tactical tools summary');
      const compactDesk = await frame.evaluate(() => {
        const d = game.ui.tacticalDesk;
        return {
          mounted: d.node.hasAttribute('data-quick-mounted'),
          camera: d.node.contains(d.camera),
          canopy: !d.canopy || d.node.contains(d.canopy),
          route: !d.routeList || d.node.contains(d.routeList),
          layers: [...d.mapLayers.querySelectorAll('input[type="checkbox"]')].every(n => d.node.contains(n)),
          objectives: d.node.contains(d.objectiveList)
        };
      });
      assert.equal(compactDesk.mounted, false, 'Compact unmounts the quick hosts');
      assert(
        compactDesk.camera && compactDesk.canopy && compactDesk.route && compactDesk.layers && compactDesk.objectives,
        `Compact returns every live control to the desk: ${JSON.stringify(compactDesk)}`
      );
      await layoutField('Presentation', 'shared', 'original');
      assert.equal(await quickRail().count(), 0, 'Original HUD removes the quick rail');
      assert(
        await frame.evaluate(() => {
          const d = game.ui.tacticalDesk,
            nodes = [d.camera, d.canopy, d.routeList, d.objectiveList, ...d.mapLayers.querySelectorAll('input')].filter(Boolean);
          return nodes.every(n => d.node.contains(n));
        }),
        'Original HUD retains the same live inputs in the desk'
      );
      assert.deepEqual(errors, []);
      console.log(`PASS: quick tactical tools, ${profile} Kuat ${mode}, 1280/390px. ${evidence}`);
      return;
    }
    if (diamondHudOnly) {
      // Same native pointer route in every deck. Include corners that the old diamond bent.
      const mapNode = f.locator('#cmdbar #minimap'),
        diamondRoot = f.locator('#cmdbar[data-diamond-radar]'),
        points = [
          [0.32, 0.36],
          [0.72, 0.65],
          [0.5, 0.1],
          [0.04, 0.04],
          [0.96, 0.96]
        ];
      const chart = () =>
        frame.evaluate(domain => {
          const { world, map } = game,
            el = document.getElementById('minimap'),
            r = el.getBoundingClientRect();
          const x = domain === 'land' ? map.playMax[0] - map.playMin[0] : world.max.x - world.min.x;
          const y = domain === 'land' ? map.playMax[1] - map.playMin[1] : world.max.y - world.min.y;
          const cs = getComputedStyle(el),
            corners = [
              [0.04, 0.04],
              [0.96, 0.04],
              [0.04, 0.96],
              [0.96, 0.96]
            ];
          return {
            clip: cs.clipPath,
            rotation: cs.rotate,
            ratio: parseFloat(cs.width) / parseFloat(cs.height),
            worldRatio: x / y,
            missedCorners: corners.flatMap(([u, v]) => {
              const a = ((u - 0.5) * x) / (x + y),
                b = ((v - 0.5) * y) / (x + y);
              const hit = document.elementFromPoint(r.left + (0.5 + a - b) * r.width, r.top + (0.5 + a + b) * r.height);
              return hit === el
                ? []
                : [{ u, v, hit: hit?.outerHTML.slice(0, 180), box: hit?.getBoundingClientRect().toJSON(), map: r.toJSON() }];
            })
          };
        }, mode);
      const assertChart = async () => {
        const p = await chart();
        assert.equal(p.clip, 'none', 'The battlefield corners are not cropped');
        assert.equal(p.rotation, '45deg', 'The entire battlefield has one rigid quarter-diagonal turn');
        assert.deepEqual(p.missedCorners, [], 'All four chart corners are clickable');
        assert(Math.abs(p.ratio / p.worldRatio - 1) < 0.01, `Chart uses one world scale in both axes: ${JSON.stringify(p)}`);
      };
      const clickAt = async (dx, dy, bezel = false) => {
        if (!bezel && (await diamondRoot.count())) {
          const { worldRatio: r } = await chart();
          const a = ((dx - 0.5) * r) / (r + 1),
            b = (dy - 0.5) / (r + 1);
          [dx, dy] = [0.5 + a - b, 0.5 + a + b];
        }
        const box = await mapNode.boundingBox();
        assert(box && box.width > 0 && box.height > 0, 'The native minimap has a box');
        await page.mouse.click(box.x + dx * box.width, box.y + dy * box.height);
        await settle();
        return camera();
      };
      const seed = async () => {
        const out = [];
        for (const [u, v] of points) out.push(await clickAt(u, v));
        return out;
      };
      const bearing = () =>
        frame.evaluate(domain => {
          const land = domain === 'land',
            v = land ? game.view : game.renderer.rig,
            c = land ? game.camera : game.renderer.camera;
          return { raw: v.yaw, rendered: Math.atan2(c.position.y - v.y, c.position.x - v.x) };
        }, mode);
      const deltaAngle = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      await pauseBattle();
      const authoredBearing = await bearing();
      const initial = await frame.evaluate(() => {
        const minimap = document.querySelector('#minimap'),
          r = minimap.getBoundingClientRect(),
          bar = document.querySelector('#cmdbar');
        window.__diamondNative = minimap;
        window.__diamondHome = minimap.parentNode;
        window.__diamondPlayback = {
          pause: bar.querySelector('[data-component="B_PLAY_PAUSE_T"]'),
          speed: bar.querySelector('[data-component="B_FAST_FORWARD_T"]')
        };
        return {
          parent: minimap.parentElement?.id || '',
          rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          hasPause: !!window.__diamondPlayback.pause
        };
      });
      assert.equal(initial.parent, 'cmdbar', 'The authored minimap starts under #cmdbar');
      assert(initial.hasPause, 'The authored HUD mounts the native play/pause command');
      const authored = await seed();
      await page.screenshot({ path: join(evidence, 'diamond-mod-before.png') });
      await layoutField('Presentation', 'original', 'shared');
      await pauseBattle();
      const compactBox = await mapNode.boundingBox(),
        compact = await seed();
      assert(distance(compact[0], compact[1]) > 10, `The rectangular minimap recentres: ${compact[0]} → ${compact[1]}`);
      await layoutField('Deck layout', 'stacked', 'battleline');
      await frame.waitForFunction(() => document.querySelector('#cmdbar[data-diamond-radar]'), null, { timeout: 15000 }).catch(() => {});
      await settle();
      await pauseBattle();
      assert.equal(await diamondRoot.count(), 1, 'Battle line exposes the diamond radar root');
      // Root, native node and pane: the same #minimap input, now presented in the diamond pane.
      const nativeRadar = await frame.evaluate(() => {
        const root = document.querySelector('#cmdbar[data-diamond-radar]'),
          minimap = root?.querySelector('#minimap') || document.querySelector('#cmdbar #minimap'),
          pane = root?.querySelector('.deck-radar-frame'),
          rect = n => {
            const b = n?.getBoundingClientRect();
            return b ? { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom } : null;
          },
          mapRect = rect(minimap),
          paneRect = rect(pane),
          north = (() => {
            const candidates = [pane, ...(pane?.querySelectorAll('*') || [])].filter(Boolean),
              label = candidates.find(n =>
                /^(n|tactical north)$/i.test((n.getAttribute?.('aria-label') || n.textContent || '').replace(/\s+/g, ' ').trim())
              );
            if (!label) return null;
            const b = label.getBoundingClientRect();
            return {
              text: (label.getAttribute('aria-label') || label.textContent || '').replace(/\s+/g, ' ').trim(),
              center: b.top + b.height / 2,
              top: b.top
            };
          })();
        return {
          sameNode: !!window.__diamondNative && minimap === window.__diamondNative,
          underRoot: !!root && !!minimap && root.contains(minimap),
          mapRect,
          pane: !!pane,
          paneInRoot: !!root && !!pane && root.contains(pane),
          paneContainsMap: !!pane && !!minimap && pane.contains(minimap),
          paneSibling: !!pane && !!minimap && pane.parentNode === minimap.parentNode,
          paneOverlap:
            !!mapRect &&
            !!paneRect &&
            paneRect.x < mapRect.right &&
            mapRect.x < paneRect.right &&
            paneRect.y < mapRect.bottom &&
            mapRect.y < paneRect.bottom,
          north,
          panes: root ? root.querySelectorAll('.deck-radar-north').length : 0
        };
      });
      assert(nativeRadar.sameNode, 'The diamond radar keeps the same native #minimap node');
      assert(nativeRadar.underRoot, 'The native minimap lives inside #cmdbar[data-diamond-radar]');
      assert.equal(nativeRadar.panes, 1, `The diamond radar presents one minimap pane: ${nativeRadar.panes}`);
      assert(nativeRadar.pane && nativeRadar.paneInRoot, 'The compass bezel belongs to the same dock as the chart');
      assert(nativeRadar.paneContainsMap || nativeRadar.paneSibling, 'The diamond pane hosts or frames the native minimap');
      assert(nativeRadar.paneOverlap, 'The diamond pane and the native minimap occupy the same space');
      assert(nativeRadar.north?.center < nativeRadar.mapRect.y + 4, 'The north marker is on the top tip of the bezel');
      await assertChart();
      const turnedBearing = await bearing();
      assert(
        Math.abs(deltaAngle(turnedBearing.rendered, -Math.PI / 4)) < 0.025,
        `The battle view starts at tactical north: ${JSON.stringify(turnedBearing)}`
      );
      assert.equal(turnedBearing.raw, authoredBearing.raw, 'The turn does not rewrite the authored/saved bearing');
      const mid = await clickAt(0.5, 0.5);
      await page.keyboard.down('ArrowUp');
      await frame.waitForFunction(([domain, x]) => (domain === 'land' ? game.view : game.renderer.rig).x < x - 8, [mode, mid[0]], {
        timeout: 5000
      });
      await page.keyboard.up('ArrowUp');
      const panned = await camera(),
        dx = panned[0] - mid[0],
        dy = panned[1] - mid[1];
      assert(
        dx < -8 && dy > 8 && Math.abs(dx + dy) < 0.03 * Math.hypot(dx, dy),
        `Pan up follows the minimap's tactical north: ${dx}, ${dy}`
      );
      const diamond = await seed();
      assert(diamond[3][1] > diamond[4][1], 'North is at the top of the chart');
      const travel = distance(compact[0], compact[1]);
      // Browser input rounds CSS coordinates; the two minimaps have different scales.
      const clickTolerance = Math.max(2, 0.035 * travel);
      for (const [i, pos] of diamond.entries())
        assert(distance(pos, compact[i]) <= clickTolerance, `Diamond click ${i} lands the Compact world point: ${pos} vs ${compact[i]}`);
      // The transparent corners of the rotated bounding box are not map targets.
      const still = await camera();
      for (const [fx, fy] of [
        [0.06, 0.06],
        [0.94, 0.06],
        [0.06, 0.94],
        [0.94, 0.94]
      ]) {
        await clickAt(fx, fy, true);
        assert(distance(await camera(), still) <= 0.5, `A click outside the diamond at ${fx},${fy} is ignored`);
      }
      const recentred = await clickAt(...points[0]);
      assert(
        distance(recentred, compact[0]) <= clickTolerance,
        `The diamond still recentres after ignored outside clicks: ${recentred} vs ${compact[0]}`
      );
      // Direct layer toggles: no layers picker, and each tile drives the same desk state.
      const layers = await frame.evaluate(() => {
        const desk = game.ui.tacticalDesk,
          tiles = [...document.querySelectorAll('#cmdbar .deck-map-tools [data-quick-tool]')],
          layerTiles = tiles.filter(n => n.dataset.quickTool.startsWith('layer-')),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden;
          };
        return {
          keys: Object.keys(desk.layers || {}).sort(),
          tiles: layerTiles.map(n => ({
            key: n.dataset.quickTool,
            tag: n.tagName.toLowerCase(),
            expanded: n.getAttribute('aria-expanded'),
            controls: n.getAttribute('aria-controls'),
            disabled: !!n.disabled,
            shown: shown(n),
            inStrip: !!n.closest('.deck-map-controls')
          })),
          pickerTile: document.querySelectorAll('#cmdbar [data-quick-tool="layers"]').length,
          pickerFlyout: document.querySelectorAll('#cmdbar #deck-quick-layers').length,
          pickerNamed: [...document.querySelectorAll('#cmdbar .deck-map-tools [data-quick-tool], #cmdbar .deck-map-tools button')].filter(
            n => /minimap layers/i.test(n.getAttribute('aria-label') || n.textContent || '')
          ).length,
          all: tiles.map(n => n.dataset.quickTool)
        };
      });
      const activeLayers = mode === 'space' ? ['contacts', 'objectives', 'orders', 'zones'] : ['objectives', 'orders', 'zones'];
      assert.deepEqual(
        layers.tiles.map(t => t.key).sort(),
        activeLayers.map(k => `layer-${k}`),
        `The rail exposes the available direct layers: ${layers.all.join(', ')}`
      );
      assert.deepEqual(
        layers.keys,
        ['contacts', 'objectives', 'orders', 'zones'],
        `The mounted layer state keeps its four keys: ${layers.keys.join(', ')}`
      );
      for (const tile of layers.tiles) {
        assert(tile.shown && !tile.disabled, `Layer toggle ${tile.key} is a live visible control`);
        assert(tile.inStrip, `Layer toggle ${tile.key} sits in the map strip`);
        assert.equal(tile.expanded, null, `Layer toggle ${tile.key} opens no picker`);
        assert.equal(tile.controls, null, `Layer toggle ${tile.key} controls no flyout`);
        assert(['button', 'input', 'label'].includes(tile.tag), `Layer toggle ${tile.key} is a direct control: ${tile.tag}`);
      }
      assert.equal(layers.pickerTile, 0, 'No layers picker tile survives in the diamond map tools');
      assert.equal(layers.pickerFlyout, 0, 'No Minimap layers flyout survives in the diamond map tools');
      assert.equal(layers.pickerNamed, 0, 'No Minimap layers picker is named in the diamond map tools');
      for (const key of activeLayers) {
        const control = dock.locator(`.deck-map-tools [data-quick-tool="layer-${key}"]`);
        assert.equal(await control.count(), 1, `The ${key} layer has one direct toggle`);
        const was = await frame.evaluate(k => game.ui.tacticalDesk.layers[k], key);
        await control.click();
        await settle();
        assert.equal(
          await frame.evaluate(k => game.ui.tacticalDesk.layers[k], key),
          !was,
          `The ${key} layer toggle updates the mounted layer state`
        );
        assert(
          await control.evaluate((n, want) => {
            const input = n.matches('input') ? n : n.querySelector('input');
            return input ? input.checked === want : n.getAttribute('aria-pressed') === String(want);
          }, !was),
          `The ${key} layer toggle reports its live state`
        );
        await control.click();
        await settle();
        assert.equal(
          await frame.evaluate(k => game.ui.tacticalDesk.layers[k], key),
          was,
          `The ${key} layer toggle restores its original state`
        );
      }
      // Playback: the original command nodes, still in the map strip on the right flank.
      const playback = await frame.evaluate(() => {
        const strips = [...document.querySelectorAll('#cmdbar .deck-map-controls')],
          strip = strips[0],
          refs = window.__diamondPlayback || {},
          pauseNode = strip?.querySelector('[data-component="B_PLAY_PAUSE_T"]'),
          speedNode = strip?.querySelector('[data-component="B_FAST_FORWARD_T"]');
        return {
          strips: strips.length,
          direct: strip?.parentElement?.id === 'cmdbar',
          pause: !!pauseNode && strip.contains(pauseNode),
          samePause: !!pauseNode && pauseNode === refs.pause,
          speed: refs.speed ? !!speedNode && speedNode === refs.speed : !speedNode,
          inStrip: !!pauseNode && !!speedNode && strip.contains(pauseNode) && strip.contains(speedNode)
        };
      });
      assert.equal(playback.strips, 1, 'The diamond radar presents one map/playback strip');
      assert(playback.direct, 'The map/playback strip stays a direct #cmdbar child');
      assert(playback.pause && playback.samePause, 'Play/pause remains the original mounted node in .deck-map-controls');
      assert(playback.speed, 'Speed remains the original mounted node in .deck-map-controls');
      assert(playback.inStrip, 'Playback stays inside the one map strip');
      // Battle line uses the live pause status under the clock, not a glowing rim.
      const pauseReadout = await frame.evaluate(() => {
        const status = document.querySelector('body > .game-pause-ui .game-pause-status');
        const rim = document.querySelector('body > .game-pause-rim');
        const r = status.getBoundingClientRect();
        const time = document.querySelector('.deck-battle-clock').getBoundingClientRect();
        return {
          text: status.textContent,
          hiddenRim: getComputedStyle(rim).display === 'none',
          passive: getComputedStyle(status).pointerEvents === 'none',
          beneathClock: r.top >= time.bottom && r.top < time.bottom + 15,
          centered: Math.abs(r.x + r.width / 2 - innerWidth / 2) < 1,
          styled: getComputedStyle(status).textTransform === 'uppercase',
          still: status.getAnimations().length === 0
        };
      });
      assert(
        /game paused/i.test(pauseReadout.text) &&
          pauseReadout.hiddenRim &&
          pauseReadout.passive &&
          pauseReadout.beneathClock &&
          pauseReadout.centered &&
          pauseReadout.styled &&
          pauseReadout.still,
        `Static pause text replaces the halo: ${JSON.stringify(pauseReadout)}`
      );
      // Roster chrome: compact cards with a live top health rail, the class badge over the
      // lower edge when one exists, and group wrappers that no longer paint their labels.
      const sharedFixture = await frame.evaluate(domain => {
        const { ui, world } = game,
          all = [...new Set([...(world.squads || []), ...(world.units || [])])].filter(
            u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad)
          );
        if (!all.length) throw Error('Expected selectable units for the diamond roster');
        const lead = all.find(
          u =>
            u.abilities?.length &&
            (domain === 'space' || all.some(other => other !== u && other.type === u.type && other.abilities?.length))
        );
        const selection =
          domain === 'space'
            ? lead
              ? [lead, ...all.filter(u => u.type !== lead.type)]
              : all
            : lead
              ? all.filter(u => u.type === lead.type)
              : all;
        ui.select(selection.slice(0, 3));
        ui.bar.refresh();
        return !!lead;
      }, mode);
      if (mode === 'land' && profile === 'stock') assert(sharedFixture, 'Stock Kuat land opens with matching ability-bearing units');
      await settle();
      const projector = f.locator('.deck-projector-details'),
        notices = f.locator('.deck-projector-notices');
      const signal = value =>
        frame.waitForFunction(s => document.querySelector('.deck-projector-details')?.dataset.signal === s, value, { timeout: 7000 });
      await page.mouse.move(640, 240);
      await signal('selection');
      const heading = await frame.evaluate(() => {
        const root = document.querySelector('.deck-radar-header');
        return {
          text: root.innerText,
          width: root.offsetWidth,
          height: root.offsetHeight,
          labels: [...root.querySelectorAll('.deck-slope-name, .deck-slope-era')].map(n => ({
            text: n.textContent,
            display: getComputedStyle(n).display,
            rotate: getComputedStyle(n).rotate,
            casing: getComputedStyle(n).textTransform,
            rect: n.getBoundingClientRect().toJSON()
          }))
        };
      });
      assert(
        heading.labels.length >= 2 &&
          heading.labels.every(l => l.text && l.rect.width > 0 && l.rect.height > 0 && l.rotate !== 'none' && l.casing === 'uppercase'),
        `Map label and era follow opposite slopes: ${JSON.stringify(heading)}`
      );
      const support = await frame.evaluate(() => {
        const { ui } = game,
          { bar } = ui;
        const rack = bar.root.querySelector('.deck-support');
        window.__nativeSupport = { weapon: bar.bWeapon, orbital: ui.pb, charge: ui.pbCharge };
        return {
          weapon: rack.contains(bar.bWeapon),
          orbital: !ui.pb?.style.width || (rack.contains(ui.pb) && rack.contains(ui.pbCharge)),
          rightRail: (() => {
            const box = rack.getBoundingClientRect();
            return (
              rack.parentNode === bar.root &&
              getComputedStyle(rack).flexDirection === 'column' &&
              Math.abs(box.top - 64) < 1 &&
              Math.abs(box.right - (innerWidth - 8)) < 1
            );
          })(),
          glyph:
            bar.bWeapon.querySelectorAll('.deck-support-glyph path').length === 3 &&
            [...bar.bWeapon.querySelectorAll('.deck-support-glyph, .hb-art-icon')].some(n => n.getBoundingClientRect().width > 0),
          distinct:
            !ui.pb?.style.width ||
            (ui.pb.dataset.supportArt === 'orbital' &&
              bar.bWeapon.dataset.supportArt === 'bombing' &&
              ui.pb.querySelector('.deck-support-glyph path').getAttribute('d') !==
                bar.bWeapon.querySelector('.deck-support-glyph path').getAttribute('d'))
        };
      });
      assert(
        support.weapon && support.orbital && support.rightRail && support.glyph && support.distinct,
        `Support row hosts the native weapon, orbital control and charge: ${JSON.stringify(support)}`
      );
      const corner = f.locator('.deck-corner-controls');
      const menu = corner.locator('[data-component="B_OPTION_T"]'),
        cameraTile = corner.locator('[data-quick-tool="camera"]');
      const retreat = corner.locator('[data-component="B_RETREAT"]');
      const [menuBox, retreatBox, cameraBox] = await Promise.all([menu.boundingBox(), retreat.boundingBox(), cameraTile.boundingBox()]);
      assert(
        menuBox.x < retreatBox.x && retreatBox.x < cameraBox.x && menuBox.width > cameraBox.width,
        'Menu, Retreat, and Camera appear in that order'
      );
      assert.equal(await retreat.locator('.deck-map-glyph').count(), 1);
      assert.equal(await retreat.locator('.deck-action-caption').count(), 0);
      assert.equal(await dock.locator('.deck-order-grid [data-component="B_REINFORCEMENT"]:visible').count(), 0);
      const target = dock.locator('.deck-target-picker > summary');
      const targetOrder = dock.locator('.deck-target-orders > [data-component="C_BUTTON00"]');
      assert.equal(await dock.locator('.deck-order-grid > [data-component="C_BUTTON00"]').count(), 0);
      const armedBefore = await frame.evaluate(() => game.ui.armed);
      await target.press('Enter');
      assert(await targetOrder.isVisible(), 'Targeting discloses the original Attack control');
      assert(await targetOrder.locator('[data-action-scene="attack"]').isVisible());
      if (mode === 'space' && (await dock.locator('.deck-target-orders select').count()))
        assert(
          await dock.locator('.deck-target-orders [data-action-scene="hardpoints"]').isVisible(),
          'Hardpoint priority has its own illustration'
        );
      assert.equal(await frame.evaluate(() => game.ui.armed), armedBefore, 'Opening Targeting does not arm Attack');
      await targetOrder.press('Escape');
      assert(
        !(await targetOrder.isVisible()) && (await target.evaluate(n => n === document.activeElement)),
        'Escape closes Targeting and restores focus'
      );
      const attackMove = dock.locator('.deck-order-grid > [data-component="C_BUTTON01"]');
      const controlHelp = projector.locator('.deck-projector-control-help');
      await page.mouse.move(640, 240);
      await attackMove.focus();
      await controlHelp.filter({ hasText: 'engage enemies along the way' }).waitFor({ timeout: 7000 });
      assert(await attackMove.evaluate(n => n.matches(':focus-visible')), 'Keyboard focus shows order help without arming the order');
      assert.equal(await frame.evaluate(() => game.ui.armed), armedBefore);
      await target.click();
      await targetOrder.click();
      assert.equal(await frame.evaluate(() => game.ui.armed), 'attack');
      assert(!(await targetOrder.isVisible()), 'Choosing Attack closes Targeting');
      await frame.evaluate(() => game.ui.arm(null));
      await attackMove.click();
      assert.equal(await frame.evaluate(() => game.ui.armed), 'attackmove');
      await frame.evaluate(() => game.ui.arm(null));
      assert.equal(await attackMove.locator('.deck-action-caption').textContent(), 'Atk-Mv');
      const ping = dock.locator('.deck-utility-grid > [data-component="B_SPECIAL_WEAPON2"]');
      assert(!(await ping.isVisible()), 'Team Ping does not occupy a single-player cell');
      const setPing = value =>
        frame.evaluate(ready => {
          const g = game,
            bar = g.ui.bar;
          if (ready === null) {
            delete g.teamPingAvailable;
            delete g.beaconReady;
          } else {
            g.teamPingAvailable = () => true;
            g.beaconReady = () => ready;
          }
          bar.commandDeck.updateBattleTools();
          bar.refresh();
        }, value);
      try {
        await setPing(false);
        assert(
          (await ping.isVisible()) && (await ping.evaluate(n => n.classList.contains('dis'))),
          'Cooldown leaves Team Ping in its utility slot'
        );
        assert.equal(await ping.getAttribute('aria-label'), 'Team Ping');
        assert(await ping.locator('[data-action-scene="beacon"]').isVisible(), 'Team Ping has a distinct beacon scene');
        if (mode === 'space') {
          const position = dock.locator('.deck-position-picker > summary');
          const waypoints = dock.locator('.deck-position-orders [data-quick-tool="waypoints"]');
          await position.click();
          for (const [component, scene] of [
            ['C_BUTTON04', 'stop'],
            ['C_BUTTON05', 'guard']
          ]) {
            const choice = dock.locator(`.deck-position-orders > [data-component="${component}"]`);
            if (await choice.isVisible()) assert(await choice.locator(`[data-action-scene="${scene}"]`).isVisible());
          }
          assert(await waypoints.locator('[data-action-scene="edit-waypoints"]').isVisible());
          await waypoints.click();
          assert(await f.locator('#deck-quick-waypoints').isVisible(), 'Position keeps the waypoint editor reachable');
          await page.keyboard.press('Escape');
          assert(await waypoints.evaluate(n => n === document.activeElement));
          await waypoints.press('Escape');
          assert(await position.evaluate(n => n === document.activeElement));
        }
        await setPing(true);
        await ping.click();
        assert.equal(await frame.evaluate(() => game.ui.armed), 'beacon', 'Team Ping uses native arming without placing a beacon');
        await ping.click();
        assert.equal(await frame.evaluate(() => game.ui.armed), null, 'Toggling Team Ping again cancels arming');
      } finally {
        await setPing(null);
      }
      if (mode === 'land') {
        // Exercise presentation only. The skirmish does not have a campaign retreat coordinator.
        try {
          await frame.evaluate(() => {
            game.retreatWarning = () => 'No friendly reinforcement zone. Units may be lost if you retreat.';
          });
          await retreat.hover();
          await controlHelp.filter({ hasText: 'No friendly reinforcement zone' }).waitFor();
          assert.equal(await retreat.getAttribute('data-evacuation-risk'), '');
        } finally {
          await frame.evaluate(() => {
            delete game.retreatWarning;
          });
        }
      }
      await attackMove.hover();
      await signal('preview');
      await controlHelp.filter({ hasText: 'engage enemies along the way' }).waitFor({ timeout: 7000 });
      assert.match(await projector.locator('.deck-projector-control-name').innerText(), /attack move/i);
      await page.mouse.move(640, 240);
      await attackMove.evaluate(n => n.blur());
      await cameraTile.hover();
      await projector
        .locator('.deck-projector-control-name')
        .filter({ hasText: /Battle camera/i })
        .waitFor({ timeout: 7000 });
      await signal('preview');
      await frame.evaluate(() => {
        const source = document.querySelector('#messages');
        window.__mountedBattleMessages = source;
        game.ui.bar.showHint('HUD acceptance: incoming transmission', 8, true);
        game.message('HUD acceptance: battlefield update', 'good');
      });
      assert.equal(await notices.locator('.deck-comms-heading').innerText(), 'INCOMING TRANSMISSION');
      assert.equal(await notices.locator('.deck-projector-advisor').innerText(), 'HUD acceptance: incoming transmission');
      assert.match(await notices.locator('#messages').innerText(), /battlefield update/);
      const droid = notices.locator('.deck-comms-droid');
      await droid.evaluate(img => img.decode());
      assert.equal(await droid.evaluate(n => getComputedStyle(n).animationName), 'none');
      assert.equal(await notices.locator('.deck-comms-heading').evaluate(n => getComputedStyle(n).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      assert.equal(await droid.evaluate(n => getComputedStyle(n).animationName), 'deck-transmit');
      assert.equal(await notices.locator('.deck-comms-heading').evaluate(n => getComputedStyle(n).animationName), 'deck-signal-lock');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const hasSpeaker = await frame.evaluate(async () => {
        const [{ iconNameFor }, { iconUrl }, { loadTextureCanvas }] = await Promise.all([
          import('/js/game/hud.js'),
          import('/js/icons.js'),
          import('/js/dds.js')
        ]);
        const icon = iconNameFor(game.ui.selection[0].type),
          name = 'Field speaker';
        const available = !!icon && (!!iconUrl(icon) || !!(await loadTextureCanvas(icon, { maxEdge: 96 }).catch(() => null)));
        game.message('HUD acceptance: field report', '', '', 15000, { icon, name });
        return available;
      });
      const speaker = notices.getByAltText('Field speaker');
      if (hasSpeaker) await speaker.evaluate(img => img.decode(), null, { timeout: 6000 });
      else assert(profile !== 'stock' && (await droid.isVisible()), 'Workshop source without mounted portrait keeps its droid fallback');
      assert.match(await notices.locator('#messages').innerText(), /field report/);
      await frame.evaluate(
        ({ domain, profile }) => {
          // Clear test lines before evidence capture. Replay the native opening copy if it has already faded.
          const feed = window.__mountedBattleMessages;
          for (const line of [...feed.children]) if (line.textContent.startsWith('HUD acceptance:')) line.remove();
          game.ui.bar.showHint('', 0);
          if (domain === 'land' && profile === 'stock') {
            const text = 'Take reinforcement points with infantry, build your own command center, destroy the enemy command center.';
            if (!feed.textContent.includes(text)) game.message(text, '', '', 45000);
          }
        },
        { domain: mode, profile }
      );
      await signal('preview');
      assert.match(await projector.locator('#encyc').innerText(), /Battle camera/i);
      await page.mouse.move(640, 240);
      await signal('selection');
      await frame.evaluate(() => {
        const ui = game.ui;
        window.__projectorSelection = [...ui.selection];
        ui.select([]);
        ui.bar.refresh();
      });
      await signal('idle');
      await frame.evaluate(() => {
        game.ui.select(window.__projectorSelection);
        delete window.__projectorSelection;
        game.ui.bar.refresh();
      });
      await signal('selection');
      const lead = await frame.evaluate(async () => {
        const { db } = await import('/js/gamedata.js');
        const t = game.ui.selection[0].type;
        return db.t(t.str('Text_ID')) || t.name.replaceAll('_', ' ');
      });
      assert.equal(await projector.locator('.deck-selection-name').innerText(), lead);
      assert.doesNotMatch(await projector.locator('.deck-selection-name').innerText(), /units selected|multiple units/i);
      assert.equal(
        await projector
          .locator('.deck-selection-stats dt')
          .filter({ hasText: /health|shields/i })
          .count(),
        0
      );
      for (const pane of [projector, notices]) {
        const glow = await pane.locator('.deck-projector-stage').evaluate(n => {
          const beam = getComputedStyle(n, '::before');
          return [beam.backgroundImage, beam.maskImage, getComputedStyle(n.parentElement, '::after').content];
        });
        assert(
          glow[0].includes('conic-gradient') && glow[1].includes('120deg') && glow[1].includes('60deg') && glow[2] === '""',
          `Each hologram has an emitter and a glow with fading sides: ${glow}`
        );
      }
      await frame.evaluate(() => {
        // Exercise presentation using the mounted objective list; no orders or save are issued.
        const story = game.tacticalStory;
        if (!story) throw Error('Expected a mounted tactical story host');
        if (!story.objectives?.add) return;
        const list = story.objectives;
        list.add('HUD_ACCEPTANCE_ACTIVE', false, 'Hold the objective (1/2)');
        list.add('HUD_ACCEPTANCE_COMPLETE', false, 'Secure the relay');
        list.complete('HUD_ACCEPTANCE_COMPLETE');
        list.setDisplay(true);
      });
      const hasObjectiveList = await frame.evaluate(() => !!game.tacticalStory?.objectives?.add);
      if (hasObjectiveList) {
        const tracker = f.locator('.deck-objectives');
        await tracker.getByText('Hold the objective (1/2)', { exact: true }).waitFor({ timeout: 5000 });
        assert(
          await tracker.evaluate(
            n =>
              getComputedStyle(n, '::before').backgroundImage.includes('conic-gradient') &&
              getComputedStyle(n, '::before').maskImage.startsWith('radial-gradient') &&
              getComputedStyle(n, '::before').filter.includes('blur') &&
              getComputedStyle(n, '::after').clipPath.startsWith('polygon(')
          ),
          'Objective rows have a softly angled beam and left emitter'
        );
        await tracker.getByText('Mission details', { exact: true }).press('Enter');
        assert(await tracker.getByText('Secure the relay', { exact: true }).isVisible(), 'Completed goals are accessible from the tracker');
        await tracker.getByText('Mission details', { exact: true }).press('Enter');
        assert(await frame.evaluate(() => game.paused), 'Expanding objective details does not resume or issue an order');
      }
      await page.screenshot({ path: join(evidence, 'hologram-selection-1280.png') });
      const roster = await frame.evaluate(() => {
        const minimap = document.querySelector('#cmdbar #minimap'),
          map = minimap.getBoundingClientRect(),
          shown = n => {
            const b = n?.getBoundingClientRect(),
              cs = n && getComputedStyle(n);
            return (
              !!b && b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0' && !n.hidden
            );
          },
          cards = [];
        for (const slot of game.ui.bar.slots) {
          const el = slot.el,
            item = slot.item;
          if (!item?.unit || item.build || !el.classList.contains('on') || !shown(el)) continue;
          const r = el.getBoundingClientRect(),
            rail =
              el.querySelector(':scope > .hbar.hp') ||
              [...document.querySelectorAll('#cmdbar .hbar.hp')].find(n => {
                const b = n.getBoundingClientRect();
                return b.width > 0 && b.left >= r.left - 2 && b.right <= r.right + 2;
              }),
            rb = rail?.getBoundingClientRect(),
            badge = el.querySelector(':scope > .deck-unit-class'),
            bb = badge?.getBoundingClientRect();
          cards.push({
            id: item.unit.id,
            left: r.left,
            right: r.right,
            width: r.width,
            height: r.height,
            top: r.top,
            bottom: r.bottom,
            rail: rb ? { top: rb.top, bottom: rb.bottom, width: rb.width, clip: getComputedStyle(rail).clipPath } : null,
            railShown: !!rb && rb.width > 0 && rb.height > 0,
            badge: bb && shown(badge) ? { top: bb.top, bottom: bb.bottom, width: bb.width, height: bb.height } : null
          });
        }
        const groups = [...document.querySelectorAll('#cmdbar .deck-roster-group')],
          labels = [...document.querySelectorAll('#cmdbar .deck-roster-group-label')].filter(shown);
        cards.sort((a, b) => a.left - b.left);
        return {
          map: { width: map.width, height: map.height },
          cards,
          groups: groups.length,
          groupCards: groups.filter(g => g.querySelector('.deck-roster-group-cards .hslot.on')).length,
          labels: labels.length,
          poses: new Set(
            [...document.querySelectorAll('.deck-cards [data-carousel-slot]')].map(n => n.style.getPropertyValue('--carousel-transform'))
          ).size,
          racks: [...document.querySelectorAll('.deck-unit-abilities')].map(rack => {
            const card = rack.parentElement.querySelector('.hslot.on').getBoundingClientRect(),
              r = rack.getBoundingClientRect();
            return {
              alignment: Math.max(Math.abs(r.left - card.left), Math.abs(r.right - card.right)),
              recipients: (game.ui.bar.abilityButtons || []).filter(rec => rec.b.parentNode === rack).map(rec => rec.units.length)
            };
          })
        };
      });
      assert(roster.cards.length >= 1, 'The diamond roster shows the selected unit cards');
      assert.equal(roster.labels, 0, `No visual roster group label is painted: ${roster.labels}`);
      assert(roster.groups >= 1, 'The roster group wrappers are retained');
      assert(roster.groupCards >= 1, 'Retained group wrappers still hold the selected cards');
      assert(roster.poses >= 3, 'Carousel gives the center and outer sockets distinct poses');
      if (sharedFixture) {
        const glyph = await frame.evaluate(() => {
          const button = document.querySelector('.deck-unit-abilities .hab:has(.deck-ability-glyph, .deck-ability-image)');
          const icon = button?.querySelector('.deck-ability-glyph, .deck-ability-image');
          if (!icon) return null;
          const a = button.getBoundingClientRect(),
            b = icon.getBoundingClientRect();
          return {
            error: Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2),
            shadow: getComputedStyle(button).boxShadow,
            source: button.dataset.deckAbilityArt
          };
        });
        assert(
          glyph && ['shared', 'mounted'].includes(glyph.source) && glyph.error < 1 && glyph.shadow === 'none',
          `Center a shared or mounted illustration without an underline: ${JSON.stringify(glyph)}`
        );
        assert(
          roster.racks.length >= (mode === 'land' ? 2 : 1) && roster.racks.every(r => r.alignment < 4 && r.recipients.every(n => n === 1)),
          `Each matching card has one-card-wide controls scoped to its own unit: ${JSON.stringify(roster.racks)}`
        );
      }
      for (const card of roster.cards) {
        assert(card.width > 0 && card.height > 0, `Card ${card.id} is laid out`);
        assert(card.width <= card.height + 2, `Card ${card.id} stays a compact portrait: ${card.width}x${card.height}`);
        assert(
          card.height <= roster.map.height + 1,
          `Card ${card.id} stays within the radar height: ${card.height} vs ${roster.map.height}`
        );
        assert(card.railShown, `Card ${card.id} keeps its live health rail`);
        assert(card.rail.width >= card.width * 0.6, `Card ${card.id} health rail spans the card: ${card.rail.width} vs ${card.width}`);
        assert(
          Math.abs(card.rail.top - card.top) < 2 && card.rail.clip.startsWith('polygon('),
          `Card ${card.id} health is flush with the chamfered top edge`
        );
        if (card.badge) {
          assert(card.badge.width >= card.width * 0.62, 'The larger class badge fills most of the card width');
          assert(card.badge.top >= card.top + card.height * 0.5, `Card ${card.id} class badge sits low`);
          assert(
            card.badge.top < card.bottom + 1 && card.badge.bottom >= card.bottom - 6,
            `Card ${card.id} class badge overlaps the lower edge: ${card.badge.top}..${card.badge.bottom} vs ${card.bottom}`
          );
        }
      }
      // Narrow vs wide: the strip keeps the right flank and original playback at both widths.
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await frame.waitForFunction(w => innerWidth === w, width);
        await settle();
        const flap = await frame.evaluate(() => {
          const root = document.querySelector('#cmdbar[data-diamond-radar]'),
            strip = document.querySelector('#cmdbar .deck-map-controls'),
            pauseNode = strip?.querySelector('[data-component="B_PLAY_PAUSE_T"]'),
            r = strip?.getBoundingClientRect(),
            cs = strip && getComputedStyle(strip),
            map = document.querySelector('#cmdbar #minimap'),
            mr = map?.getBoundingClientRect(),
            bezel = root.querySelector('.deck-bezel-rim'),
            bezelMatrix = bezel.getScreenCTM().inverse(),
            encloses = (shape, x, y) => shape.isPointInFill(new DOMPoint(x, y).matrixTransform(bezelMatrix)),
            tile = n => {
              const b = n.getBoundingClientRect(),
                x = b.x + b.width / 2,
                y = b.y + b.height / 2;
              return {
                x,
                y,
                width: b.width,
                key: n.dataset.component || n.dataset.quickTool || (n.classList.contains('deck-plan-toggle') ? 'planner' : ''),
                gap:
                  (Math.abs(x - (r.x + r.width / 2)) + Math.abs(y - (r.y + r.height / 2)) - r.height / 2) / Math.SQRT2 - n.offsetHeight / 2,
                inside:
                  b.left >= -0.2 &&
                  b.right <= innerWidth + 0.2 &&
                  b.bottom <= innerHeight + 0.2 &&
                  n.contains(document.elementFromPoint(x, y)),
                padded: [-1, 1].every(sx =>
                  [-1, 1].every(sy => {
                    const u = sx * (n.offsetWidth / 2 + 1.5),
                      v = sy * (n.offsetHeight / 2 + 1.5);
                    const dir = n.parentElement.classList.contains('deck-map-tools') ? 1 : -1;
                    const pod = root.querySelector(dir === 1 ? '.deck-bezel-layer-pod' : '.deck-bezel-playback-pod');
                    return encloses(pod, x + (u - dir * v) * Math.SQRT1_2, y + (dir * u + v) * Math.SQRT1_2);
                  })
                ),
                separator: getComputedStyle(n).borderInlineEndWidth
              };
            };
          return {
            diamond: !!root,
            wide: root?.hasAttribute('data-battle-line-wide') ?? null,
            strip: r ? { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom } : null,
            shown: !!r && r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden',
            onScreen: !!r && r.x >= -1 && r.right <= innerWidth + 1 && r.y >= -1 && r.bottom <= 801,
            playback: !!pauseNode && strip.contains(pauseNode),
            northTicks: (() => {
              const north = root.querySelector('.deck-radar-north');
              return (
                getComputedStyle(north).clipPath === 'none' &&
                north.getAttribute('aria-label') === 'Tactical north' &&
                getComputedStyle(north, '::before').rotate === '-45deg' &&
                getComputedStyle(north, '::after').rotate === '45deg' &&
                Math.abs(north.getBoundingClientRect().bottom - bezel.getBoundingClientRect().top) <= 9
              );
            })(),
            thinBezel: (() => {
              const frame = bezel.getBBox(),
                seat = root.querySelector('.deck-bezel-seat').getBBox();
              const insets = [
                seat.x - frame.x,
                seat.y - frame.y,
                frame.x + frame.width - seat.x - seat.width,
                frame.y + frame.height - seat.y - seat.height
              ];
              return (
                insets.every(pad => pad > 2 && pad < 4 && Math.abs(pad - insets[0]) < 0.2) &&
                bezel.getAttribute('d').split('L').length === 4
              );
            })(),
            labels: [...root.querySelectorAll('.deck-slope-name, .deck-slope-era')].map(n => {
              const b = n.getBoundingClientRect(),
                angle = n.classList.contains('deck-slope-name') ? -1 : 1;
              const plate = root.querySelector(angle === -1 ? '.deck-bezel-planet-plate' : '.deck-bezel-era-plate');
              const corners = [-1, 1].flatMap(i =>
                [-1, 1].map(j => {
                  const x = (i * n.offsetWidth) / 2,
                    y = (j * n.offsetHeight) / 2;
                  return [b.x + b.width / 2 + (x - angle * y) * Math.SQRT1_2, b.y + b.height / 2 + (angle * x + y) * Math.SQRT1_2];
                })
              );
              return {
                text: n.textContent,
                title: n.dataset.swrTip || n.title,
                ellipsis: getComputedStyle(n).textOverflow,
                corners,
                fits: corners.every(([x, y]) => encloses(plate, x, y))
              };
            }),
            mapCenter: mr.x + mr.width / 2,
            wings: [
              Array.from(strip.querySelectorAll('.deck-map-tools > .deck-quick-tile'), tile),
              Array.from(
                strip.querySelectorAll(
                  '.deck-map-playback > [data-deck-action]:not([hidden]), .deck-map-playback > .deck-plan-toggle:not([hidden])'
                ),
                tile
              ).sort((a, b) => a.y - b.y)
            ],
            mapShown: !!mr && mr.width > 0 && mr.height > 0 && mr.right <= innerWidth + 1
          };
        });
        assert(flap.diamond, `The diamond radar root survives ${width}px`);
        assert(flap.shown && flap.onScreen, `The map/playback strip stays on screen at ${width}px: ${JSON.stringify(flap.strip)}`);
        assert(flap.mapShown, `The diamond minimap stays on screen at ${width}px`);
        assert(flap.playback, `Original playback stays inside the map strip at ${width}px`);
        assert(
          flap.northTicks &&
            flap.thinBezel &&
            flap.labels.every(label => label.fits && label.text === label.title && label.ellipsis === 'ellipsis'),
          `A thin diamond, engraved labels and flush north ticks at ${width}px: ${JSON.stringify(flap)}`
        );
        const bayFit = await frame.evaluate(() => {
          const bay = document.querySelector('#cmdbar .deck-cards'),
            card = bay.querySelector('.hslot.on:not(.build)'),
            slot = bay.querySelector('.deck-roster-socket:not([hidden])'),
            stage = document.querySelector('.deck-projector-notices'),
            commands = document.querySelector('.shared-command-deck').getBoundingClientRect(),
            pop = document.querySelector('[data-resource="population"]').getBoundingClientRect(),
            badge = card.querySelector('.deck-unit-class').getBoundingClientRect();
          const r = card.getBoundingClientRect(),
            b = bay.getBoundingClientRect(),
            h = stage.getBoundingClientRect();
          const units = [...bay.querySelectorAll('.hslot.on:not(.build)')].map(n => n.getBoundingClientRect());
          const center = (Math.min(...units.map(n => n.left)) + Math.max(...units.map(n => n.right))) / 2;
          const empty = bay.querySelector('.deck-roster-socket:not([hidden]):not([data-available])');
          const radar = document.querySelector('.deck-map-controls').getBoundingClientRect();
          const wide = bay.closest('#cmdbar').hasAttribute('data-battle-line-wide');
          const expectedAxis = wide ? (radar.right + commands.left) / 2 : (commands.left + commands.right) / 2;
          const banks = document.querySelector('.deck-command-banks');
          const utilities = banks.querySelector('.deck-utility-grid');
          const orders = banks.querySelector('.deck-order-grid');
          const ur = utilities.getBoundingClientRect(),
            or = orders.getBoundingClientRect();
          const cells = grid =>
            [getComputedStyle(grid).gridTemplateColumns, getComputedStyle(grid).gridTemplateRows].map(s => s.split(' ').length);
          // Two independently framed inset boxes: the credits readout is the only thing above
          // the pair, and each bank wrapper owns its own heading and slot grid inside one
          // visible frame instead of sharing a single title row and a hairline divider.
          const creditsLine = banks.querySelector(':scope > .deck-command-credits');
          const pair = banks.querySelector(':scope > .deck-bank-pair');
          const alpha = color => {
            const match = /rgba?\(([^)]+)\)/.exec(color || '');
            if (!match) return 1;
            const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
            return parts.length > 3 ? parts[3] : 1;
          };
          const edge = node => {
            const cs = getComputedStyle(node),
              sides = ['Top', 'Right', 'Bottom', 'Left'];
            return {
              borders: sides.every(
                side =>
                  parseFloat(cs[`border${side}Width`]) >= 0.5 &&
                  cs[`border${side}Style`] !== 'none' &&
                  alpha(cs[`border${side}Color`]) > 0.05
              ),
              outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 0.5 && alpha(cs.outlineColor) > 0.05,
              shadow: cs.boxShadow !== 'none',
              painted: cs.backgroundImage !== 'none' || alpha(cs.backgroundColor) > 0.02
            };
          };
          const bankBoxes = [...(pair?.querySelectorAll(':scope > .deck-bank') || [])]
            .map(node => {
              const cs = getComputedStyle(node),
                label = node.querySelector(':scope > .deck-bank-label'),
                grid = node.querySelector(':scope > .deck-order-grid, :scope > .deck-utility-grid'),
                box = node.getBoundingClientRect(),
                labelBox = label?.getBoundingClientRect(),
                gridBox = grid?.getBoundingClientRect(),
                frame = edge(node);
              return {
                bank: label?.dataset.bank || '',
                label: (label?.textContent || '').trim(),
                labelShown:
                  !!labelBox && labelBox.width > 0 && labelBox.height > 0 && getComputedStyle(label).visibility !== 'hidden',
                grid: grid?.classList.contains('deck-order-grid') ? 'orders' : grid ? 'utilities' : '',
                box: { top: box.top, right: box.right, bottom: box.bottom, left: box.left, width: box.width, height: box.height },
                framed: frame.borders || frame.outline || frame.shadow,
                opaque: frame.painted,
                labelAbove: !!labelBox && !!gridBox && gridBox.top >= labelBox.bottom - 0.5,
                contained:
                  !!labelBox &&
                  labelBox.top >= box.top + 0.5 &&
                  labelBox.left >= box.left - 0.5 &&
                  labelBox.right <= box.right + 0.5 &&
                  !!gridBox &&
                  gridBox.bottom <= box.bottom + 0.5 &&
                  gridBox.left >= box.left - 0.5 &&
                  gridBox.right <= box.right + 0.5
              };
            })
            .sort((a, b) => a.box.left - b.box.left);
          // Tile captions stay in the DOM but are no longer drawn: the projector names the
          // field the player is looking at, so painted caption text would be a second label.
          const captions = [...banks.querySelectorAll('.deck-action-caption')].map(n => {
            const box = n.getBoundingClientRect(),
              tile = n.parentElement;
            return {
              text: (n.textContent || '').trim(),
              painted:
                (n.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true) &&
                box.width > 0 &&
                box.height > 0,
              hiddenFromAssistiveTech: n.getAttribute('aria-hidden') === 'true',
              tileName: (
                tile?.dataset.deckCommandName ||
                tile?.getAttribute('aria-label') ||
                tile?.getAttribute('title') ||
                tile?.dataset.swrTip ||
                ''
              ).trim()
            };
          });
          const artTiles = [
            ...banks.querySelectorAll(
              '[data-utility-tile], .deck-utility-grid > details > summary, .deck-utility-grid > .deck-quick-tile, .deck-order-grid > [data-deck-action]'
            )
          ].filter(n => n.getBoundingClientRect().width > 0);
          const bankArt = artTiles.map(n => {
            const svg = n.querySelector('svg[data-action-scene]');
            if (svg)
              return {
                scene: svg.dataset.actionScene,
                art: svg.getBoundingClientRect().width > 0 && svg.querySelectorAll('path').length === 3
              };
            const background = getComputedStyle(n, '::after').backgroundImage;
            return {
              scene: n.dataset.utilityTile,
              art: background.startsWith('url(') && (decodeURIComponent(background).match(/<path /g) || []).length === 3
            };
          });
          const clock = document.querySelector('.deck-battle-clock');
          const clockStyle = getComputedStyle(clock);
          return {
            height: card.offsetHeight,
            slotHeight: slot.offsetHeight,
            badgeOverhang: badge.bottom - r.bottom,
            firstCardVisible: r.left >= b.left - 4 && r.right <= b.right + 4,
            centerError: Math.abs(center - (b.left + b.right) / 2),
            unavailableDimmed: !empty || Number(getComputedStyle(empty).opacity) <= 0.1,
            popOutside: pop.top >= badge.bottom - 0.5 && pop.bottom <= innerHeight,
            cardAligned: (() => {
              const pitch =
                parseFloat(getComputedStyle(card).width) + parseFloat(getComputedStyle(bay).getPropertyValue('--roster-gutter'));
              return Math.abs(b.width / pitch - Math.round(b.width / pitch)) < 0.02;
            })(),
            clearOfTools: b.right <= commands.left + 0.1 || h.top >= commands.bottom - 0.1,
            glowAnchored: Math.abs(h.bottom - (b.top + parseFloat(getComputedStyle(bay).paddingTop) - 2)) < 1,
            signalAxisError: Math.abs(expectedAxis - (h.left + h.right) / 2),
            rosterAxisError: Math.abs(expectedAxis - (b.left + b.right) / 2),
            readableWidth: h.width >= Math.min(180, commands.width - 0.5),
            captions,
            bankArt,
            utilities: cells(utilities),
            orders: cells(orders),
            banks: {
              pair: !!pair && pair.parentElement === banks,
              creditsLine: !!creditsLine && creditsLine.parentElement === banks,
              legacyTitles: !!banks.querySelector('.deck-command-titles'),
              gridOutsideBank: !!banks.querySelector(':scope > .deck-order-grid, :scope > .deck-utility-grid'),
              wrappers: bankBoxes.length,
              boxes: bankBoxes,
              gap: bankBoxes.length === 2 ? bankBoxes[1].box.left - bankBoxes[0].box.right : -1,
              aligned: bankBoxes.length === 2 && Math.abs(bankBoxes[0].box.top - bankBoxes[1].box.top) < 1
            },
            creditsTopLine: (() => {
              const credit = document.querySelector('#cmdbar [data-resource="credits"]'),
                lineBox = creditsLine?.getBoundingClientRect(),
                pairBox = pair?.getBoundingClientRect(),
                creditBox = credit?.getBoundingClientRect();
              return {
                creditsInside: !!credit && !!creditsLine && creditsLine.contains(credit),
                creditShown: !!creditBox && creditBox.width > 0 && creditBox.height > 0,
                above: !!lineBox && !!pairBox && lineBox.bottom <= pairBox.top + 1,
                creditContained:
                  !!creditBox &&
                  !!lineBox &&
                  creditBox.top >= lineBox.top - 0.5 &&
                  creditBox.bottom <= lineBox.bottom + 0.5
              };
            })(),
            insets: {
              left: ur.left - commands.left,
              right: commands.right - or.right,
              bottom: commands.bottom - Math.max(ur.bottom, or.bottom)
            },
            clockInstrument:
              clockStyle.clipPath.startsWith('polygon(') &&
              clockStyle.fontVariantNumeric.includes('tabular-nums') &&
              clockStyle.pointerEvents === 'none'
          };
        });
        const scenes = bayFit.bankArt.map(({ scene }) => scene);
        assert(
          scenes.length >= 5 && bayFit.bankArt.every(({ scene, art }) => scene && art) && new Set(scenes).size === scenes.length,
          `Visible command bank controls have distinct illustrated faces at ${width}px: ${JSON.stringify(bayFit.bankArt)}`
        );
        const expectedCard = width > 540 ? 84 : 56;
        assert(
          Math.abs(bayFit.height - expectedCard) < 1 && Math.abs(bayFit.height - bayFit.slotHeight) < 1,
          `Restore portrait size without shrinking sockets at ${width}px: ${JSON.stringify(bayFit)}`
        );
        assert(
          bayFit.signalAxisError < 1 &&
            bayFit.rosterAxisError < 1 &&
            bayFit.readableWidth &&
            bayFit.cardAligned &&
            bayFit.firstCardVisible &&
            bayFit.centerError < 2.5 &&
            bayFit.unavailableDimmed &&
            bayFit.clearOfTools &&
            bayFit.glowAnchored &&
            bayFit.popOutside &&
            bayFit.badgeOverhang > 10,
          `Roster, signal and dock share a center without squashing the copy at ${width}px: ${JSON.stringify(bayFit)}`
        );
        assert.deepEqual(bayFit.utilities, [2, 4]);
        assert.deepEqual(bayFit.orders, [4, 3]);
        assert(
          bayFit.banks.pair &&
            bayFit.banks.creditsLine &&
            !bayFit.banks.legacyTitles &&
            !bayFit.banks.gridOutsideBank &&
            bayFit.banks.wrappers === 2,
          `One credits line above one pair of bank wrappers at ${width}px: ${JSON.stringify(bayFit.banks)}`
        );
        const banks = bayFit.banks.boxes;
        assert(
          bayFit.banks.aligned &&
            bayFit.banks.gap >= 1 &&
            banks.every(bank => bank.framed && bank.labelShown && bank.labelAbove && bank.contained) &&
            banks.map(bank => bank.bank).sort().join() === 'orders,utilities' &&
            banks.map(bank => bank.grid).sort().join() === 'orders,utilities' &&
            banks.every(bank => bank.label.toLowerCase() === bank.bank),
          `Each bank frames its own heading and grid as a separate inset box at ${width}px: ${JSON.stringify(bayFit.banks)}`
        );
        assert(
          bayFit.creditsTopLine.creditsInside &&
            bayFit.creditsTopLine.creditShown &&
            bayFit.creditsTopLine.above &&
            bayFit.creditsTopLine.creditContained,
          `Credits keep the compact top line above the bank pair at ${width}px: ${JSON.stringify(bayFit.creditsTopLine)}`
        );
        assert(
          bayFit.captions.length > 0 &&
            bayFit.captions.some(caption => caption.text === 'Move') &&
            bayFit.captions.every(caption => caption.text && !caption.painted),
          `Tile captions stay in the DOM but are not drawn; the projector names the focused tile at ${width}px: ${JSON.stringify(bayFit.captions)}`
        );
        assert(
          bayFit.clockInstrument,
          `The battle clock keeps its instrument face at ${width}px: ${JSON.stringify(bayFit.clockInstrument)}`
        );
        const { left, right, bottom } = bayFit.insets;
        assert(
          bottom >= 5 && Math.abs(bottom - left) <= 4 && Math.abs(bottom - right) <= 4,
          `Bottom inset matches the side clearances at ${width}px: ${JSON.stringify(bayFit.insets)}`
        );
        assert.equal(flap.wings[0].length, 5, 'Five separate tactical controls follow the left flank');
        if (mode === 'space')
          assert(
            flap.wings[1].some(tile => tile.key === 'planner'),
            'The paused planner fits in the playback bank'
          );
        if (profile === '1397421866') {
          const name = flap.labels[0].text;
          assert(/kuat/i.test(name) && name.length > 12, `Use the full mounted Workshop caption: ${name}`);
        }
        const play = flap.wings[1].find(n => n.key === 'B_PLAY_PAUSE_T'),
          speed = flap.wings[1].find(n => n.key === 'B_FAST_FORWARD_T');
        assert(
          play?.width >= (width < 600 ? 42 : 57) && speed?.width >= 24 && play.width > speed.width && speed.x < play.x && speed.y > play.y,
          `Prominent playback and smaller speed share the right rail: ${JSON.stringify(flap.wings[1])}`
        );
        for (const [i, wing] of flap.wings.entries()) {
          assert(
            wing.length >= 2 &&
              wing.every(p => p.inside && p.padded && p.separator === '1px' && (i ? p.x > flap.mapCenter : p.x < flap.mapCenter)),
            `Clickable diamond tiles stay on flank ${i} at ${width}px: ${JSON.stringify(wing)}`
          );
          assert(
            wing.every(p => p.gap >= -5),
            `Rails leave the drawable chart clear at ${width}px: ${JSON.stringify(wing)}`
          );
          if (i) continue;
          for (let j = 1; j < wing.length; ++j) {
            const dx = wing[j].x - wing[j - 1].x,
              dy = wing[j].y - wing[j - 1].y;
            assert(dy > 4 && Math.abs(dx - dy) < 1, `Layer controls trace the sloping map edge at ${width}px`);
          }
        }
        await page.screenshot({ path: join(evidence, `roster-comms-${width}.png`) });
        const scrollFit = await frame.evaluate(async () => {
          const row = document.querySelector('#cmdbar .deck-cards');
          const last = row.querySelector('.deck-roster-socket:not([hidden]):last-child');
          const start = row.scrollLeft;
          const flush = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const check = () => {
            const b = row.getBoundingClientRect();
            const cells = [...row.querySelectorAll('[data-carousel-slot]')];
            const bounds = cells.map(n => n.getBoundingClientRect()).sort((a, b) => a.left - b.left);
            const facesFit = bounds.every(
              (c, i) => (!i || c.left > bounds[i - 1].right - 0.5) && c.top >= b.top - 0.5 && c.bottom <= b.bottom + 0.5
            );
            const controlsFit = cells
              .flatMap(n => [...n.querySelectorAll('.deck-unit-class, .deck-unit-abilities, .deck-ship-count')])
              .every(n => {
                const r = n.getBoundingClientRect();
                return !r.height || (r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5);
              });
            return facesFit && controlsFit;
          };
          const atRest = check(),
            extent = row.scrollWidth;
          if (!last || extent <= row.clientWidth + 1) return atRest;
          row.scrollTo({ left: extent, behavior: 'instant' });
          await flush();
          const r = last.getBoundingClientRect(),
            b = row.getBoundingClientRect();
          const atEdge = check() && row.scrollWidth === extent && r.right <= b.right + 0.5 && b.right - r.right < 13 && r.left >= b.left;
          row.scrollTo({ left: start, behavior: 'instant' });
          await flush();
          return atRest && atEdge;
        });
        assert(
          scrollFit,
          `Carousel faces, badges and abilities do not clip or overlap; the last socket can scroll fully into view at ${width}px`
        );
        await assertChart();
        const nw = await clickAt(...points[3]),
          se = await clickAt(...points[4]);
        assert(nw[0] < se[0] && nw[1] > se[1], `Opposite map corners lead to the right quadrant at ${width}px`);
        assert.equal(flap.wide, width > 600, `Only the wide layout carries data-battle-line-wide at ${width}px`);
        await page.screenshot({ path: join(evidence, `diamond-${width}.png`) });
      }
      if (mode === 'space') {
        // Guarantee two matching mounted ships even when the opening fleet has
        // no duplicate type. A second type tests narrowing to the stack.
        const fixture = await frame.evaluate(() => {
          const { ui, world } = game;
          const all = Array.from(world.selectables()).filter(u => u.player === ui.player && (u.isMobile || u.isSquad) && !u.dead);
          const lead = all.find(u => u.abilities?.length && all.some(other => other.type !== u.type)) || all[0];
          const other = all.find(u => u.type !== lead.type);
          const duplicate = world.spawn(lead.type, ui.player, lead.x + 240, lead.y + 240, 0);
          window.__shipStackSelection = [...ui.selection];
          ui.select([lead, duplicate, ...(other ? [other] : [])], false);
          ui.bar.refresh();
          return { ids: [lead.id, duplicate.id], ability: !!duplicate.abilities?.length };
        });
        const count = f.locator('.deck-ship-count');
        const stack = f.locator('.deck-card-slot:has(> .deck-ship-count)');
        const picker = f.locator('.deck-ship-picker');
        assert.equal(await count.count(), 1, 'Matching ships share one count and one card');
        assert.equal(await count.textContent(), '2');
        const face = stack.locator('.hslot.on');
        const selectionIds = () => frame.evaluate(() => game.ui.selection.map(u => u.id));
        const before = await selectionIds();
        for (const width of [1280, 390]) {
          await page.setViewportSize({ width, height: 800 });
          await frame.waitForFunction(w => innerWidth === w, width);
          await settle();
          const countFits = await count.evaluate(button => {
            const portrait = button.parentElement.querySelector('.hslot.on');
            const p = portrait.getBoundingClientRect(),
              n = button.getBoundingClientRect();
            const rail = portrait.querySelector('.hbar.hp').getBoundingClientRect();
            const hit = document.elementFromPoint(n.x + n.width / 2, n.y + n.height / 2);
            return n.left >= p.left && n.right <= p.right && n.top >= rail.bottom && n.bottom <= p.bottom && hit === button;
          });
          assert(countFits, `Count fits inside the portrait below its health rail and remains clickable at ${width}px`);
          await page.screenshot({ path: join(evidence, `ship-stacks-${width}.png`) });
        }
        await count.click();
        assert(await picker.isVisible());
        assert.equal(await picker.locator('button').count(), 2);
        await page.screenshot({ path: join(evidence, 'ship-stack-members-390.png') });
        assert.deepEqual(await selectionIds(), before, 'Browsing the members changes no selection');
        await picker.locator('button').first().press('Escape');
        assert(!(await picker.isVisible()) && (await count.evaluate(n => n === document.activeElement)));
        await face.click();
        assert.deepEqual(await selectionIds(), fixture.ids, 'Portrait selects exactly the ships represented by its count');
        await count.press('Enter');
        await picker.locator('button').last().press('Enter');
        assert.deepEqual(await selectionIds(), fixture.ids.slice(1), 'Choosing a member selects only that ship');
        await settle();
        assert.equal(await count.count(), 0);
        if (fixture.ability) {
          assert((await f.locator('.deck-card-slot .deck-unit-abilities .hab').count()) > 0);
          assert(
            await frame.evaluate(
              id => game.ui.bar.abilityButtons.every(rec => rec.units.length === 1 && rec.units[0].id === id),
              fixture.ids[1]
            )
          );
        }
        await frame.evaluate(() => {
          game.ui.select(window.__shipStackSelection, false);
          game.ui.bar.refresh();
          delete window.__shipStackSelection;
        });
      } else {
        assert.equal(await f.locator('.deck-ship-count').count(), 0, 'Land retains individual cards');
      }
      // Restore Compact: the same native node returns to its rectangular input.
      await page.setViewportSize({ width: 1280, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, 1280);
      await settle();
      const reserve = await frame.evaluate(domain => {
        const { ui, world } = game,
          bar = ui.bar,
          p = bar.player;
        const t = ui.selection.find(u => u.type)?.type;
        if (!t) throw Error('Use a native selected type as a disposable reserve');
        p.reinforcements.splice(0, p.reinforcements.length, t);
        if (domain === 'land') world.popOverride = p.pop + Math.max(2, world.popOf(t) + 1);
        bar.refresh();
        return {
          initial: p.reinforcements.length,
          name: t.name,
          spent: p.credits,
          room: Math.floor(bar.world.popRoom?.(p) ?? p.popCap - p.pop)
        };
      }, mode);
      const deploy = dock.locator('.deck-deployment'),
        add = dock.getByRole('button', { name: 'Call reinforcements', exact: true });
      const info = await frame.evaluate(() => {
        const root = document.querySelector('#cmdbar'),
          bay = root.querySelector('.deck-cards'),
          selected = bay.querySelectorAll('.hslot.on:not(.build)').length;
        const sockets = [...bay.querySelectorAll('.deck-roster-socket:not([hidden]), .deck-roster-add')];
        const clock = root.querySelector('.deck-battle-clock'),
          r = clock.getBoundingClientRect(),
          pop = root.querySelector('[data-resource="population"] .ht'),
          credits = root.querySelector('[data-resource="credits"] .ht');
        return {
          selected,
          slots: sockets.length,
          ready: sockets.filter(n => n.hasAttribute('data-available')).length,
          sameShape: getComputedStyle(sockets[0]).clipPath === getComputedStyle(bay.querySelector('.hslot.on'), '::before').clipPath,
          clock: clock.textContent,
          clockCentered: Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2,
          population: pop?.textContent,
          popEmbellishment: (() => {
            const panel = bay.closest('.shared-command-context').getBoundingClientRect(),
              badge = pop.parentElement.getBoundingClientRect();
            return Math.abs(panel.left + panel.width / 2 - badge.left - badge.width / 2) < 1.5 && badge.width < 85 && badge.height < 20;
          })(),
          credits: credits?.textContent,
          frameless: getComputedStyle(root.querySelector('.deck-projector-notices')).borderTopWidth === '0px'
        };
      });
      assert(
        info.selected + info.slots === 10 && info.sameShape && info.popEmbellishment,
        `Ten card-shaped positions and centered population badge: ${JSON.stringify(info)}`
      );
      assert.equal(info.ready, Math.min(info.slots, Math.max(0, reserve.room)), 'Only headroom is lit');
      const vacancy = dock.locator('.deck-roster-socket[data-available]:not([hidden]):enabled').first();
      if (await vacancy.count()) {
        await vacancy.click();
        assert(await deploy.isVisible(), 'A lit empty slot opens the native reserve inventory');
        assert(await frame.evaluate(() => !game.ui.placing), 'A slot opens the inventory without arming placement');
        await deploy.getByRole('button', { name: 'Orders', exact: true }).press('Escape');
        assert(await vacancy.evaluate(n => n === document.activeElement), 'Closing the picker returns focus to the vacancy');
      }
      assert(
        info.clockCentered && /^\d+:\d{2}$/.test(info.clock) && /^\d+\/\d+$/.test(info.population) && info.credits && info.frameless,
        `Live readouts and frameless hologram: ${JSON.stringify(info)}`
      );
      await add.click();
      assert(await deploy.isVisible());
      assert.equal(await deploy.locator('.deck-deployment-count').first().innerText(), '1');
      const reserveState = () =>
        frame.evaluate(() => ({
          count: game.ui.bar.player.reinforcements.length,
          credits: game.ui.bar.player.credits,
          armed: !!game.ui.placing
        }));
      assert.deepEqual(await reserveState(), { count: reserve.initial, credits: reserve.spent, armed: false });
      await deploy.getByRole('button', { name: 'Orders', exact: true }).press('Escape');
      assert(!(await deploy.isVisible()) && (await add.evaluate(n => document.activeElement === n)));
      assert.deepEqual(await reserveState(), { count: reserve.initial, credits: reserve.spent, armed: false });
      await add.click();
      const pick = deploy.locator('.deck-deployment-tile:enabled').first();
      if (await pick.count()) {
        await pick.press('Enter');
        assert.deepEqual(await reserveState(), { count: 1, credits: reserve.spent, armed: true });
        if (mode === 'land') {
          const target = await frame.evaluate(async () => {
            const { Vector3 } = await import('three');
            const { world, me, ui } = game;
            const type = ui.placing;
            const points = world.points.filter(p => p.reinforce && p.side === me);
            for (const { x, y } of points)
              for (const dx of [0, -95, 95])
                for (const dy of [-65, 65, 0]) {
                  if (world.cantReinforce(me, type.name, x + dx, y + dy)) continue;
                  Object.assign(game.view, { x: x + dx, y: y + dy });
                  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                  const p = new Vector3(game.view.x, game.view.y, game.camera.position.z).project(game.camera);
                  // The center ray is aimed at the view pivot on the terrain.
                  if (Number.isFinite(p.x)) return [innerWidth / 2, innerHeight / 2];
                }
            return null;
          });
          assert(target, 'The mounted stock map provides a legal reinforcement location');
          await page.mouse.click(...target);
          await frame.waitForFunction(() => game.ui.bar.player.reinforcements.length === 0);
          await add.click();
          assert(await deploy.getByRole('button', { name: /0 remaining/ }).isDisabled(), 'Exhausted reserves stay listed but disabled');
          await deploy.getByRole('button', { name: 'Orders', exact: true }).press('Escape');
        } else {
          await page.keyboard.press('Escape');
          assert.deepEqual(await reserveState(), { count: 1, credits: reserve.spent, armed: false });
        }
      } else assert.equal(mode, 'space', 'Land fixture supplies a reserve within cap');
      if (mode === 'land' && profile === 'stock') {
        const factory = await frame.evaluate(() => {
          const { world: w, me, ui } = game;
          w.popOverride = w.popUsed(me) + 4;
          const b = ui.view.units.find(q => q.side === me && q.type.name === 'E_Ground_Barracks');
          if (!b) throw Error('Expected stock Kuat barracks');
          ui.select([b]);
          ui.bar.refresh();
          return { squads: w.squads.length, ready: ui.bar.player.reinforcements.length };
        });
        assert(await deploy.getByText('Build units', { exact: true }).isVisible());
        await deploy
          .getByRole('button', { name: /stormtrooper/i })
          .first()
          .click();
        await frame.waitForFunction(() => game.world.queues[game.me].units.length > 0);
        await frame.evaluate(() => {
          const w = game.world,
            q = w.queues[game.me].units[0];
          w.updateEconomy(q.left + 0.1);
          game.ui.bar.refresh();
        });
        assert(
          await frame.evaluate(
            before =>
              game.world.squads.length === before.squads &&
              game.ui.bar.player.reinforcements.length === before.ready + 1 &&
              !game.ui.placing,
            factory
          ),
          'The stock barracks retains its native queue-to-reserve rule'
        );
        const ready = dock.getByRole('button', { name: /^Deploy .* · 1 ready/ });
        await ready.waitFor({ timeout: 5000 });
        await ready.click();
        assert.equal((await reserveState()).armed, true, 'The ready card enters native placement directly');
        await page.keyboard.press('Escape');
        assert.equal((await reserveState()).armed, false, 'Escaping placement leaves the ready unit in reserve');
      }
      await layoutField('Deck layout', 'battleline', 'stacked');
      await settle();
      assert.equal(await f.locator('#cmdbar[data-diamond-radar]').count(), 0, 'Compact removes the diamond radar root');
      const compactRestore = await frame.evaluate(() => {
        const minimap = document.querySelector('#cmdbar #minimap');
        return {
          sameNode: minimap === window.__diamondNative,
          panes: document.querySelectorAll('#cmdbar[data-diamond-radar] .deck-radar-north').length,
          layers: Object.keys(game.ui.tacticalDesk.layers || {}).sort()
        };
      });
      assert(compactRestore.sameNode, 'Compact keeps the same native minimap node');
      assert(
        await frame.evaluate(() => {
          const messages = document.getElementById('messages');
          const { weapon, orbital, charge } = window.__nativeSupport;
          return (
            messages === window.__mountedBattleMessages &&
            !messages.closest('.deck-projector') &&
            game.ui.bar.bWeapon === weapon &&
            !weapon.closest('.deck-support') &&
            !orbital?.closest('.deck-support') &&
            !charge?.closest('.deck-support')
          );
        }),
        'Compact restores the same live announcements region to its native host'
      );
      assert(
        Math.abs(deltaAngle((await bearing()).rendered, authoredBearing.rendered)) < 0.025,
        'Compact restores the authored camera bearing'
      );
      assert.equal(compactRestore.panes, 0, 'Compact removes the diamond pane');
      assert.deepEqual(compactRestore.layers, ['contacts', 'objectives', 'orders', 'zones'], 'Compact keeps the mounted layer state');
      const restoredCompactBox = await mapNode.boundingBox();
      assert(
        restoredCompactBox &&
          Math.abs(restoredCompactBox.x - compactBox.x) < 1 &&
          Math.abs(restoredCompactBox.y - compactBox.y) < 1 &&
          Math.abs(restoredCompactBox.width - compactBox.width) < 1 &&
          Math.abs(restoredCompactBox.height - compactBox.height) < 1,
        `Compact restores the rectangular minimap rect: ${JSON.stringify(restoredCompactBox)} vs ${JSON.stringify(compactBox)}`
      );
      const compactAgain = await seed();
      for (const [i, pos] of compactAgain.entries())
        assert(
          distance(pos, compact[i]) <= Math.max(2, 0.02 * travel),
          `Compact click ${i} matches the rectangular reference: ${pos} vs ${compact[i]}`
        );
      await page.screenshot({ path: join(evidence, 'diamond-compact-restore.png') });
      // Restore Mod interface: the same node returns to its authored parent and rect.
      await layoutField('Presentation', 'shared', 'original');
      await settle();
      assert.equal(await f.locator('#cmdbar[data-tactical-dock]').count(), 0, 'Mod interface removes the tactical dock');
      const mod = await frame.evaluate(() => {
        const minimap = document.querySelector('#minimap');
        return {
          sameNode: minimap === window.__diamondNative,
          home: minimap?.parentNode === window.__diamondHome,
          parent: minimap?.parentElement?.id || '',
          diamonds: document.querySelectorAll('#cmdbar[data-diamond-radar]').length,
          panes: document.querySelectorAll('#cmdbar[data-diamond-radar] .deck-radar-north').length
        };
      });
      assert(mod.sameNode, 'Mod interface keeps the same native minimap node');
      assert(
        Math.abs(deltaAngle((await bearing()).rendered, authoredBearing.rendered)) < 0.025,
        'Mod interface restores the authored camera bearing'
      );
      assert(mod.home, 'Mod interface returns the minimap to its authored parent');
      assert.equal(mod.parent, 'cmdbar', `Mod interface keeps the authored #cmdbar parent: ${mod.parent}`);
      assert.equal(mod.diamonds, 0, 'Mod interface leaves no diamond radar root');
      assert.equal(mod.panes, 0, 'Mod interface leaves no diamond pane');
      const restoredBox = await mapNode.boundingBox();
      assert(
        restoredBox &&
          Math.abs(restoredBox.x - initial.rect.x) < 1 &&
          Math.abs(restoredBox.y - initial.rect.y) < 1 &&
          Math.abs(restoredBox.width - initial.rect.width) < 1 &&
          Math.abs(restoredBox.height - initial.rect.height) < 1,
        `Mod interface restores the authored minimap rect: ${JSON.stringify(restoredBox)} vs ${JSON.stringify(initial.rect)}`
      );
      const modAgain = await seed();
      for (const [i, pos] of modAgain.entries())
        assert(
          distance(pos, authored[i]) <= Math.max(2, 0.02 * travel),
          `Mod click ${i} matches the authored reference: ${pos} vs ${authored[i]}`
        );
      await expectPauseUi(true, 'restored Mod interface');
      await page.screenshot({ path: join(evidence, 'diamond-mod-restore.png') });
      await frame.evaluate(() => {
        delete window.__diamondNative;
        delete window.__diamondHome;
        delete window.__diamondPlayback;
      });
      assert.deepEqual(errors, []);
      const receipt = await frame.evaluate(async () => {
        const { loadContent } = await import('/js/content.js');
        const { edition, mods } = await loadContent(),
          r = game.renderer;
        const engine = game.gpuOn ? game.gpu : r?.renderer || r;
        return {
          edition,
          loadOrder: mods.map(m => m.workshop),
          mapFile: game.setup.mapFile,
          backend: engine?.isFiberRenderer
            ? 'fiber'
            : engine?.isWebGLRenderer
              ? 'webgl'
              : engine && (game.gpuOn || engine === r.gpu)
                ? 'webgpu'
                : 'unknown'
        };
      });
      console.log(
        `PASS: Battle line diamond HUD, ${profile} Kuat ${mode}, 1280/390px: live flanks, slope captions, projector priorities and idle recovery, flush cards, pause stacking, Compact/Mod restoration; per-card ability fixture ${sharedFixture ? 'verified' : 'not available in opening roster'}. ${evidence}`,
        JSON.stringify(receipt)
      );
      return;
    }
    if (pausePlanOnly) {
      // The docked pause plan: Battle line owns the disclosure in its map strip, drafts land
      // under the command banks, and resume sends the drafted orders through the real
      // dispatcher. The original .tactical-plan stays out of the way there and returns in
      // Compact, sharing the same live TacticalPlan state throughout.
      await layoutField('Presentation', null, 'shared');
      await layoutField('Deck layout', null, 'battleline');
      await pauseBattle();
      const planToggle = dock.locator('.deck-map-playback > button.deck-plan-toggle'),
        planDrafts = dock.locator('.deck-plan-drafts'),
        planState = () =>
          frame.evaluate(() => {
            const plan = game.ui.tacticalPlan,
              node = plan.node,
              toggle = document.querySelector('#cmdbar .deck-map-playback > button.deck-plan-toggle'),
              drafts = document.querySelector('#cmdbar .deck-plan-drafts'),
              banks = document.querySelector('#cmdbar .deck-command-banks'),
              box = toggle?.getBoundingClientRect(),
              draftsBox = drafts?.getBoundingClientRect();
            return {
              samePlan: game.ui.bar?.commandDeck?.tacticalPlan === plan,
              label: toggle?.getAttribute('aria-label') ?? null,
              pressed: toggle?.getAttribute('aria-pressed') ?? null,
              controls: toggle?.getAttribute('aria-controls') ?? null,
              toggleShown: !!box?.width && !!box?.height && !toggle.hidden,
              open: node.open,
              docked: node.hasAttribute('data-docked'),
              nodeShown: getComputedStyle(node).display !== 'none',
              afterBanks: !!banks && banks.nextElementSibling === drafts,
              draftsShown: !!draftsBox?.width && !!draftsBox?.height && !drafts.hidden,
              rows: drafts?.querySelectorAll('ol > li').length ?? 0,
              sameList: drafts?.querySelector('ol') === plan.list,
              summary: drafts?.querySelector(':scope > strong')?.textContent ?? '',
              count: toggle?.querySelector('.deck-plan-count')?.textContent ?? '',
              buttons: [...(drafts?.querySelectorAll('ol > li') || [])].map(li =>
                [...li.querySelectorAll('button')].map(b => `${b.textContent}:${b.disabled}`)
              ),
              orders: plan.orders.map(o => ({ attack: !!o.attack, x: o.x, y: o.y, u: o.u })),
              paused: game.paused,
              time: game.world.time
            };
          });
      await settle();
      const initial = await planState();
      assert(initial.samePlan, 'The docked plan tile drives the mounted TacticalPlan');
      assert.equal(initial.label, 'Plan moves while paused', `The plan tile keeps its accessible name: ${initial.label}`);
      assert.equal(initial.pressed, 'false', 'The plan tile starts unpressed');
      assert.equal(initial.controls, 'deck-plan-drafts', 'The plan tile names the draft list it controls');
      assert(initial.toggleShown, 'The plan tile is reachable in the Battle line map strip');
      assert(initial.docked, 'Battle line docks the plan disclosure');
      assert(!initial.nodeShown, 'Battle line hides the original .tactical-plan');
      assert.equal(initial.open, false, 'The docked plan starts closed');
      assert(initial.afterBanks, 'The draft list sits directly after the command banks');
      assert.equal(initial.draftsShown, false, 'No draft list appears before a draft exists');
      assert.equal(initial.rows, 0, 'The plan starts with no drafts');
      assert.equal(initial.orders.length, 0, 'The mounted plan starts with no drafts');
      // Only paused: the same tile hides while the battle runs, and no draft list lingers.
      await pause.click();
      await frame.waitForFunction(() => !game.paused, null, { timeout: 5000 });
      await settle();
      const live = await planState();
      assert.equal(live.paused, false, 'Resume leaves the battle running');
      assert(!live.toggleShown, 'The plan tile only appears while paused');
      assert(!live.draftsShown, 'No draft list appears while running');
      await pauseBattle();
      await settle();
      // Open with the real tile, then draft with real mouse orders: a plain right click and
      // a Ctrl+right click for the attack move.
      await planToggle.click();
      await settle();
      const opened = await planState();
      assert.equal(opened.pressed, 'true', 'Clicking the plan tile presses it');
      assert.equal(opened.open, true, 'The plan tile enables draft capture');
      assert(await dock.locator('.deck-plan-guide').isVisible(), 'Active planning explains how to draft without a tab');
      const draft = await frame.evaluate(() => {
        const g = game,
          w = g.world,
          ui = g.ui,
          mine = (w.squads || w.units).filter(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad)),
          unit = mine.find(u => !u.queue?.length) || mine[0];
        if (!unit) throw Error('Expected a movable space unit to draft with');
        ui.select([unit]);
        ui.bar?.refresh?.();
        const canvas = ui.r.dom,
          rect = canvas.getBoundingClientRect(),
          points = [];
        for (let row = 3; row <= 13 && points.length < 2; row++)
          for (let col = 4; col <= 16 && points.length < 2; col++) {
            const x = Math.round(rect.left + (rect.width * col) / 20),
              y = Math.round(rect.top + (rect.height * row) / 20);
            if (document.elementFromPoint(x, y) !== canvas || ui.contextShipAt(x, y)) continue;
            const p = ui.r.pickGround(x, y);
            if (!p || p.x < w.min.x || p.x > w.max.x || p.y < w.min.y || p.y > w.max.y) continue;
            if (Math.hypot(p.x - unit.x, p.y - unit.y) < 350 || points.some(q => Math.hypot(q.wx - p.x, q.wy - p.y) < 350)) continue;
            points.push({ x, y, wx: p.x, wy: p.y });
          }
        if (points.length < 2) throw Error('Expected two clear ground points for the drafts');
        window.__planUnit = unit;
        return { id: unit.id, order: unit.order?.kind ?? null, time: w.time, points };
      });
      const bounds = await page.locator('#game').boundingBox(),
        screen = i => [bounds.x + draft.points[i].x, bounds.y + draft.points[i].y];
      await page.mouse.click(...screen(0), { button: 'right' });
      await page.keyboard.down('Control');
      await page.mouse.click(...screen(1), { button: 'right' });
      await page.keyboard.up('Control');
      await settle();
      const drafted = await planState(),
        nativeOrder = await frame.evaluate(id => {
          const u = (game.world.squads || game.world.units).find(x => x.id === id);
          return { kind: u?.order?.kind ?? null, queue: u?.queue?.length ?? 0 };
        }, draft.id);
      assert.equal(drafted.orders.length, 2, `Two real mouse orders become drafts: ${JSON.stringify(drafted.orders)}`);
      assert.equal(drafted.orders[0].attack, false, 'The plain right click drafts a move');
      assert.equal(drafted.orders[1].attack, true, 'The Ctrl+right click drafts an attack move');
      assert(
        drafted.orders.every(o => o.u.includes(draft.id)),
        `Both drafts keep the selected unit: ${JSON.stringify(drafted.orders.map(o => o.u))}`
      );
      assert(Math.abs(drafted.orders[0].x - draft.points[0].wx) < 5, 'The first draft uses the clicked ground point');
      assert(Math.abs(drafted.orders[1].x - draft.points[1].wx) < 5, 'The attack move uses its clicked ground point');
      assert.equal(drafted.pressed, 'true', 'The plan stays pressed while drafting');
      assert.equal(drafted.count, '2', `The tile reports both drafts: ${drafted.count}`);
      assert.equal(drafted.summary, '2 draft moves · send on resume', `The list names its drafts: ${drafted.summary}`);
      assert(drafted.draftsShown, 'The draft list appears once a draft exists');
      assert(!(await dock.locator('.deck-plan-guide').isVisible()), 'The draft list replaces the empty planning instruction');
      assert.equal(drafted.rows, 2, 'The draft list shows one row per draft');
      assert(drafted.sameList, 'The docked list is the mounted plan list');
      assert(drafted.afterBanks, 'The draft list stays directly after the command banks');
      assert.deepEqual(
        drafted.buttons,
        [
          ['Earlier:true', 'Remove:false'],
          ['Earlier:false', 'Remove:false']
        ],
        `Each draft row carries Earlier and Remove: ${JSON.stringify(drafted.buttons)}`
      );
      assert.equal(nativeOrder.kind, draft.order, 'Drafting sends the native unit no order');
      assert.equal(nativeOrder.queue, 0, 'Drafting queues nothing on the native unit');
      assert.equal(drafted.time, draft.time, 'Drafting does not step the paused simulation');
      await page.screenshot({ path: join(evidence, 'pause-plan-1280.png') });
      await page.setViewportSize({ width: 390, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, 390);
      await settle();
      const narrow = await planState();
      assert(narrow.toggleShown, 'The plan tile stays reachable at 390px');
      assert(narrow.draftsShown && narrow.rows === 2, `The draft list stays readable at 390px: ${JSON.stringify(narrow)}`);
      const narrowRows = await frame.evaluate(() =>
        [...document.querySelectorAll('#cmdbar .deck-plan-drafts ol > li')].map(li => ({
          height: li.getBoundingClientRect().height,
          buttons: [...li.querySelectorAll('button')].map(b => b.getBoundingClientRect().width)
        }))
      );
      assert(
        narrowRows.length === 2 && narrowRows.every(r => r.height > 10 && r.buttons.every(w => w > 0)),
        `Both draft rows keep visible controls at 390px: ${JSON.stringify(narrowRows)}`
      );
      await page.screenshot({ path: join(evidence, 'pause-plan-390.png') });
      await page.setViewportSize({ width: 1280, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, 1280);
      await settle();
      // A selection change must not fire, drop or misroute the drafts.
      const picked = await frame.evaluate(id => {
        const ui = game.ui,
          w = game.world,
          other = (w.squads || w.units).filter(u => !u.dead && u.player === ui.player && u.id !== id)[0];
        if (!other) return null;
        ui.select([other]);
        ui.bar?.refresh?.();
        return other.id;
      }, draft.id);
      if (picked != null) {
        await settle();
        const switched = await planState();
        assert.equal(switched.orders.length, 2, 'Changing the selection leaves both drafts intact');
        assert(switched.draftsShown && switched.rows === 2, 'Changing the selection keeps the draft list');
        assert.equal(switched.time, draft.time, 'Changing the selection issues no orders');
        await frame.evaluate(id => {
          const ui = game.ui,
            u = (game.world.squads || game.world.units).find(x => x.id === id);
          if (u) ui.select([u]);
          ui.bar?.refresh?.();
        }, draft.id);
        await settle();
        const restored = await planState();
        assert.equal(restored.orders.length, 2, 'Reselecting the planned unit keeps both drafts');
        assert.equal(restored.time, draft.time, 'Reselecting the planned unit issues no orders');
      }
      // Turning planning off keeps the drafts visible but lets new orders flow natively.
      await planToggle.click();
      await settle();
      const closed = await planState();
      assert.equal(closed.pressed, 'false', 'Toggling the plan off clears the pressed state');
      assert.equal(closed.open, false, 'Toggling the plan off closes the disclosure');
      assert(closed.draftsShown && closed.rows === 2, 'Draft moves stay listed after planning is turned off');
      const nativeMove = await frame.evaluate(id => {
        const ui = game.ui,
          w = game.world,
          other = (w.squads || w.units).find(u => !u.dead && u.player === ui.player && u.id !== id);
        if (!other) return null;
        const x = (w.min.x + w.max.x) / 2,
          y = (w.min.y + w.max.y) / 2;
        game.command({ c: 'move', u: [other.id], x, y });
        return { id: other.id, kind: other.order?.kind ?? null, x: other.order?.x ?? null, x0: x, mirrored: !!game.mirror };
      }, draft.id);
      if (nativeMove && !nativeMove.mirrored) {
        assert.equal(nativeMove.kind, 'move', 'With planning off a move reaches the native unit');
        assert(Math.abs(nativeMove.x - nativeMove.x0) < 1, 'The native unit takes the exact commanded point');
      }
      assert.equal((await planState()).orders.length, 2, 'A native order does not touch the kept drafts');
      await planToggle.click();
      await settle();
      const reopened = await planState();
      assert.equal(reopened.pressed, 'true', 'Reopening the plan presses the tile again');
      assert.equal(reopened.orders.length, 2, 'Reopening keeps the same two drafts');
      // The real resume must dispatch the drafts: first order direct, the rest as waypoints.
      await frame.evaluate(() => {
        window.__planDispatch = { calls: [], command: game.command };
        game.command = (...args) => {
          window.__planDispatch.calls.push(args[0]);
          return window.__planDispatch.command.apply(game, args);
        };
      });
      await pause.click();
      await frame.waitForFunction(
        id => {
          const u = (game.world.squads || game.world.units).find(x => x.id === id);
          return !game.paused && u?.order?.kind === 'move' && u.queue?.length;
        },
        draft.id,
        { timeout: 15000 }
      );
      const resumed = await frame.evaluate(id => {
        const u = (game.world.squads || game.world.units).find(x => x.id === id),
          calls = window.__planDispatch.calls.filter(c => c && (c.u || []).includes(id)),
          drafts = document.querySelector('#cmdbar .deck-plan-drafts');
        return {
          calls: calls.map(c => ({ c: c.c, attack: !!c.attack, waypoint: !!c.waypoint, u: c.u, x: c.x, y: c.y })),
          order: u?.order ? { kind: u.order.kind, x: u.order.x, y: u.order.y } : null,
          queue: (u?.queue || []).map(q => ({ x: q.x, y: q.y })),
          left: game.ui.tacticalPlan.orders.length,
          draftsShown: !!drafts && !drafts.hidden && !!drafts.getBoundingClientRect().width
        };
      }, draft.id);
      assert.equal(resumed.calls.length, 2, `Resume dispatches both drafts: ${JSON.stringify(resumed.calls)}`);
      assert.equal(resumed.calls[0].c, 'move', 'The first draft resumes as a move');
      assert.equal(resumed.calls[0].waypoint, false, 'The first draft is the unit order, not a waypoint');
      assert.equal(resumed.calls[0].attack, false, 'The first draft keeps its plain move');
      assert(
        Math.abs(resumed.calls[0].x - drafted.orders[0].x) < 1e-6 && Math.abs(resumed.calls[0].y - drafted.orders[0].y) < 1e-6,
        `The first draft dispatches its drafted point: ${JSON.stringify(resumed.calls[0])}`
      );
      assert.equal(resumed.calls[1].c, 'move', 'The second draft resumes as a move');
      assert.equal(resumed.calls[1].waypoint, true, 'The second draft resumes as a waypoint');
      assert.equal(resumed.calls[1].attack, true, 'The attack move keeps its flag on resume');
      assert(
        Math.abs(resumed.calls[1].x - drafted.orders[1].x) < 1e-6 && Math.abs(resumed.calls[1].y - drafted.orders[1].y) < 1e-6,
        `The waypoint dispatches its drafted point: ${JSON.stringify(resumed.calls[1])}`
      );
      assert.equal(resumed.order?.kind, 'move', `The resumed unit takes the first order: ${JSON.stringify(resumed.order)}`);
      assert(Math.abs(resumed.order.x - drafted.orders[0].x) < 1, 'The resumed order targets the first draft');
      assert(
        resumed.queue.length >= 1 && Math.abs(resumed.queue[0].x - drafted.orders[1].x) < 1,
        `The second draft queues as the next waypoint: ${JSON.stringify(resumed.queue)}`
      );
      assert.equal(resumed.left, 0, 'Sent drafts leave the plan');
      assert(!resumed.draftsShown, 'The empty draft list disappears on resume');
      await frame.evaluate(() => {
        if (!window.__planDispatch) return;
        game.command = window.__planDispatch.command;
        delete window.__planDispatch;
      });
      await pauseBattle();
      await settle();
      // Two fresh real commands prove the docked Earlier/Remove controls edit the same list.
      const redrafted = await frame.evaluate(() => {
        const ui = game.ui,
          w = game.world,
          mine = (w.squads || w.units).filter(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad)),
          u = window.__planUnit && mine.includes(window.__planUnit) ? window.__planUnit : mine[0];
        window.__planUnit = u;
        ui.select([u]);
        const x = u.x + 140,
          y = u.y + 60;
        const first = game.command({ c: 'move', u: [u.id], x, y });
        const second = game.command({ c: 'move', u: [u.id], x: x + 160, y: y - 90 });
        return { captured: first === null && second === null, orders: ui.tacticalPlan.orders.map(o => o.x) };
      });
      assert(redrafted.captured, 'A re-paused plan captures new real commands again');
      assert.equal(redrafted.orders.length, 2, 'Two new commands become drafts');
      const beforeEarlier = await frame.evaluate(() => game.ui.tacticalPlan.orders.map(o => o.x));
      await planDrafts.locator('ol > li').nth(1).getByRole('button', { name: 'Earlier', exact: true }).click();
      await settle();
      const afterEarlier = await frame.evaluate(() => ({
        x: game.ui.tacticalPlan.orders.map(o => o.x),
        rows: document.querySelectorAll('#cmdbar .deck-plan-drafts ol > li').length,
        focus: document.activeElement?.textContent ?? '',
        inList: !!document.activeElement?.closest('#cmdbar .deck-plan-drafts')
      }));
      assert.equal(afterEarlier.x[0], beforeEarlier[1], 'Earlier moves the second draft ahead');
      assert.equal(afterEarlier.x[1], beforeEarlier[0], 'Earlier keeps the first draft behind it');
      assert.equal(afterEarlier.rows, 2, 'Reordering keeps both rows');
      assert(
        afterEarlier.inList && ['Earlier', 'Remove'].includes(afterEarlier.focus),
        `Reordering keeps keyboard focus on a draft control: ${afterEarlier.focus}`
      );
      await planDrafts.locator('ol > li').nth(1).getByRole('button', { name: 'Remove', exact: true }).click();
      await settle();
      const afterRemove = await planState();
      assert.equal(afterRemove.orders.length, 1, 'Remove drops one draft');
      assert.equal(afterRemove.rows, 1, 'Remove drops one row');
      assert.equal(afterRemove.summary, '1 draft move · send on resume', `The list renames one draft: ${afterRemove.summary}`);
      // Compact restores the original disclosure on the same state, without the docked tile.
      await frame.evaluate(() => {
        window.__planRef = game.ui.tacticalPlan;
      });
      await layoutField('Deck layout', 'battleline', 'stacked');
      const compactPlan = await frame.evaluate(() => {
        const ui = game.ui,
          plan = ui.tacticalPlan,
          node = plan.node,
          shell = node.parentElement;
        return {
          same: window.__planRef === plan,
          sameDeck: ui.bar?.commandDeck?.tacticalPlan === plan,
          docked: node.hasAttribute('data-docked'),
          hidden: node.hidden,
          display: getComputedStyle(node).display,
          summary: node.querySelector(':scope > summary')?.textContent ?? '',
          listInNode: node.contains(plan.list),
          rows: node.querySelectorAll('ol > li').length,
          orders: plan.orders.length,
          open: node.open,
          shell: shell ? `${shell.className}:${shell.id}` : '',
          toggles: document.querySelectorAll('#cmdbar .deck-map-playback > button.deck-plan-toggle').length,
          drafts: document.querySelectorAll('#cmdbar .deck-plan-drafts').length
        };
      });
      assert(compactPlan.same && compactPlan.sameDeck, 'Compact keeps the same TacticalPlan instance');
      assert.equal(compactPlan.docked, false, 'Compact restores the original .tactical-plan disclosure');
      assert.equal(compactPlan.hidden, false, 'Compact shows the original .tactical-plan again');
      assert.notEqual(compactPlan.display, 'none', 'Compact gives the original disclosure its display back');
      assert.equal(compactPlan.summary, 'Plan moves while paused', `Compact keeps the original summary: ${compactPlan.summary}`);
      assert(compactPlan.listInNode, 'Compact returns the ordered list to the original disclosure');
      assert.equal(compactPlan.rows, 1, 'Compact keeps the drafted row');
      assert.equal(compactPlan.orders, 1, 'Compact keeps the drafted order');
      assert.equal(compactPlan.open, true, 'Compact keeps the open state on the same disclosure');
      assert.equal(compactPlan.toggles, 0, 'Compact removes the docked plan tile');
      assert.equal(compactPlan.drafts, 0, 'Compact releases the docked draft list');
      await page.screenshot({ path: join(evidence, 'pause-plan-compact.png') });
      // Re-docking proves the same state survives both directions, then the docked Remove
      // clears the last draft so the focused run leaves no queued plan behind.
      await layoutField('Deck layout', 'stacked', 'battleline');
      await settle();
      const redocked = await planState();
      assert.equal(redocked.pressed, 'true', 'Re-docking keeps the plan pressed');
      assert(redocked.draftsShown && redocked.rows === 1, 'Re-docking returns the kept draft to the docked list');
      await planDrafts.getByRole('button', { name: 'Remove', exact: true }).click();
      await settle();
      const cleared = await planState();
      assert.equal(cleared.orders.length, 0, 'The docked Remove clears the last draft');
      assert(!cleared.draftsShown, 'The empty draft list disappears again');
      await planToggle.click();
      await settle();
      assert.equal((await planState()).pressed, 'false', 'The plan tile closes cleanly');
      await frame.evaluate(() => {
        delete window.__planRef;
        delete window.__planUnit;
      });
      await layoutField('Presentation', 'shared', 'original');
      assert.equal(await dock.count(), 0, 'The original HUD removes the docked plan');
      assert.deepEqual(errors, []);
      console.log(
        `PASS: docked pause plan, ${profile} Kuat ${mode}, 1280/390px: paused-only tile opens the mounted plan, real mouse move and Ctrl+attack move draft under the command banks with the native unit untouched, selection changes and planning off keep the drafts, resume dispatches the first order and the waypoint, docked Earlier/Remove edit the same list, and Compact restores the original disclosure on the same state. ${evidence}`
      );
      return;
    }
    await layoutField('Presentation', 'original', 'shared');
    await dock.waitFor();
    await checkMap();
    await page.screenshot({ path: join(evidence, 'shared.png') });
    let toolsBefore = null;
    if (battleLine) {
      toolsBefore = await toolsProbe();
      await layoutField('Deck layout', 'stacked', 'battleline');
      assert(await dock.evaluate(n => n.hasAttribute('data-battle-line-wide')));
      await checkMapControls();
      await checkCornerControls();
      await checkBattleLineChrome();
      if (battleLineSmoke) {
        assert(await native.evaluate(node => node === document.querySelector('#cmdbar > #minimap')), 'Battle line keeps the mounted map');
        await clickPair();
        await page.screenshot({ path: join(evidence, 'battle-line.png') });
        const receipt = await frame.evaluate(async () => {
          const { loadContent } = await import('/js/content.js');
          const { BATTLE_PHYSICS_RULE, LAND_BATTLE_PHYSICS_RULE } = await import('/js/game/battle-physics.js');
          const content = await loadContent();
          const renderer = game.renderer?.renderer || game.renderer;
          const land = game.setup.mode === 'land';
          const wrecks = land ? game.vehicleWrecks : game.renderer.spaceWrecks;
          const { world, mirror } = game;
          return {
            map: game.setup.mapFile,
            edition: content.edition,
            order: content.mods.map(mod => String(mod.workshop)).reverse(),
            fiber: !!renderer?.isFiberRenderer,
            physics: mirror?.battlePhysicsRule ?? world.battlePhysicsRule,
            currentPhysics: land ? LAND_BATTLE_PHYSICS_RULE : BATTLE_PHYSICS_RULE,
            movement: mirror ? mirror.ready && mirror.ramRule === 1 : !!world.weaponCasts && (!land || !!world.ramImpacts?.terrain),
            rapier: wrecks?.R.version(),
            revision: document.querySelector('meta[name="swr-pack-revision"]')?.content || 'stock'
          };
        });
        assert.equal(receipt.edition, 'foc');
        assert.deepEqual(receipt.order, profile === 'stock' ? [] : [profile]);
        assert(receipt.fiber, 'The HUD must run on the mounted Fiber renderer');
        assert.equal(receipt.physics, receipt.currentPhysics, 'Solo battles start with the current physics rule');
        assert(receipt.movement && receipt.rapier, 'The tactical and wreck physics paths are live');
        await layoutField('Presentation', 'shared', 'original');
        assert.equal(await dock.count(), 0, 'Switching back restores the authored HUD');
        await checkMap();
        assert.deepEqual(errors, []);
        console.log('PASS: live Battle line controls, map interaction, resource readouts and authored restore.', JSON.stringify(receipt));
        return;
      }
      await checkMap();
      await checkCommandBanks();
      await checkQuickTools(1280);
      await checkMapTools(1280);
    }
    let quickHost = '';
    if (checkTools) {
      const docked = await toolsProbe();
      assert(await sameTool(), 'Docking preserves the original control');
      assert(docked.inDeck && docked.body, 'Docked tools stay owned by the Battle tools section');
      if (battleLine) {
        assert.equal(docked.summaryVisible, false, 'Battle line hides the Battle tools summary');
        // The old Battle tools panel survives only as an existence shell in Battle line; the live
        // control is presented by the always-visible quick tools rail, or by its docked bank.
        const host = await toolHost();
        assert(host.mounted, 'Battle line keeps the battle tool mounted');
        assert(
          host.quick || host.utility || host.toolsBody,
          `Battle line presents the battle tool in a docked host: ${JSON.stringify(host)}`
        );
        assert.equal((await tacticalToolsProbe()).visibleSummaries, 0, 'Battle line shows no Tactical tools summary');
        if (host.quick) {
          quickHost = host.quick;
          await openQuickTile(quickHost);
          assert(await tool.isVisible(), 'The quick rail presents its live tool explicitly');
        } else if (mode === 'space' && (await dock.locator('.deck-utility-grid .deck-target-picker').count())) {
          // Target priority is grouped into the utility bank; its live select opens from the
          // group's own summary, not from a Battle tools disclosure.
          const target = dock.locator('.deck-utility-grid .deck-target-picker');
          assert(
            await authoredTool.evaluate(n => !!n.closest('.deck-target-picker') && !!n.closest('.deck-utility-grid')),
            'Target priority keeps its live selector inside the grouped utility'
          );
          assert(await authoredTool.evaluate(n => !n.closest('.deck-battle-tools')), 'Grouped target priority leaves the tools body');
          assert.equal(await target.evaluate(n => n.open), false, 'Grouped target priority starts closed');
          assert.equal(await tool.isVisible(), false, 'Target priority expands from its group button');
          await target.locator(':scope > summary').press('Enter');
          assert(await target.evaluate(n => n.open), 'The grouped button opens the target picker');
        } else if (mode === 'land' && host.utility)
          assert(
            await authoredTool.evaluate(n => !!n.closest('.deck-utility-grid [data-utility-tile="route"]')),
            'Battle line offers the live route preview as a utility tile'
          );
        // A hidden or emptied legacy panel keeps no visible control; the quick rail and its
        // docked banks present the live tool instead.
        assert((await tool.isVisible()) || !!quickHost || host.toolsBody, 'Battle line presents its live tool through a docked host');
        const reach = await checkToolReachability('Battle line');
        assert.equal(reach.deckOpen, true, 'The Commands shell is already open, not a parent dropdown');
        assert(!reach.deskSummaryVisible, 'No Tactical tools summary is reachable in Battle line');
      } else {
        assert(
          await authoredTool.evaluate(n => !!n.closest('.deck-battle-tools') && !n.closest('.space-showcase')),
          'Docking moves the tool under the Battle tools section'
        );
        assert.equal(await tool.isVisible(), false, 'Optional tools start closed');
        await drawerSummary.press('Enter');
      }
      if (mode === 'space') {
        if (battleLine) {
          // Production is parked, not a second summary: the live queue cards carry progress.
          const parked = await productionProbe();
          assert.equal(parked.hosts, 1, 'Battle line keeps one production parking slot');
          assert(parked.node, 'The live Space Production panel stays mounted');
          assert(parked.inHost, 'Battle line parks the live Space Production panel in its slot');
          assert(
            parked.hostHidden && !parked.hostShown && !parked.nodeShown,
            `The parked production panel is inert and hidden: ${JSON.stringify(parked)}`
          );
          assert.equal(parked.nodeOpen, false, 'The parked production summary stays collapsed');
          let resumed = false;
          if (!(await pendingQueue())) {
            // The mirror applies the order on the next running tick, so wake the battle.
            resumed = await frame.evaluate(() => game.paused);
            if (resumed) await pause.click();
            console.log('Queue production:', await issueProduction());
          }
          try {
            await queueCards().first().waitFor({ timeout: 45000 });
            await frame
              .waitForFunction(
                () =>
                  [...document.querySelectorAll('#cmdbar .deck-cells .hqueue[data-deck-queue]')].some(q => {
                    const ic = q.querySelector(':scope > .ic');
                    return (
                      !!q.getClientRects().length &&
                      !!q.querySelector('.deck-build-progress') &&
                      (ic?.dataset.artSource === 'prepared' || ic?.dataset.artSource === 'model')
                    );
                  }),
                null,
                { timeout: 45000 }
              )
              .catch(() => {});
            const card = queueCards().first();
            assert.equal(await card.count(), 1, 'A genuine queue shows one live progress card');
            assert.equal(await card.locator('.deck-build-progress').count(), 1, 'The queue card carries its bottom progress rail');
            assert(
              await card.evaluate(n =>
                /repeating-linear-gradient/.test(getComputedStyle(n.querySelector(':scope > .ic'), '::before').backgroundImage)
              ),
              'The queue card paints its hologram scanline overlay'
            );
          } finally {
            await pauseBattle();
          }
          await settle();
        } else {
          // Let the worker step; it won't apply a queued command until it resumes.
          await pause.click();
          const product = await issueProduction();
          const production = drawer.locator('.space-production');
          const productionSummary = production.locator('summary');
          await productionSummary.press('Enter');
          await production.locator('li').filter({ hasText: product }).first().waitFor({ timeout: 15000 });
          await pauseBattle();
          await productionSummary.press('Enter');
        }
        const before = await camera();
        const armed = await frame.evaluate(() => {
          window.__dockCommands = { calls: [], command: game.command };
          game.command = (...args) => window.__dockCommands.calls.push(args);
          return game.ui.armed;
        });
        try {
          await tool.press('End');
          priority = await tool.inputValue();
          assert.notEqual(priority, 'native', 'Keyboard changed the real targeting selector');
          assert.deepEqual(await camera(), before, 'Targeting input must not pan the camera');
          assert.deepEqual(await frame.evaluate(() => window.__dockCommands.calls), [], 'Choosing a targeting mode issues no orders');
          assert.equal(await frame.evaluate(() => game.ui.armed), armed, 'Choosing a targeting mode does not arm an order');
          if (battleLine) {
            const target = dock.locator('.deck-target-picker');
            if (await target.count()) {
              const opener = target.locator(':scope > summary');
              const n = await tool.evaluate(n => n.options.length);
              assert.equal(
                await opener.locator('.deck-choice-count').textContent(),
                `${n}/${n}`,
                'Targeting tile displays the chosen mode'
              );
              await tool.press('Escape');
              assert.equal(await target.evaluate(n => n.open), false, 'Escape closes the targeting picker');
              assert(await opener.evaluate(n => document.activeElement === n), 'Escape restores focus to the targeting tile');
              await opener.press('Enter');
              assert.deepEqual(await frame.evaluate(() => window.__dockCommands.calls), [], 'Reopening and cancelling issue no orders');
            }
          }
        } finally {
          await frame.evaluate(() => {
            game.command = window.__dockCommands.command;
            delete window.__dockCommands;
          });
        }
      } else {
        await tool.press('Space');
        assert(await tool.isChecked(), 'Keyboard toggles the live route overlay setting');
        assert(await frame.evaluate(() => game.ui.routePreview.checked));
      }
      await page.screenshot({ path: join(evidence, 'battle-tools.png') });
      await page.setViewportSize({ width: 390, height: 800 });
      await frame.waitForFunction(() => innerWidth === 390);
      await tool.focus();
      assert(await drawer.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'Open tools fit the narrow dock');
      await page.screenshot({ path: join(evidence, 'battle-tools-narrow.png') });
      await page.setViewportSize({ width: 1280, height: 800 });
      await frame.waitForFunction(() => innerWidth === 1280);
      if (!battleLine) await drawerSummary.press('Enter');
      await layoutField('Battle tools', 'dock', 'original');
      assert(await sameTool());
      assert.equal(await drawer.isVisible(), false, 'No empty tools group when its controls are undocked');
      assert(await tool.isVisible(), 'Control returns to its original HUD');
      if (mode === 'space') assert.equal(await tool.inputValue(), priority);
      else assert(await tool.isChecked());
      await page.screenshot({ path: join(evidence, 'battle-tools-original-position.png') });
      await layoutField('Battle tools', 'original', 'dock');
      if (battleLine && mode === 'space')
        assert(
          await authoredTool.evaluate(
            n => (!!n.closest('.deck-target-picker') && !!n.closest('.deck-utility-grid')) || !!n.closest('.deck-quick-tile')
          ),
          'Target priority re-docks into its grouped host'
        );
      else if (battleLine)
        assert(
          await authoredTool.evaluate(n => !!n.closest('.deck-utility-grid') || !!n.closest('.deck-quick-tile')),
          'Route preview re-docks as a docked tool'
        );
      else assert(await authoredTool.evaluate(n => !!n.closest('.deck-battle-tools')), 'The tool re-docks under the Battle tools section');
      if (quickHost) {
        const control = await quickTileControl(quickHost);
        await control.press('Escape');
        await settle();
        assert.equal(await openFlyouts(), 0, 'Escape stows the re-docked quick tool');
      }
    }
    // Seed one real selection so the check doesn't depend on a particular camera or bot tick.
    const unit = await frame.evaluate(() => {
      const { ui, world } = game;
      const unit = (world.squads || world.units).find(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad));
      if (!unit) return null;
      ui.select([unit]);
      ui.bar.refresh();
      return unit.id;
    });
    assert(unit != null, 'Expected a selectable unit in the mounted Kuat fixture');
    const move = dock.locator('.shared-command-deck [data-component="C_BUTTON02"]');
    if (battleLine) {
      const icons = await dock.locator('.shared-command-deck [aria-label="Orders"] > [data-deck-action]').evaluateAll(nodes =>
        nodes
          .filter(n => n.getClientRects().length)
          .map(n => ({
            id: n.dataset.component,
            label: n.getAttribute('aria-label'),
            width: n.querySelector('.deck-order-glyph')?.getBoundingClientRect().width || 0
          }))
      );
      assert(
        icons.length > 0 && icons.every(n => n.label && n.width > 0),
        `Mounted order tiles paint named icons: ${JSON.stringify(icons)}`
      );
    }
    await move.press('Enter');
    assert(await frame.evaluate(() => game.ui.armed === 'move'), 'Keyboard activation must arm the live order');
    assert(await move.evaluate(n => n === document.activeElement && n.matches(':focus-visible')), 'Order focus stays visible');
    await move.press('Enter');
    assert(await frame.evaluate(() => !game.ui.armed), 'Second activation cancels the armed order');
    let rosterSlot = null;
    if (battleLine) {
      // Compact reference first: the seeded selection must survive both layouts in one node.
      await layoutField('Deck layout', 'battleline', 'stacked');
      const compact = await rosterProbe();
      rosterSlot = await frame.evaluateHandle(id => game.ui.bar.slots.find(s => s.item?.unit?.id === id)?.el || null, unit);
      assert(await rosterSlot.evaluate(n => !!n), 'Compact deck renders the seeded selection');
      assert(compact.visible.length >= 1, 'Compact deck shows a unit slot for the seeded selection');
      for (const s of compact.visible) {
        assert.equal(s.clip, 'none', `Compact slot ${s.id} keeps square, unclipped art`);
        assert.equal(s.beforeContent, 'none', `Compact slot ${s.id} has no Battle line backing`);
        assert(s.width < compact.mm * 0.8, `Compact slot ${s.id} stays a normal card: ${s.width}px vs map ${compact.mm}px`);
        assert(!s.input && s.role == null, `Compact slot ${s.id} keeps its native input semantics`);
      }
      await layoutField('Deck layout', 'stacked', 'battleline');
      assert(await dock.evaluate(n => n.hasAttribute('data-battle-line-wide')));
      await settle();
      const line = await rosterProbe();
      assert(await sameSlot(rosterSlot, unit), 'Battle line reuses the same selected hslot node');
      assert(line.visible.length >= 1, 'Battle line shows the selected unit slot');
      for (const s of line.visible) {
        const expectedHeight = Math.max(38, Math.min(168, line.mm * 0.94 * 0.7));
        assert(Math.abs(s.height - expectedHeight) < 2, `Battle line slot ${s.id} is ${s.height}px tall; expected ${expectedHeight}px`);
        assert(
          Math.abs(s.width - expectedHeight * 0.76) < 2,
          `Battle line slot ${s.id} keeps the portrait frame ratio: ${s.width}px wide vs ${expectedHeight}px tall`
        );
        assert(s.left >= -1 && s.right <= 1281, `Battle line slot ${s.id} stays inside the 1280px viewport`);
        assert.equal(s.clip, 'none', `Portrait art uses the rectangular frame: ${s.id}`);
        assert(s.art, `Battle line slot ${s.id} renders a portrait art layer`);
        assert(
          s.art.height > 0 && s.art.height <= s.height + 1 && s.art.inside,
          `Battle line slot ${s.id} art box ${s.art.width}x${s.art.height} stays inside the ${s.width}x${s.height} card`
        );
        assert(
          s.beforeContent !== 'none' && s.beforeClip === 'none' && Math.abs(s.beforeWidth - s.width) <= 2,
          `Battle line slot ${s.id} has a full-width rectangular backing`
        );
        if (mode === 'land') {
          assert(
            s.mask.startsWith('url(') && /^(#|rgb|hsl)/.test(s.faction),
            `Battle line slot ${s.id} carries class and faction art: ${s.mask} / ${s.faction}`
          );
          assert(s.classMark?.visible, `Battle line slot ${s.id} shows a class mark`);
          assert(
            s.classMark.width > 8 && s.classMark.width <= s.width * 0.6 && s.classMark.height <= s.height * 0.5,
            `Battle line slot ${s.id} keeps the class mark small: ${s.classMark.width}x${s.classMark.height} in ${s.width}x${s.height}`
          );
          assert(
            Math.abs(s.classMark.center - (s.left + s.width / 2)) <= 2,
            `Battle line slot ${s.id} centers the class mark: ${s.classMark.center} vs ${s.left + s.width / 2}`
          );
          assert(
            s.classMark.top >= s.top + s.height * 0.45 && s.classMark.bottom <= s.bottom + 1,
            `Battle line slot ${s.id} places the class mark in the lower foreground: top=${s.classMark.top}`
          );
          assert(
            s.classMark.afterArt && !(Number(s.classMark.z) < 0),
            `Battle line slot ${s.id} paints the class mark above the art: z=${s.classMark.z}`
          );
        }
        if (s.crest?.hasArt) {
          assert(s.crest.mask !== 'none' && s.crest.oversized, `Faction ${s.crest.source} artwork is an oversized clipped mask`);
          assert(
            s.crest.width > 0 && s.crest.height > 0 && s.crest.inside,
            `Battle line slot ${s.id} keeps the crest inside the art box: ${s.crest.width}x${s.crest.height}`
          );
        } else if (s.crest) assert.equal(s.crest.width, 0, `Missing crest art must not leave a placeholder on slot ${s.id}`);
        assert(s.input && s.role === 'button' && !!s.label, `Battle line slot ${s.id} exposes a keyboard button with a label`);
        assert(s.rail && s.rail.height > 0, `Battle line slot ${s.id} shows a health rail`);
        assert(Math.abs(s.rail.left - s.left) <= 2 && Math.abs(s.rail.right - s.right) <= 2, 'Both health rail edges align with the card');
        assert(Math.abs(s.rail.bottom - s.bottom) <= 8, 'Health rail sits at the bottom of the card');
        assert.equal(typeof s.fill, 'number', `Health rail of ${s.id} has a fill`);
        assert(Math.abs(s.fill - s.health) <= Math.max(0.02, 2 / s.rail.width), `Health rail of ${s.id} is live: ${s.fill} vs ${s.health}`);
      }
      if (mode === 'land' && profile === 'stock')
        assert(
          line.visible.some(s => s.crest?.source === 'projector'),
          'Stock Kuat mounts the commander hologram crest on the roster'
        );
      // A second real unit checks horizontal reach; both may group into one column.
      const second = await frame.evaluate(id => {
        const { ui, world } = game,
          all = (world.squads || world.units).filter(u => !u.dead && u.player === ui.player && (u.isMobile || u.isSquad)),
          other = all.find(u => u.id !== id);
        if (!other) return null;
        ui.select([all.find(u => u.id === id), other].filter(Boolean));
        ui.bar.refresh();
        return other.id;
      }, unit);
      if (second != null) {
        await settle();
        const pair = (await rosterProbe()).visible.slice().sort((a, b) => a.left - b.left);
        assert(pair.length >= 1, 'Two selected units keep a battle line slot');
        const groupProfile = await selectionProbe();
        assert.equal(groupProfile.kind, 'group', 'A multi-unit selection reports as a group');
        assert(groupProfile.text.includes(String(groupProfile.expected.count)), `The group profile shows the count: ${groupProfile.text}`);
        assert(
          groupProfile.text.includes(groupProfile.expected.avg),
          `The group profile shares the health ${groupProfile.expected.avg}: ${groupProfile.text}`
        );
        for (const s of pair) assert(s.left >= -1 && s.right <= 1281, `Selected slot ${s.id} stays on screen with a pair`);
        for (let i = 1; i < pair.length; i++)
          assert(pair[i].left >= pair[i - 1].right - 1, `Battle line slots overlap: ${pair[i - 1].id} and ${pair[i].id}`);
        console.log(`Battle line pair: ${pair.map(s => `${s.id}@${Math.round(s.left)}-${Math.round(s.right)}`).join(', ')}`);
        await frame.evaluate(id => {
          const one = game.ui.selection.find(u => u.id === id);
          if (one) game.ui.select([one]);
          game.ui.bar.refresh();
        }, unit);
        await settle();
        assert(await sameSlot(rosterSlot, unit), 'Restored single selection reuses the original slot node');
        assert.equal((await selectionProbe()).kind, 'unit', 'Returning to one unit restores the unit profile');
      }
      await checkSelectionProfile();
      if (mode === 'land') {
        await checkPositionOrders();
        await checkLandStances();
      } else {
        // Guard and Stop stay in the mounted deck for space as well, wherever the
        // presentation groups them.
        for (const id of await mountedOrders())
          assert.equal(
            await dock.locator(`.shared-command-deck [data-component="${id}"]`).count(),
            1,
            `Space keeps the mounted ${id} order in the Commands deck`
          );
        await checkFleetStances();
      }
    }
    let abilitySnapshot = null;
    if (battleLine) {
      const reseeded = await seedAbilities();
      if (reseeded) await settle();
      abilitySnapshot = await checkLineAbilities('battle line', mode === 'land' && profile === 'stock');
      const keyboardAbility = await checkAbilityKeyboard('battle line');
      if (mode === 'land' && profile === 'stock') assert(keyboardAbility, 'Stock land exposes a keyboard-activatable live ability');
      if (reseeded) {
        await frame.evaluate(id => {
          const u = (game.world.squads || game.world.units).find(x => x.id === id);
          if (u) game.ui.select([u]);
          game.ui.bar.refresh();
        }, unit);
        await settle();
      }
      await page.screenshot({ path: join(evidence, 'battle-line-abilities.png') });
    }
    if (battleLine && mode === 'land') {
      const changes = await frame.evaluate(() => {
        const ui = game.ui,
          w = ui.world,
          cv = document.getElementById('minimap'),
          ctx = cv.getContext('2d'),
          pt = w.points.find(p => p.type && ui.radar.of(p.type).show);
        if (!pt) throw Error('Expected a radar-enabled capture point');
        const { taker, progress } = pt,
          fogged = w.viewFogged,
          reveal = ui.seeAll;
        function pixels(hidden, capture) {
          ui.seeAll = false;
          w.viewFogged = () => hidden;
          pt.taker = capture ? 0 : -1;
          pt.progress = capture ? 0.5 : 0;
          ui.radarDue = undefined;
          ui.drawRadar(performance.now());
          return ctx.getImageData(0, 0, cv.width, cv.height).data;
        }
        const diff = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0);
        try {
          return { visible: diff(pixels(false, false), pixels(false, true)), hidden: diff(pixels(true, false), pixels(true, true)) };
        } finally {
          Object.assign(pt, { taker, progress });
          w.viewFogged = fogged;
          ui.seeAll = reveal;
        }
      });
      assert(changes.visible > 0 && changes.hidden === 0, `Capture changes must not show through fog: ${JSON.stringify(changes)}`);
    }
    // Capture the same confirmed unit and queue for both Battle line and Compact.
    if (landProduction) console.log('Checking stock land production');
    if ((battleLine && mode === 'space') || landProduction) await checkQueueCards();
    const landQueue = landProduction ? await queueCards().first().elementHandle() : null;
    if (landQueue)
      assert(
        await landQueue.evaluate(n => n._item?.it === game.world.queues[game.me].units[0]),
        'The card uses the native ground queue entry'
      );
    if (battleLine) await page.screenshot({ path: join(evidence, 'battle-line.png') });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, width);
      await settle();
      const [map, canvas, commands, strip] = await Promise.all(
        ['.deck-radar-frame', '#minimap', '.shared-command-deck', '.shared-command-context'].map(s =>
          dock.locator(`:scope > ${s}`).boundingBox()
        )
      );
      for (const b of [map, canvas, commands, strip])
        assert(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width + 1 && b.y + b.height <= 801, `Dock escaped ${width}px viewport`);
      assert(canvas.x > map.x && canvas.y > map.y && canvas.x + canvas.width < map.x + map.width, 'Frame contains radar');
      assert(Math.abs(map.y + map.height - strip.y - strip.height) < 1, 'Map and selection share a baseline');
      if (battleLine) await checkBattleLineChrome();
      const quick = battleLine ? await checkQuickToolsGeometry(width) : null;
      if (battleLine && width === 390) {
        await checkCommandBanks();
        const tactical = await tacticalToolsProbe();
        assert.equal(tactical.visibleSummaries, 0, `Battle line shows no Tactical tools summary at 390px: ${tactical.summaryText}`);
        const narrow = await rosterProbe();
        const card = narrow.visible.find(s => s.id === unit);
        assert(card && Math.abs(card.height - Math.max(38, narrow.mm * 0.94 * 0.7)) < 2, 'Smaller unit card fits the narrow dock');
        assert(card && Math.abs(card.width - card.height * 0.76) < 2, 'The narrow card keeps the portrait frame ratio');
        assert(card.rail?.height >= 3, 'The narrow card retains a visible health rail');
        assert(Math.abs(card.rail.width - card.width) <= 2, 'The narrow health rail matches the card width');
        await checkMapControlFit(width);
        assert(commands.x >= map.x + map.width - 1 && Math.abs(commands.x - strip.x) < 1, 'Narrow Commands and selection keep one column');
        assert(quick && quick.y >= commands.y + commands.height - 1, 'The narrow quick rail stays below the Tactical command');
      }
      if (battleLine && width === 1280) {
        assert(strip.x >= map.x + map.width - 1 && commands.x >= strip.x + strip.width - 1, 'Map, roster, then orders');
        assert(Math.abs(commands.y + commands.height - strip.y - strip.height) < 1, 'Three panels share a baseline');
        await checkMapControlFit(width);
        assert(quick && quick.y + quick.height <= strip.y + 1, 'The wide quick rail stays above the roster');
        assert.equal(
          await dock.locator('.shared-command-context .deck-abilities .hab').count(),
          0,
          'Live abilities sit on unit cards, not in the Commands column'
        );
      } else if (!battleLine) {
        assert(commands.x >= map.x + map.width - 1 && Math.abs(commands.x - strip.x) < 1, 'Commands and selection are beside map');
        assert(Math.abs(commands.y + commands.height - strip.y) < 1, 'Commands and selection meet without overlap');
      }
    }
    await page.screenshot({ path: join(evidence, 'shared-narrow.png') });
    await page.setViewportSize({ width: 1280, height: 800 });
    await frame.waitForFunction(() => innerWidth === 1280);
    if (battleLine) {
      await layoutField('Deck layout', 'battleline', 'stacked');
      await settle();
      // Compact restore keeps the live readouts and the authored top-center resume.
      await expectPauseUi(true, 'Compact deck');
      const compactChrome = await frame.evaluate(() => {
        const visible = n => !!n && !n.hidden && getComputedStyle(n).display !== 'none' && !!n.getClientRects().length,
          bar = game.ui.bar,
          nodes = window.__dockNodes || {},
          key = { planet: 'tPlanet', tech: 'tTech', credits: 'tCredits', population: 'tPop' },
          inStats = n => !!n?.closest?.('.deck-stats');
        return {
          resources: [...document.querySelectorAll('#cmdbar .deck-resources')].filter(visible).length,
          corner: [...document.querySelectorAll('#cmdbar > .deck-corner-controls')].filter(visible).length,
          sameNodes: Object.keys(key).every(k => !nodes[k] || nodes[k] === bar[key[k]]),
          inStats: Object.keys(key).every(k => inStats(bar[key[k]]))
        };
      });
      assert.equal(compactChrome.resources, 0, 'Compact deck removes the Battle line resource rows');
      assert.equal(compactChrome.corner, 0, 'Compact deck removes the Battle line corner bank');
      assert(compactChrome.sameNodes, 'Compact deck keeps the same live .ht nodes');
      assert(compactChrome.inStats, 'Compact deck returns the live readouts to its stats row');
      // Compact deck restores the Battle tools summary title and its original slot.
      const toolsCompact = await toolsProbe();
      if (toolsBefore?.count) {
        assert.equal(toolsCompact.count, 1, 'Compact deck keeps one Battle tools section');
        assert(toolsCompact.summaryVisible, 'Compact deck restores a visible Battle tools summary');
        assert.equal(toolsCompact.title, toolsBefore.title, `Compact deck restores the Battle tools title: ${toolsCompact.title}`);
        assert.equal(toolsCompact.parentClass, toolsBefore.parentClass, 'Compact deck restores the tools position');
        assert.equal(toolsCompact.index, toolsBefore.index, 'Compact deck restores the tools ordinal');
      }
      assert.equal(await dock.locator('.shared-command-context .deck-abilities').count(), 1, 'Live abilities return to compact deck');
      // Compact drops the Battle line rail and returns the real Tactical tools disclosure to the
      // Battle tools drawer; Battle line only kept the old panel as a hidden or emptied shell.
      const compactQuick = await dock
        .locator(':scope > .deck-quick-tools')
        .evaluateAll(nodes => nodes.filter(n => n.getClientRects().length && !n.hidden && getComputedStyle(n).display !== 'none').length);
      assert.equal(compactQuick, 0, 'Compact deck hides the Battle line quick tools rail');
      assert.equal(await openFlyouts(), 0, 'Compact deck leaves no quick flyout open');
      const compactTactical = await tacticalToolsProbe();
      if (compactTactical.deskShown)
        assert(
          compactTactical.visibleSummaries >= 1 &&
            compactTactical.inTools >= 1 &&
            /tactical tools/i.test(compactTactical.summaryText.join(' ')),
          `Compact deck restores the original Tactical tools disclosure in the drawer: ${JSON.stringify(compactTactical)}`
        );
      // Compact restores the outer Commands summary and, in space, the Space Production
      // disclosure under Battle tools; the parking slot releases the live panel.
      const compactShell = await deckShellProbe();
      assert.equal(compactShell.flat, false, 'Compact deck drops the flat details shell');
      assert.equal(compactShell.open, true, 'Compact deck keeps the restored Commands shell open');
      assert(compactShell.summaryVisible, 'Compact deck restores the outer Commands summary');
      assert.equal(compactShell.summaryText, 'Commands', `Compact deck restores the Commands title: ${compactShell.summaryText}`);
      if (mode === 'space' && checkTools) {
        const restoredProduction = await productionProbe();
        assert.equal(restoredProduction.hosts, 1, 'Compact deck keeps the one production parking slot');
        assert(restoredProduction.node, 'Compact deck keeps the live Space Production panel');
        assert(restoredProduction.inTools, 'Compact deck restores Space Production under Battle tools');
        assert(!restoredProduction.inHost, 'The parking slot releases the live production panel');
        assert.equal(restoredProduction.nodeOpen, false, 'Compact deck restores Space Production as a closed disclosure');
        assert(restoredProduction.nodeShown && restoredProduction.summaryShown, 'Compact deck shows the Space Production disclosure');
      }
      assert(await sameSlot(rosterSlot, unit), 'Compact restore keeps the same selected hslot node');
      const restoredRoster = await rosterProbe();
      assert(restoredRoster.visible.length >= 1, 'Compact restore shows the selected slot');
      const compactProfile = await selectionProbe();
      assert(compactProfile.present && compactProfile.hidden, 'The compact deck hides the contextual selection profile');
      for (const s of restoredRoster.visible) {
        assert.equal(s.clip, 'none', `Compact restore keeps square art: ${s.id}`);
        assert.equal(s.beforeContent, 'none', `Compact restore removes the Battle line backing: ${s.id}`);
        assert(s.width < restoredRoster.mm * 0.8, `Compact restore returns the normal card size: ${s.id}`);
        assert(!s.input && s.role == null, `Compact restore removes the roster button semantics: ${s.id}`);
      }
      const reseededCompact = await seedAbilities();
      if (reseededCompact) await settle();
      await checkCompactAbilities('compact restore', abilitySnapshot);
      if (reseededCompact) {
        await frame.evaluate(id => {
          const u = (game.world.squads || game.world.units).find(x => x.id === id);
          if (u) game.ui.select([u]);
          game.ui.bar.refresh();
        }, unit);
        await settle();
      }
      if (landQueue) {
        assert(
          await landQueue.evaluate(n => n.closest('.deck-queue') && !n.closest('.deck-cells') && !n.hasAttribute('data-deck-queue')),
          'The same ground queue card restores to Compact'
        );
        assert(await landQueue.isVisible(), 'The Compact queue is visible');
      }
      await page.screenshot({ path: join(evidence, 'compact-same-selection.png') });
    }
    await layoutField('Presentation', 'shared', 'original');
    assert.equal(await dock.count(), 0);
    await expectPauseUi(true, 'restored original HUD');
    if (landQueue)
      assert(
        await landQueue.evaluate(n => n.parentNode === game.ui.bar.root && n._item?.it === game.world.queues[game.me].units[0]),
        'The native HUD restores the same ground queue card and item'
      );
    const restoredHomes = await frame.evaluate(() => {
      const bar = game.ui.bar,
        nodes = window.__dockNodes || {},
        homes = window.__dockHomes || {},
        key = { planet: 'tPlanet', tech: 'tTech', credits: 'tCredits', population: 'tPop' };
      return {
        sameNodes: Object.keys(key).every(k => !nodes[k] || nodes[k] === bar[key[k]]),
        homes: Object.keys(key).every(k => !homes[k] || bar[key[k]].parentNode === homes[k]),
        leaked: [...document.querySelectorAll('#cmdbar .deck-resources, #cmdbar .deck-corner-controls')].length
      };
    });
    assert(restoredHomes.sameNodes, 'Original restoration keeps the mounted .ht nodes');
    assert(restoredHomes.homes, 'Original restoration returns the readouts to their authored parents');
    assert.equal(restoredHomes.leaked, 0, 'No Battle line resource or corner chrome survives the restore');
    await frame.evaluate(() => {
      delete window.__dockHomes;
      delete window.__dockNodes;
    });
    if (checkTools) {
      assert(await sameTool());
      assert(await tool.isVisible());
      if (mode === 'space') assert.equal(await tool.inputValue(), priority);
      else assert(await tool.isChecked());
    }
    await checkMap();
    const restored = await radar.boundingBox();
    assert(Math.abs(restored.x - authoredBox.x) < 1 && Math.abs(restored.y - authoredBox.y) < 1, 'Authored map position restored');
    await page.screenshot({ path: join(evidence, 'restored.png') });
    assert(await frame.evaluate(id => game.ui.selection.some(u => u.id === id), unit), 'Presentation changes preserve the selection');
    if (checkTools && mode === 'space') {
      await layoutField('Presentation', 'original', 'shared');
      const enable = on =>
        frame.evaluate(async on => {
          const { setViewOption } = await import('/js/game/viewpreferences.js');
          setViewOption('spaceCommandAids', on);
        }, on);
      await enable(false);
      await f.locator(toolSelector).waitFor({ state: 'detached' });
      assert(!(await drawer.isVisible()), 'Disabled command aids leave no empty or orphaned drawer');
      await enable(true);
      await drawerSummary.waitFor();
      assert.equal(await drawer.locator(toolSelector).count(), 1, 'Re-enabled aids appear once and dock automatically');
    }
    assert.deepEqual(errors, []);
    const receipt = await frame.evaluate(() => {
      const r = game.renderer,
        engine = r?.renderer;
      return {
        revision: document.querySelector('meta[name="swr-pack-revision"]')?.content || 'stock',
        backend: engine?.isFiberRenderer ? 'fiber' : engine?.isWebGLRenderer ? 'webgl' : engine && engine === r.gpu ? 'webgpu' : 'unknown'
      };
    });
    console.log(
      `PASS: ${profile} Kuat ${mode}; matching minimap clicks, keyboard orders, 1280/390px dock and original restore${battleLine ? `; Battle line portrait roster, two square command banks (2x4 utilities, 4x3 orders) and contextual selection profile; live map heading with tech/era, play/pause and speed above the map, top-left corner controls, top-right live resource rows, hidden duplicate top-center resume and Compact/original restore; flat Commands shell with hidden summary forced open and no stance prose under the banks; flat Commands shell with hidden summary forced open and no stance prose under the banks; a centered battle camera picker over the roster, live layer/objective map tools in front of play/pause and speed, land's native foliage switch and space's waypoint picker in the utility bank, read-only weapon range note in the selection profile, one keyboard flyout at a time with Escape focus restore, the native camera parked while its quick picker exists, no visible Tactical tools summary in Battle line and the original Tactical tools disclosure back in Compact${mode === 'space' ? '; held-move formation pace (75% at 1.2s, 50% at 2.2s, native pace on drift)' : ''}${mode === 'space' ? '; queued production proven by live queue cards with prepared/model hologram portraits and their bottom progress rail, with Space Production parked inert and restored as a Compact disclosure' : ''}${mode === 'land' ? '; grouped Guard/Stop and fog-safe capture cue' : '; hosted Fleet stances'}` : ''}${checkTools ? `; live battle tools dock/undock verified, Tactical tools reachable without a parent dropdown${battleLine && mode === 'space' ? ' and grouped target priority' : ''}` : ''}.`,
      JSON.stringify(receipt)
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
