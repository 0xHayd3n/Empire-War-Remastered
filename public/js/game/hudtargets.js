import { hudPanelKey } from './hudplacement.js';

const excludeBody = '#view,#splash,#loading,#lobby,#briefFailure,#menu,#letterTop,#letterBottom,#frontOverlay,#buildTag,canvas,svg,script,style,.universal-settings,.hud-layout-editor,[data-universal-screen]:not([role="dialog"]):not(dialog),.letterbox,.pause-rim,.chase-reticle,.sh-scope';
const labels = {
  'IDD_GAME_OPTIONS_DIALOG': 'Pause menu', 'IDD_IN_GAME_OPTIONS_DIALOG': 'Game options',
  messages: 'Battle messages', encyc: 'Unit information', tooltip: 'Tooltip',
  'galactic-screen-text': 'Campaign messages', 'tactical-weapon-hud': 'Superweapon controls',
  'space-showcase': 'Battle sidebar', 'tactical-desk': 'Tactical tools', 'land-tactical-utility': 'Ground tactical controls',
  'space-stance-panel': 'Fleet stances', 'galactic-story-dialog': 'Mission briefing',
  'pause-view-toggle': 'Pause control', 'rightcol': 'Production and reinforcements'
};
const humanize = token => token.replace(/^IDD_/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
const tokenOf = node => node.dataset.hudModule || node.id || [...node.classList].find(c => !['hidden', 'modal', 'open', 'screen'].includes(c));

// Mounted script and native dialog IDs outlive their DOM nodes. Generic screen-space
// regions use their own root ID or class, not any state-dependent caption or CSS path.
export function hudTargets(doc, commandRoot, known, discover, saved) {
  const result = [], seen = new Set();
  function add(node, kind, token, label) {
    if (!node || !token || seen.has(node) || known.has(node) || node.closest('.hud-layout-editor,.universal-settings')) return;
    seen.add(node);
    const id = hudPanelKey(kind, token);
    if (discover || saved[id]) result.push({ node, id, label: label || labels[token] || humanize(token) });
  }
  for (const node of doc.getElementById('hud')?.children || []) {
    if (node === commandRoot || node.matches('#cmdbar')) continue;
    add(node, 'hud', tokenOf(node));
  }
  // Full-screen input veils stay anchored; only the dialog body moves.
  for (const node of doc.querySelectorAll('.dlg[data-layout-dialog]')) add(node, 'window', node.dataset.layoutDialog);
  add(doc.querySelector('#menu > .panel'), 'window', 'fallback-menu', 'Pause menu');
  for (const node of doc.body.children) {
    if (node.matches(excludeBody + ',#hud,.dlg-veil')) continue;
    if (node.matches('.script-shell[data-control]')) {
      add(node, 'window', node.dataset.control);
      continue;
    }
    if (node.matches('.native-panel[data-layout-panel]')) {
      add(node, 'overlay', node.dataset.layoutPanel);
      continue;
    }
    if (node.matches('dialog,[role="dialog"]')) {
      add(node, 'window', tokenOf(node));
      continue;
    }
    const token = tokenOf(node);
    if (!token || !/^(fixed|absolute)$/.test(doc.defaultView.getComputedStyle(node).position)) continue;
    const window = node.querySelector(':scope > [role="dialog"],:scope > .modal-box,:scope > .panel');
    add(window || node, window ? 'window' : 'overlay', token);
    // Full-screen first-person shell contains independent screen-space groups.
    if (node.matches('.bf-combat,.sh-ui')) {
      const last = result.at(-1);
      if (last?.node === node) result.pop();
      for (const child of node.children) add(child, 'hud', tokenOf(child));
    }
  }
  return result;
}

// Find the focused popup first, otherwise the last open window in DOM order.
// Shift+Alt+L is only hooked while a movable in-game window is actually visible.
export function activeHudWindow(layout) {
  const windows = hudTargets(document, layout.root, new Set(), true, {}).filter(r => r.id.startsWith('window-') && r.node.getBoundingClientRect().width);
  return (windows.find(r => r.node.contains(document.activeElement)) || windows.at(-1))?.id;
}
