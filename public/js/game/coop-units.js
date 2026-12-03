const orders = new Set(['move', 'face', 'formmove', 'attack', 'guard', 'stop', 'ability', 'ability-auto']);
export const assignable = u => u && !u.dead && !u.hyper && !u.retreated && !u.direct && !u.isStation && (u.isSquad || u.isMobile);
const unitIds = cmd => (cmd.c === 'formmove' ? (Array.isArray(cmd.p) ? cmd.p.map(p => Array.isArray(p) && p[0]) : null) : cmd.u);
export function roleOrder(support, peer, cmd, gone, assigned) {
  if (support === null) return true;
  if (peer === support && gone.has(peer)) return false;
  if (peer === support && cmd.c === 'reinforce') return true;
  if (peer === 0 && cmd.c === 'reinforce') return gone.has(support);
  if (peer === support && !orders.has(cmd.c)) return false;
  if (!orders.has(cmd.c)) return peer === 0;
  const ids = unitIds(cmd);
  if (!Array.isArray(ids) || !ids.length || ids.length > 128) return false;
  return ids.every(id => Number.isSafeInteger(id) && (peer === support ? assigned.has(id) : gone.has(support) || !assigned.has(id)));
}

export function coopUnits(game, panel) {
  const host = game.setup.net.me === 0;
  const button = text => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    panel.append(b);
    return b;
  };
  const status = document.createElement('span');
  const focus = button('Select Support units');
  focus.onclick = () => game.ui.select(game.world.selectables().filter(u => assignable(u) && game.lock?.assignments.has(u.id)));
  if (host) {
    for (const [text, on] of [
      ['Assign selection to Support', true],
      ['Return selection to Commander', false]
    ]) {
      button(text).onclick = () => {
        if (
          !game.lock?.assignUnits(
            game.ui.mine().map(u => u.id),
            on
          )
        )
          status.textContent = 'Select friendly field units after arrival.';
      };
    }
  }
  panel.append(status);
  return count => {
    status.textContent = count
      ? `Support commands ${count} assigned unit${count === 1 ? '' : 's'}.`
      : 'No field units assigned to Support.';
  };
}
