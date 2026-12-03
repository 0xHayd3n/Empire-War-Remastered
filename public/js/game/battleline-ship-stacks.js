import { db } from '../gamedata.js';

const unitName = type => db.t(type.str('Text_ID')) || type.name.replace(/_/g, ' ');

// The disclosure is in the top layer, outside the scrollport's clip. It
// selects real ships through their normal selection route, not proxy abilities.
export function mountShipStacks(bar, cards, wrappers) {
  const doc = cards.ownerDocument,
    win = doc.defaultView;
  const popup = doc.createElement('section'),
    list = doc.createElement('div'),
    heading = doc.createElement('strong');
  const counts = new Map();
  popup.className = 'deck-ship-picker';
  popup.id = 'deck-ship-picker';
  popup.setAttribute('popover', 'auto');
  popup.setAttribute('role', 'region');
  popup.setAttribute('aria-labelledby', 'deck-ship-picker-title');
  heading.id = 'deck-ship-picker-title';
  const help = doc.createElement('p');
  help.textContent = 'Select a ship to see its individual abilities.';
  popup.append(heading, help, list);
  bar.root.append(popup);
  let active, members, focusUnit;
  const live = rec => {
    const selected = new Set(bar.ui.selection);
    return bar.slots[rec.slot]?.item?.group?.filter(u => !u.dead && selected.has(u)) || [];
  };
  function close(restoreFocus = false) {
    if (!active) return;
    const button = active.button;
    button.setAttribute('aria-expanded', 'false');
    active = members = null;
    if (popup.matches(':popover-open')) popup.hidePopover();
    if (restoreFocus && button.isConnected) button.focus({ preventScroll: true });
  }
  function position() {
    if (!active) return;
    const a = active.button.getBoundingClientRect(),
      clip = cards.getBoundingClientRect();
    if (a.left < clip.left - 1 || a.right > clip.right + 1 || !a.height) return close();
    const pad = 8,
      w = popup.offsetWidth;
    popup.style.left = `${Math.max(pad, Math.min(a.x + (a.width - w) / 2, win.innerWidth - pad - w))}px`;
    const space = a.top - pad * 2;
    popup.style.maxHeight = `${Math.max(1, space > 110 ? space : win.innerHeight - a.bottom - pad * 2)}px`;
    popup.style.top = `${space > 110 ? a.top - popup.offsetHeight - 5 : a.bottom + 5}px`;
  }
  function render(units) {
    members = units;
    heading.textContent = unitName(units[0].type);
    list.replaceChildren(
      ...units.map((unit, i) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.autofocus = i === 0;
        const label = doc.createElement('b'),
          vitals = doc.createElement('span');
        label.textContent = `${unitName(unit.type)} ${i + 1}`;
        const refresh = () => {
          const hp = Math.round(100 * (unit.healthFrac ?? 1)),
            shield =
              unit.maxShield > 0 && !unit.isSquad
                ? ` · Shields ${unit.shieldBarDown ? 0 : Math.round((100 * unit.shield) / unit.maxShield)}%`
                : '';
          const status = `Health ${hp}%${shield}`;
          if (vitals.textContent !== status) vitals.textContent = status;
        };
        refresh();
        button.updateVitals = refresh;
        button.append(label, vitals);
        button.onclick = () => {
          if (!active || !live(active).includes(unit)) return;
          close();
          bar.ui.select([unit], false);
          bar.ui.hudTimer = 0;
          // The bar recycles its nodes. Focus the now-selected ship after the
          // next real bar refresh rather than the previous stack's slot.
          focusUnit = unit;
        };
        return button;
      })
    );
  }
  function toggle(rec) {
    if (active === rec) return close(true);
    close();
    const units = live(rec);
    if (units.length < 2 || bar.game.menus?.open || bar.game.controlsLocked) return;
    active = rec;
    render(units);
    popup.showPopover();
    rec.button.setAttribute('aria-expanded', 'true');
    position();
    if (active) list.firstElementChild?.focus({ preventScroll: true });
  }
  popup.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
    e.stopPropagation();
  });
  popup.addEventListener('toggle', () => {
    if (active && !popup.matches(':popover-open')) close();
  });
  cards.addEventListener('scroll', position, { passive: true });
  win.addEventListener('resize', position);
  return {
    update(enabled) {
      if (!enabled) {
        close();
        focusUnit = null;
      }
      wrappers.forEach((wrapper, slot) => {
        const item = enabled && bar.slots[slot]?.item,
          amount = item?.group?.length || 0;
        const card = bar.slots[slot]?.el;
        card?.toggleAttribute('data-stacked-ships', amount > 1);
        if (!wrapper) return;
        let rec = counts.get(slot);
        if (amount < 2) {
          if (rec === active) close();
          if (rec) {
            rec.button.remove();
            counts.delete(slot);
          }
          return;
        }
        if (!rec) {
          const button = doc.createElement('button');
          button.type = 'button';
          button.className = 'deck-ship-count';
          button.setAttribute('aria-controls', popup.id);
          button.setAttribute('aria-expanded', 'false');
          button.onkeydown = e => {
            if (e.key !== 'Escape') e.stopPropagation();
          };
          wrapper.append(button);
          rec = { button, slot };
          button.onclick = () => toggle(rec);
          counts.set(slot, rec);
        }
        const label = `Show ${amount} ships: ${unitName(item.unit.type)}`;
        if (rec.button.title !== label) {
          rec.button.textContent = String(amount);
          rec.button.title = label;
          rec.button.setAttribute('aria-label', label);
        }
      });
      if (active) {
        const units = live(active);
        if (
          units.length < 2 ||
          units[0].type !== members[0].type ||
          units[0].player !== members[0].player ||
          bar.game.menus?.open ||
          bar.game.controlsLocked
        )
          close();
        else if (units.length !== members.length || units.some((u, i) => u !== members[i])) {
          const index = [...list.children].indexOf(doc.activeElement);
          render(units);
          list.children[Math.min(Math.max(0, index), units.length - 1)].focus({ preventScroll: true });
          position();
        } else for (const button of list.children) button.updateVitals();
      }
      if (focusUnit && enabled) {
        const focusSlot = bar.slots.find(({ item }) => item?.unit === focusUnit && !item.group);
        if (focusSlot) {
          focusUnit = null;
          focusSlot.el.focus();
        } else if (!bar.ui.selection.includes(focusUnit)) focusUnit = null;
      }
    },
    restore() {
      close();
      for (const [slot, { button }] of counts) {
        bar.slots[slot].el.removeAttribute('data-stacked-ships');
        button.remove();
      }
      counts.clear();
      cards.removeEventListener('scroll', position);
      win.removeEventListener('resize', position);
      popup.remove();
    }
  };
}
