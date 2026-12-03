import { el, action } from './commandui.js';
import { group, select } from './settingsfields.js';
import { hudPositionAt, readHudPositions } from './hudplacement.js';
import { activeHudLayout } from './nativehudlayout.js';
import { preferenceChanges, preferenceSnapshot, settingsHost } from '../playerprefs.js';

const scopes = [['shared', 'All mods'], ['profile', 'This mod or game only']];

function editLayout(settings, layout, scope, opener, { covered, initial, close, change } = {}) {
  if (covered) covered.classList.add('hud-window-preview');
  layout.start(scope);
  const layer = el('div', 'us-place-layer us-hud-editor'),
    outline = el('button', 'us-place-outline us-hud-grip'),
    tools = el('div', 'us-place-tools'), status = el('span', 'us-hud-editor-status');
  outline.type = 'button';
  status.setAttribute('aria-live', 'polite');
  const label = el('label', '', 'HUD panel '), picker = el('select');
  label.append(picker);
  const scopeLabel = el('strong', '', scope === 'shared' ? 'All mods' : 'This mod only');
  let scopeField;
  if (close) scopeField = select(tools, 'Save layout for', scopes, scope, value => {
    scope = value;
    layout.start(scope);
  });
  else tools.append(scopeLabel);
  tools.append(label, status);
  layer.append(outline, tools);
  settings.append(layer);
  settings.classList.add('us-placing');
  let drag, finished = false;
  const patch = {};
  function finish(save, restoreFocus = true) {
    if (finished) return;
    finished = true;
    layout.onLayout = layout.closeEditor = null;
    covered?.classList.remove('hud-window-preview', 'hud-window-preview-selected');
    layout.finish(scope, save ? patch : null);
    settings.classList.remove('us-placing');
    settings.removeEventListener('cancel', cancel, true);
    settings.removeEventListener('close', closed);
    layer.remove();
    if (save) (change || (() => settings.dispatchEvent(new Event('change'))))();
    close?.();
    if (restoreFocus) opener?.focus({ preventScroll: true });
  }
  const cancel = e => { e.preventDefault(); e.stopImmediatePropagation(); finish(false); };
  const closed = () => finish(false, false);
  action(tools, 'Save layout', () => finish(true));
  action(tools, 'Cancel', () => finish(false), 'us-secondary');
  const reset = action(tools, 'Reset panel', () => {
    const id = picker.value;
    if (!id) return;
    patch[id] = null;
    if (scopeField) scopeField.disabled = true;
    layout.place(id, scope === 'profile' ? readHudPositions(layout.mode, layout.profile, undefined, 'shared')[id] : null);
    draw();
  }, 'us-secondary');
  layout.closeEditor = closed;
  settings.addEventListener('cancel', cancel, true);
  settings.addEventListener('close', closed, { once: true });
  function draw() {
    const id = picker.value, box = layout.viewportBox(id);
    outline.hidden = reset.disabled = !box;
    const group = layout.groups?.[id];
    if (covered) covered.classList.toggle('hud-window-preview-selected', !!group?.entries.some(({ node }) => covered.contains(node)));
    if (!box) {
      status.textContent = 'No panel is visible. Open the panel first.';
      return;
    }
    const name = group.label;
    outline.setAttribute('aria-label', `Move ${name} with the mouse or arrow keys`);
    outline.textContent = name;
    outline.toggleAttribute('data-near-top', box.top < 122);
    Object.assign(outline.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    const [x, y] = layout.positions[id]?.split(',') || [];
    const edge = [{ l: 'left', r: 'right' }[x], { t: 'top', b: 'bottom' }[y]].filter(Boolean);
    status.textContent = edge.length ? `Snapped: ${edge.join(' + ')}` : 'Drag or use arrow keys. Hold Alt to skip snapping.';
  }
  function sync() {
    const selected = picker.value || initial;
    const available = Object.keys(layout.groups || {}).filter(id => layout.viewportBox(id));
    if ([...picker.options].map(o => o.value).join() !== available.join()) {
      const options = new Map();
      for (const id of available) {
        const section = id.startsWith('window-') ? 'Windows' : 'HUD panels';
        if (!options.has(section)) options.set(section, Object.assign(el('optgroup'), { label: section }));
        options.get(section).append(new Option(layout.groups[id].label, id));
      }
      picker.replaceChildren(...options.values());
      if (available.includes(selected)) picker.value = selected;
      else if (available.includes('radar')) picker.value = 'radar';
    }
    draw();
  }
  function move(id, left, top, snap) {
    const box = layout.viewportBox(id);
    if (!box) return;
    const value = hudPositionAt(left, top, box, innerWidth, innerHeight, snap);
    patch[id] = value;
    if (scopeField) scopeField.disabled = true;
    layout.place(id, value);
    draw();
  }
  picker.onchange = draw;
  outline.onpointerdown = e => {
    if (e.button !== 0 || drag) return;
    const id = picker.value, start = layout.viewportBox(id);
    if (!start) return;
    drag = { id, start, x: e.clientX, y: e.clientY, pointer: e.pointerId, moved: false };
    outline.setPointerCapture(e.pointerId);
    outline.focus({ preventScroll: true });
    e.preventDefault();
  };
  outline.onpointermove = e => {
    if (drag?.pointer !== e.pointerId) return;
    const x = e.clientX - drag.x, y = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(x, y) < 3) return;
    drag.moved = true;
    move(drag.id, drag.start.left + x, drag.start.top + y, !e.altKey);
  };
  outline.onlostpointercapture = () => { drag = null; };
  outline.onkeydown = e => {
    const step = e.shiftKey ? 24 : 8;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    const box = layout.viewportBox(picker.value);
    if (!delta || !box) return;
    e.preventDefault();
    const [x, y] = delta;
    // Arrow steps can leave a snapped edge; a move toward an edge still snaps.
    const [h, v] = layout.positions[picker.value]?.split(',') || [];
    const leaving = (h === 'l' && x > 0) || (h === 'r' && x < 0) || (v === 't' && y > 0) || (v === 'b' && y < 0);
    move(picker.value, box.left + x, box.top + y, !e.altKey && !leaving);
  };
  layout.onLayout = sync;
  sync();
  picker.focus();
}

// A modal editor can sit above a live mission or mod window without invoking or
// dismissing any of its actions. The original native pause/focus owner stays put.
export function openWindowLayout(layout, initial) {
  const settings = el('dialog', 'universal-settings hud-layout-editor');
  settings.setAttribute('aria-label', 'HUD window layout');
  settings.onkeydown = settings.onkeyup = e => e.stopPropagation();
  const opener = document.activeElement;
  const host = settingsHost();
  let before;
  if (host) try { before = preferenceSnapshot(localStorage); } catch {}
  document.body.append(settings);
  settings.showModal();
  editLayout(settings, layout, 'shared', opener, {
    initial,
    close: () => { settings.close(); settings.remove(); },
    change: () => {
      if (!before) return;
      try {
        const patch = preferenceChanges(before, preferenceSnapshot(localStorage));
        if (Object.keys(patch).length) parent.postMessage({ kind: 'save-player-preferences', patch }, host);
      } catch { /* storage unavailable */ }
    }
  });
}

export function hudLayoutSettings(page, mode, game) {
  const box = group(page, 'HUD Layout');
  const layout = activeHudLayout()?.mode === mode ? activeHudLayout() : null;
  const scope = select(box, 'Save layout for', scopes, 'shared', () => {});
  const controls = el('div', 'us-actions');
  const edit = action(controls, 'Edit HUD layout', () => {
    const covered = game.menus?.stack?.at(-2)?.veil;
    editLayout(box.closest('dialog'), layout, scope.value, edit, { covered: covered?.matches('.dlg-veil') ? covered : null });
  }, 'us-secondary');
  const reset = action(controls, 'Reset HUD positions', () => {
    layout.reset(scope.value);
    box.closest('dialog').dispatchEvent(new Event('change'));
    message.textContent = scope.value === 'shared' ? 'Shared positions cleared. Any mod overrides still apply.' : 'Mod overrides cleared. Shared positions apply again.';
  }, 'us-secondary');
  const message = el('p', 'us-help');
  message.setAttribute('aria-live', 'polite');
  box.append(controls, message);
  box.append(el('p', 'us-help', 'Choose a panel or window and drag it. Drop near an edge to snap. To move a mission or mod popup, open it and press Alt+Shift+L. Open panels like Reinforcements before entering the editor.'));
  const restore = () => {
    const available = !!layout;
    edit.disabled = reset.disabled = scope.disabled = !available;
    message.textContent = available ? 'Panels are locked during play.' : 'To edit, open Settings during a battle or campaign in this mode.';
  };
  restore();
  return restore;
}
