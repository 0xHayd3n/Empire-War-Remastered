const key = 'swr-combat-captions';
let enabled;
export function combatCaptions() {
  if (enabled === undefined)
    try {
      enabled = localStorage.getItem(key) === '1';
    } catch {
      enabled = false;
    }
  return enabled;
}
export function setCombatCaptions(on) {
  enabled = !!on;
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {}
  if (!enabled) document.querySelector('.combat-caption')?.remove();
}
export function combatCaption(name, pan) {
  if (!Number.isFinite(pan)) return '';
  const kind = /BOMBING.?RUN|BOMBER.?INCOMING/i.test(name)
    ? 'Bombing run'
    : /ORBITAL.?BOMBARD/i.test(name)
      ? 'Orbital bombardment'
      : /EXPLOSION|UNIT_.*_DEATH_SFX|SPACE_.*DESTROY/i.test(name)
        ? 'Explosion'
        : /TORPEDO|MISSILE/i.test(name)
          ? 'Projectile fire'
          : '';
  return kind ? `${kind} · ${pan < -0.3 ? 'left' : pan > 0.3 ? 'right' : 'centre'}` : '';
}
let last, timer;
export function postCombatCaption(name, pan) {
  if (!combatCaptions()) return;
  const hud = document.getElementById('hud');
  if (!window.game?.world || !hud || hud.classList.contains('hidden') || !hud.isConnected) return;
  const text = combatCaption(name, pan);
  if (!text) return;
  const now = performance.now();
  if (now - last < 500) return;
  last = now;
  let node = hud.querySelector('.combat-caption');
  if (!node) {
    node = document.createElement('div');
    node.className = 'combat-caption';
    node.setAttribute('role', 'status');
    hud.append(node);
  }
  node.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => node.remove(), 2100);
}
