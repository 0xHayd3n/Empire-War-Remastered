import { el, action } from './commandui.js';
import { row } from './settingsfields.js';
import { geometryDefaults, geometryRanges, activeGeometryMode, previewGeometry } from './elementgeometry.js';
import { targetSelector } from './elementtargets.js';

// Keep the Settings modal open: gameplay never receives the drag/click, even when
// moving a production order. Move the original via a temporary additive animation.
function positionOnScreen(settings, node, label, value, commit, opener, endPreview) {
  const layer = el('div', 'us-place-layer'),
    outline = el('div', 'us-place-outline'),
    tools = el('div', 'us-place-tools'),
    caption = el('strong', '', label);
  layer.tabIndex = 0;
  layer.setAttribute('role', 'group');
  layer.setAttribute('aria-label', 'Drag or use arrow keys to position ' + label);
  tools.append(caption);
  layer.append(outline, tools);
  settings.append(layer);
  settings.classList.add('us-placing');
  const start = node.getBoundingClientRect();
  function shifted(x, y) {
    const f = { translate: `${x}px ${y}px` };
    const a = node.animate([f, f], { duration: 1, fill: 'both', composite: 'add' });
    a.pause();
    a.currentTime = 0;
    return a;
  }
  const probe = shifted(10, 10),
    test = node.getBoundingClientRect();
  probe.cancel();
  const sx = (test.left - start.left) / 10 || 1,
    sy = (test.top - start.top) / 10 || 1;
  let x = value.x,
    y = value.y,
    drag,
    anim;
  const point = (a, b) => {
    x = Math.min(4096, Math.max(-4096, Math.round(a)));
    y = Math.min(4096, Math.max(-4096, Math.round(b)));
    anim?.cancel();
    anim = shifted(x - value.x, y - value.y);
    const r = node.getBoundingClientRect();
    Object.assign(outline.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    caption.textContent = `${label} · ${x}, ${y}`;
  };
  function finish(save) {
    anim?.cancel();
    settings.classList.remove('us-placing');
    settings.removeEventListener('cancel', cancel, true);
    settings.removeEventListener('close', closed);
    layer.remove();
    endPreview();
    if (save) commit({ ...value, x, y });
    opener.focus();
  }
  const cancel = e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      finish(false);
    },
    closed = () => finish(false);
  settings.addEventListener('cancel', cancel, true);
  settings.addEventListener('close', closed, { once: true });
  action(tools, 'Apply position', () => finish(true));
  action(tools, 'Cancel', () => finish(false));
  layer.onpointerdown = e => {
    if (tools.contains(e.target) || e.button !== 0) return;
    drag = [e.clientX, e.clientY, x, y];
    layer.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  layer.onpointermove = e => {
    if (drag) point(drag[2] + (e.clientX - drag[0]) / sx, drag[3] + (e.clientY - drag[1]) / sy);
  };
  layer.onpointerup = layer.onpointercancel = () => {
    drag = null;
  };
  layer.onkeydown = e => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const n = e.shiftKey ? 10 : 1;
    point(
      x + (e.key === 'ArrowRight' ? n : e.key === 'ArrowLeft' ? -n : 0),
      y + (e.key === 'ArrowDown' ? n : e.key === 'ArrowUp' ? -n : 0)
    );
  };
  // The dialog's original tab controls are display:none while placing.
  point(x, y);
  layer.focus();
}
export function geometryFields(body, mode, save) {
  const box = el('fieldset', 'us-geometry'),
    legend = el('legend', '', 'Position and appearance');
  box.append(legend);
  body.append(box);
  const inputs = {};
  let item, value;
  for (const [k, label] of Object.entries({ x: 'Horizontal offset', y: 'Vertical offset', size: 'Size (%)', opacity: 'Opacity (%)' })) {
    const n = el('input');
    n.type = 'number';
    n.dataset.geometryField=k;
    [n.min, n.max] = geometryRanges[k];
    n.step = '1';
    row(box, label, n);
    inputs[k] = n;
    n.onchange = () => {
      if (item && n.value !== '' && n.validity.valid) save(item, { ...value, [k]: n.valueAsNumber });
      else n.value = value[k];
    };
  }
  const nav = el('div', 'us-actions');
  box.append(nav);
  const nodes = () => {
    const sel = item && targetSelector(item.key);
    return sel && activeGeometryMode() === mode
      ? [...document.querySelectorAll(sel)].filter(
          n => n.getClientRects().length && n.getBoundingClientRect().width && n.getBoundingClientRect().height
        )
      : [];
  };
  const place = action(
    nav,
    'Position on screen',
    () => {
      const done = item.tag === 'Artwork' ? previewGeometry(mode, item.key) : () => {};
      const target = nodes()[0];
      if (target) positionOnScreen(body.closest('dialog'), target, item.label, value, v => save(item, v), place, done);
      else done();
    },
    'us-secondary'
  );
  const reset = action(nav, 'Reset element geometry', () => save(item, { ...geometryDefaults }), 'us-secondary');
  box.append(
    el(
      'p',
      'us-help',
      'Offsets are relative to the original layout, in local pixels. In a paused game, drag a visible element or use the arrow keys. A hidden element can be edited by number.'
    )
  );
  return (r, transform) => {
    item = r;
    box.dataset.geometryItem = r?.key || '';
    value = { ...geometryDefaults, ...transform };
    for (const [k, n] of Object.entries(inputs)) n.value = value[k];
    box.disabled = !r;
    reset.disabled = !transform;
    place.disabled =
      !nodes().length &&
      !(
        r?.tag === 'Artwork' &&
        r.live &&
        (document.querySelector('#cmdbar')?.getClientRects().length || document.querySelector('.native-panel:not([hidden])'))
      );
  };
}
