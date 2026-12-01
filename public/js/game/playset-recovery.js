const id = s => typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s);
const signature = s => typeof s === 'string' && /^inv1:[0-9a-f]{64}$/.test(s);

export function recoveryManifest(content) {
  if (content?.edition !== 'foc' || !Array.isArray(content.mods) || !content.mods.length || content.mods.length > 64)
    throw Error('This save does not name an ordered Forces of Corruption Workshop playset.');
  const mods = content.mods.map(m => {
    if (m?.source !== 'mounted' || !id(m.workshop) || !signature(m.files) || m.packRevision)
      throw Error(
        'Exact recovery requires a Workshop playset save with recorded file revisions. Use the original profile for older saves, packs or local overlays.'
      );
    return { source: 'mounted', workshop: m.workshop, files: m.files };
  });
  if (new Set(mods.map(m => m.workshop)).size !== mods.length) throw Error('The recorded Workshop order is ambiguous.');
  return { edition: 'foc', mods };
}

export function safePlaysetUrl(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'http:' ||
    u.hostname !== '127.0.0.1' ||
    !u.port ||
    u.pathname !== '/play.html' ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw Error('Unexpected game address.');
  return u.href;
}

export function recoveryDesk(root, readSave) {
  const box = document.createElement('details');
  box.className = 'wx-mounted';
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const picker = make('input', '');
  picker.type = 'file';
  picker.accept = '.swrsave';
  picker.setAttribute('aria-label', 'Campaign save to recover');
  const note = make(
    'p',
    'Choose an exported campaign save. Its ordered Workshop playset will open separately; your current profile stays open.'
  );
  note.setAttribute('role', 'status');
  const order = document.createElement('ol');
  const prepare = make('button', 'Prepare recorded playset');
  prepare.type = 'button';
  prepare.disabled = true;
  const open = make('a', 'Open verified playset in a new tab');
  open.hidden = true;
  open.target = '_blank';
  open.rel = 'noopener';
  box.append(make('summary', 'Recover a campaign save’s playset'), note, picker, order, prepare, open);
  root.append(box);
  let manifest,
    generation = 0;
  picker.onchange = async () => {
    const turn = ++generation;
    manifest = null;
    prepare.disabled = open.hidden = true;
    open.removeAttribute('href');
    order.replaceChildren();
    if (!picker.files?.length) return;
    try {
      const save = await readSave(picker.files[0]);
      if (save.mode !== 'galactic' && !save.campaign) throw Error('Choose a Galactic Conquest or story campaign save.');
      const wanted = recoveryManifest(save.content);
      if (turn !== generation) return;
      manifest = wanted;
      for (const m of wanted.mods) order.append(make('li', `Workshop ${m.workshop}`));
      note.textContent = `${save.name} · first item has highest priority.`;
      prepare.disabled = false;
    } catch (e) {
      if (turn === generation) note.textContent = e.message;
    }
  };
  prepare.onclick = async () => {
    if (!manifest || prepare.disabled) return;
    const turn = generation;
    prepare.disabled = true;
    note.textContent = 'Checking installed files and ordered playset…';
    try {
      const response = await fetch('/api/title-workshop/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manifest)
      });
      if (!response.ok) throw Error(await response.text());
      const href = safePlaysetUrl((await response.json()).url);
      if (turn !== generation) return;
      open.href = href;
      open.hidden = false;
      note.textContent = 'Playset verified. Open it, then import the same file from Load Game. No save was copied or overwritten.';
    } catch (e) {
      if (turn === generation) {
        note.textContent = e.message;
        prepare.disabled = false;
      }
    }
  };
}
