import { actionIllustration } from './battleline-actions.js';
import { commandPicker, tileCaption, utilityTile } from './battleline-orders.js';

// Layout only. The tactical owners still update the same controls and decide
// whether they exist, which are visible, and what their inputs do.
export function mountBattleTools(dock, utility, production) {
  const doc = dock.ownerDocument,
    panel = doc.createElement('details'),
    summary = doc.createElement('summary'),
    body = doc.createElement('div'),
    homes = new Map();
  const target = commandPicker(doc, 'Targeting', 'target');
  target.opener.dataset.deckCommandHelp = 'Choose Attack to focus a specific enemy, or set hardpoint priority when available.';
  target.opener.append(tileCaption(target.opener, 'Target'));
  const stanceHost = utility.querySelector('.deck-stance-host');
  utility.insertBefore(target.picker, stanceHost);
  function updateTargetCount() {
    const select = target.choices.querySelector('select');
    const count = select ? `${select.selectedIndex + 1}/${select.options.length}` : '';
    const description = select?.selectedOptions[0]?.textContent || '';
    if (target.count.textContent !== count) target.count.textContent = count;
    target.count.hidden = !select;
    if (target.opener.getAttribute('aria-description') !== description) target.opener.setAttribute('aria-description', description);
  }
  function syncTarget() {
    target.picker.hidden = !line || !target.choices.querySelector(':scope > :not([hidden])');
    if (target.picker.hidden) target.picker.open = false;
    updateTargetCount();
  }
  target.choices.addEventListener('click', e => {
    const order = e.target.closest('[data-component="C_BUTTON00"]');
    if (!order || order.classList.contains('dis')) return;
    target.picker.open = false;
    target.opener.focus({ preventScroll: true });
  });
  target.choices.addEventListener('change', updateTargetCount);
  let line = false;
  let wasOpen = false;
  panel.className = 'deck-battle-tools';
  summary.textContent = 'Battle tools';
  body.className = 'deck-battle-tools-body';
  panel.append(summary, body);
  dock.prepend(panel);
  // Native controls keep their defaults (including arrow navigation and Enter).
  // Their keystrokes shouldn't also pan the camera or invoke an RTS binding.
  panel.addEventListener('keydown', e => {
    if (e.key !== 'Escape') e.stopPropagation();
  });
  target.choices.addEventListener('keydown', e => {
    if (e.key !== 'Escape') e.stopPropagation();
  });
  function placeTool(node, rec) {
    const hardpoints = line && node.classList.contains('space-hardpoint-priority');
    const route = line && node.classList.contains('land-route-preview');
    const ground = line && node.classList.contains('land-tactical-utility');
    const fire = line && node.classList.contains('space-support-order');
    const dest = hardpoints
      ? target.choices
      : route || ground || fire
        ? utility
        : line && node.classList.contains('space-production')
          ? production
          : body;
    if (node.parentNode === dest) return;
    rec.reset?.();
    rec.reset = null;
    if (dest === utility) dest.insertBefore(node, stanceHost);
    else dest.append(node);
    if (dest === production && node.open) {
      node.open = false;
      rec.reset = () => (node.open = true);
    }
    if (hardpoints) {
      const art = actionIllustration(node, 'deck-hardpoint-art', 'hardpoints');
      node.prepend(art);
      rec.reset = () => art.remove();
      updateTargetCount();
    }
    if (route || fire) rec.reset = utilityTile(node, route ? 'route' : node.textContent === 'Hold fire' ? 'hold-fire' : 'resume-fire');
    if (ground) {
      const [aim, pickup] = node.querySelectorAll('button');
      const clear = [utilityTile(aim, 'aim'), utilityTile(pickup, 'pickup')];
      rec.reset = () => clear.forEach(fn => fn());
    }
  }
  function update(nodes) {
    const wanted = new Set(nodes);
    for (const [node, rec] of homes) {
      if (wanted.has(node)) continue;
      rec.reset?.();
      rec.home.replaceWith(node);
      homes.delete(node);
    }
    for (const node of wanted) {
      if (!homes.has(node)) {
        if (!node.isConnected) continue;
        const home = doc.createComment('battle tool position');
        node.before(home);
        homes.set(node, { home });
      }
      placeTool(node, homes.get(node));
    }
    panel.hidden = !body.childElementCount;
    syncTarget();
    if (!homes.size) {
      panel.open = false;
      wasOpen = false;
    } else if (line) panel.open = true;
  }
  return {
    targetOrders: target.choices,
    syncTarget,
    place(after) {
      if (!!after !== line) {
        if (after) wasOpen = panel.open;
        panel.open = after ? true : wasOpen;
        line = !!after;
        panel.classList.toggle('deck-tools-inline', line);
      }
      if (after ? after.nextElementSibling !== panel : dock.firstElementChild !== panel) {
        if (after) after.after(panel);
        else dock.prepend(panel);
      }
    },
    update,
    restore() {
      update([]);
      target.picker.remove();
      panel.remove();
    }
  };
}
