import { recoveryManifest, safePlaysetUrl } from './playset-recovery.js';

export const LOCK_EXT = '.swrplayset';
export function playsetLock(content) {
  return { format: 'swr-playset-lock', version: 1, ...recoveryManifest(content) };
}
export function readPlaysetLock(input) {
  if (input?.format !== 'swr-playset-lock' || input.version !== 1) throw Error('Choose a version 1 Workshop lockfile.');
  return playsetLock(input);
}
const element = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
export function playsetExchange(parent, ids) {
  const box = element('details');
  box.className = 'wx-mounted';
  const status = element('p', 'Lockfiles pin Workshop IDs, order, and installed Data revisions.');
  status.setAttribute('role', 'status');
  const rows = element('ul');
  const pick = element('input');
  pick.type = 'file';
  pick.accept = LOCK_EXT;
  pick.setAttribute('aria-label', 'Playset lockfile');
  const open = element('a', 'Open separate game');
  open.hidden = true;
  open.target = '_blank';
  open.rel = 'noopener';
  let manifest,
    revision = 0;
  const actions = [];
  function button(name, fn) {
    const b = element('button', name);
    b.type = 'button';
    b.onclick = async () => {
      const r = ++revision;
      open.hidden = true;
      for (const a of actions) a.disabled = true;
      status.textContent = 'Checking installed files…';
      try {
        await fn(r);
      } catch (e) {
        if (r === revision) status.textContent = e.message;
      } finally {
        if (r === revision) {
          for (const a of actions) a.disabled = false;
          sync();
        }
      }
    };
    actions.push(b);
    return b;
  }
  const request = async (verb, data = {}) => {
    const response = await fetch(`/api/title-workshop/${verb}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) throw Error(await response.text());
    return response.json();
  };
  function show(r, list, title) {
    if (r !== revision || !box.isConnected) return;
    status.textContent = title;
    rows.replaceChildren(...list.map(text => element('li', text)));
  }
  function ready(r, data, text) {
    if (r !== revision || !box.isConnected) return;
    open.href = safePlaysetUrl(data.url);
    open.hidden = false;
    status.textContent = text;
  }
  const diagnostics = button('Check dependencies', async r => {
    const { issues } = await request('diagnostics', { ids });
    show(r, issues, 'Only locally declared requirements are checked. No subscriptions or order were changed.');
  });
  const send = button('Export playset lockfile', async r => {
    const lock = readPlaysetLock(await request('lockfile', { ids }));
    if (r !== revision || !box.isConnected) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(lock, null, 2)], { type: 'application/json' }));
    const a = element('a');
    a.href = url;
    a.download = 'workshop' + LOCK_EXT;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Lockfile exported. No files or save data were included.';
  });
  const exact = button('Verify and prepare locked playset', async r =>
    ready(r, await request('recover', manifest), 'Exact order and file revisions verified. Your working order is unchanged.')
  );
  const safe = button('Prepare clean stock game', async r =>
    ready(
      r,
      await request('safe-start'),
      'Clean Forces of Corruption is ready in a separate origin. Your current playset and saves are untouched.'
    )
  );
  const sync = () => {
    exact.disabled = !manifest;
    send.disabled = diagnostics.disabled = !ids.length;
  };
  pick.onchange = async () => {
    const r = ++revision;
    manifest = null;
    open.hidden = true;
    rows.replaceChildren();
    sync();
    try {
      const file = pick.files[0];
      if (!file || !file.name.toLowerCase().endsWith(LOCK_EXT) || file.size > 16384)
        throw Error('Choose a .swrplayset file no larger than 16 KB.');
      const parsed = readPlaysetLock(JSON.parse(await file.text()));
      if (r !== revision) return;
      manifest = parsed;
      show(
        r,
        parsed.mods.map(m => `Workshop ${m.workshop} · ${m.files.slice(0, 17)}…`),
        'Review the order below. Import does not change the current playset.'
      );
    } catch (e) {
      if (r === revision) status.textContent = e.message;
    } finally {
      if (r === revision) {
        for (const a of actions) a.disabled = false;
        sync();
      }
    }
  };
  sync();
  box.append(element('summary', 'Playset safety & portability'), status, diagnostics, send, pick, exact, safe, open, rows);
  parent.append(box);
}
