import { el, action, option } from './commandui.js';
import { elementTargets } from './elementtargets.js';
import { activeGeometryMode, clearGeometry, readGeometry, saveGeometry } from './elementgeometry.js';
import { geometryFields } from './settingsgeometry.js';
import { select, row } from './settingsfields.js';
import { readItems, saveItem, resetItems } from './interfaceitems.js';

export function itemLibrary(page, mode, game, layout) {
  const box = el('details', 'us-item-library us-disclosure');
  const summary = el('summary', '', 'Control library'),
    body = el('div');
  box.append(summary, body);
  page.append(box);
  let items,
    prefs,
    geometry,
    controls,
    renderSelection,
    loading = false;
  const active = () => {
    const deck = (game.ui?.bar || game.ui)?.commandDeck;
    return deck?.mode === mode ? deck : null;
  };
  const reset = () => {
    clearGeometry(mode);
    geometry = readGeometry(mode);
    resetItems(mode);
    prefs = readItems(mode);
    active()?.refreshItems();
    renderSelection?.();
    // Reset can remove shared overrides even when no layout field changes.
    box.dispatchEvent(new Event('change', { bubbles: true }));
  };
  box.ontoggle = async () => {
    if (!box.open || items || loading) return;
    loading = true;
    body.replaceChildren(el('p', 'us-help', 'Reading the mounted interface…'));
    try {
      const { mountedUICatalog, catalogItems } = await import('./uicatalog.js');
      const catalog = await mountedUICatalog().catch(error => {
        console.warn('Mounted declarations unavailable:', error);
        return { definitions: new Map(), dialogs: new Map(), tactical: new Set(), galaxy: new Set(), partial: true };
      });
      if (!box.isConnected) return;
      items = [...catalogItems(catalog, mode, active()), ...elementTargets(mode, activeGeometryMode() === mode)];
      geometry = readGeometry(mode);
      // Allow reset even when a saved live part belongs to a panel not open today.
      const found = new Set(items.map(r => r.key));
      for (const [key] of geometry)
        if (!found.has(key)) items.push({ key, tag: 'Saved parts', id: 'Saved part', label: key, geometryOnly: true });
      prefs = readItems(mode);
      body.replaceChildren();
      const summary = el(
        'p',
        'us-help',
        `${catalog.definitions.size.toLocaleString()} named HUD definitions · ${catalog.dialogs.size} dialog windows in this mount. ${catalog.partial ? 'Some mounted resources are unavailable. ' : ''}Dialogs can be shared by several modes. Changes here affect only this mode.`
      );
      const search = el('input'),
        matches = el('select'),
        status = el('p', 'us-help'),
        detail = el('p', 'us-help'),
        nav = el('div', 'us-actions');
      body.append(summary);
      search.type = 'search';
      row(body, 'Find a control', search);
      search.placeholder = 'Name or component ID';
      const groups = [
        'All elements',
        'Commands',
        'HUD',
        'Panels',
        'Artwork',
        ...(mode === 'land' ? ['Battlefront'] : []),
        ...(activeGeometryMode() === mode ? ['Live parts'] : []),
        'Dialog windows',
        'Dialog controls',
        'Other definitions',
        'Customized'
      ];
      const category = select(
        body,
        'Show items',
        groups.map(k => [k, k]),
        'All elements',
        () => filter()
      );
      matches.size = 6;
      row(body, 'Matching controls', matches);
      body.append(nav, status, detail);
      const setting = el('select');
      row(body, 'Item presentation', setting);
      const geometryUI = geometryFields(body, mode, (r, v) => {
        saveGeometry(mode, r.key, v);
        geometry = readGeometry(mode);
        renderSelection();
        box.dispatchEvent(new Event('change', { bubbles: true }));
      });
      controls = setting;
      let start = 0,
        list = [],
        selected;
      const prev = action(
          nav,
          'Previous',
          () => {
            start -= 50;
            renderPage();
          },
          'us-secondary'
        ),
        next = action(
          nav,
          'Next',
          () => {
            start += 50;
            renderPage();
          },
          'us-secondary'
        );
      function filter() {
        const q = search.value.trim().toLowerCase();
        start = 0;
        list = items.filter(
          r =>
            (category.value === 'Customized'
              ? prefs.has(r.key) || geometry.has(r.key)
              : category.value === 'All elements' || r.tag === category.value) &&
            `${r.label} ${r.id} ${r.parent || ''}`.toLowerCase().includes(q)
        );
        renderPage();
      }
      function renderPage() {
        matches.replaceChildren();
        for (const r of list.slice(start, start + 50))
          option(matches, r.key, r.parent ? `${r.label} — ${r.parent}` : `${r.label} · ${r.id}`);
        matches.selectedIndex = matches.length ? 0 : -1;
        status.textContent = list.length
          ? `${start + 1}–${Math.min(list.length, start + 50)} of ${list.length.toLocaleString()}`
          : 'No matching items.';
        prev.disabled = start <= 0;
        next.disabled = start + 50 >= list.length;
        show();
      }
      function show() {
        selected = list.find(r => r.key === matches.value);
        setting.replaceChildren();
        const window = selected?.tag === 'Dialog windows';
        const choices = [
          ['default', 'As authored'],
          ...(window
            ? [
                ['small', 'Smaller window (80%)'],
                ['large', 'Larger window (up to 120%)'],
                ['center', 'Center on screen'],
                ['left', 'Align left'],
                ['right', 'Align right']
              ]
            : [
                ['mark', 'Highlight'],
                ...(selected?.pin
                  ? [
                      ['pin', 'Pin above commands'],
                      ['strip', 'Move to selection strip']
                    ]
                  : [])
              ])
        ];
        for (const [v, n] of choices) option(setting, v, n);
        setting.value = prefs.get(selected?.key) || 'default';
        setting.parentElement.hidden = !!selected?.geometryOnly;
        geometryUI(selected, geometry.get(selected?.key));
        setting.disabled = layout.presentation !== 'shared' || !selected || !!selected.geometryOnly;
        detail.textContent =
          layout.presentation !== 'shared'
            ? 'Geometry works with the mod interface. Choose Universal command deck for command grouping and highlighting.'
            : !selected
              ? ''
              : selected.reference
                ? `${selected.id} · ${selected.type}. Highlight applies only if the game renders a separate control with this name.`
                : `${selected.parent ? selected.parent + ' / ' : ''}${selected.id} · ${selected.live ? 'Present in the active HUD.' : window ? 'Applies when this native dialog opens.' : 'Applies when this control is rendered.'}`;
      }
      renderSelection = () => {
        if (category.value === 'Customized') {
          const before = selected?.key;
          filter();
          if (before && list.some(r => r.key === before)) {
            start = Math.floor(list.findIndex(r => r.key === before) / 50) * 50;
            renderPage();
            matches.value = before;
            show();
          }
        } else show();
      };
      setting.onchange = () => {
        if (!selected) return;
        saveItem(mode, selected.key, setting.value);
        prefs = readItems(mode);
        active()?.refreshItems();
        renderSelection();
      };
      matches.onchange = show;
      search.oninput = filter;
      filter();
    } catch (error) {
      items = null;
      body.replaceChildren(el('p', 'us-help', 'Could not read the mounted interface. Close and reopen the library to retry.'));
      console.warn('Control library:', error);
    } finally {
      loading = false;
    }
  };
  return {
    update() {
      if (controls) renderSelection();
    },
    reset
  };
}
