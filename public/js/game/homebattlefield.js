import { loadMapHeader, loadMapPreview } from '../ted.js';
import { soloLibrary, battlefieldEntries } from './solooperationlibrary.js';

// A read-only slice of the current profile's real Skirmish catalog. No profile
// switches, saved drafts, generated battles or map-name guesses on Home.
export function mountHomeBattlefield(root, { button, profile }) {
  root.innerHTML = `<header class="bf-identity"><h1>Empire at War <span>Remastered</span></h1></header>
    <section class="bf-browser" aria-labelledby="bf-heading">
      <div class="bf-controls">
        <h2 id="bf-heading">Choose a battlefield</h2>
        <fieldset class="bf-domains"><legend>Battle type</legend>
          <label><input type="radio" name="bf-domain" value="land" checked><span>Land</span></label>
          <label><input type="radio" name="bf-domain" value="space"><span>Space</span></label>
        </fieldset>
        <label class="bf-picker">Battlefield <select></select></label>
        <div class="bf-stepper" role="group" aria-label="Browse battlefields">
          <button type="button" data-bf-step="-1" aria-label="Previous battlefield">‹</button>
          <span aria-hidden="true"></span>
          <button type="button" data-bf-step="1" aria-label="Next battlefield">›</button>
        </div>
      </div>
      <figure class="bf-recon">
        <figcaption><h3></h3><p></p></figcaption>
        <div class="bf-frame"><span>Reading installed battlefields…</span></div>
      </figure>
      <div class="bf-flow">
        <div class="bf-action"><p role="status" id="bf-status"></p></div>
        <button type="button" class="bf-retry" hidden>Retry catalog</button>
      </div>
    </section>`;
  const $ = s => root.querySelector(s),
    picker = $('select'), status = $('#bf-status'), retry = $('.bf-retry'),
    steps = [...root.querySelectorAll('[data-bf-step]')],
    position = $('.bf-stepper span'), art = $('.bf-frame'),
    caption = $('figcaption h3'), context = $('figcaption p'),
    go = button($('.bf-action'), 'TITLE_BATTLEFIELD', 'Set up skirmish');
  go.setAttribute('aria-describedby', status.id);
  let domain = 'land', serial = 0, fields = [], armed = null;
  const choices = { land: [], space: [] }, index = { land: 0, space: 0 };
  const live = n => n === serial && root.isConnected;
  function blankArt(message) {
    const fallback = document.createElement('span');
    fallback.textContent = message;
    art.replaceChildren(fallback);
  }
  function unavailable(message) {
    armed = null;
    go.disabled = picker.disabled = true;
    steps.forEach(b => (b.disabled = true));
    picker.replaceChildren(new Option('No selection', ''));
    caption.textContent = 'No battlefield selected';
    context.textContent = '';
    position.textContent = '—';
    status.textContent = message;
    blankArt('No map preview');
  }
  function changeDomain(key) {
    domain = key;
    fields = choices[domain];
    if (!fields.length) {
      serial++;
      unavailable('No installed ' + domain + ' battlefields in this profile.');
      return;
    }
    picker.disabled = false;
    picker.replaceChildren(...fields.map((f, i) => new Option(f.optionLabel, i)));
    picker.value = index[key];
    steps.forEach(b => (b.disabled = fields.length < 2));
    inspect();
  }
  async function inspect() {
    const f = fields[Number(picker.value)];
    if (!f) return;
    const n = ++serial;
    index[domain] = Number(picker.value);
    armed = null;
    go.disabled = true;
    position.textContent = `${index[domain] + 1} / ${fields.length}`;
    caption.textContent = f.listTitle || f.title;
    context.textContent = [f.world.name, domain === 'land' ? 'Land' : 'Space', f.p.name].join(' · ');
    status.textContent = 'Checking the installed map…';
    blankArt('Reading map preview…');
    const header = await loadMapHeader(f.file).catch(() => null);
    if (!live(n)) return;
    if (header?.kind !== (f.domain === 'land' ? 1 : 2)) {
      status.textContent = 'This map could not be read. Choose another battlefield.';
      blankArt('Map unavailable');
      return;
    }
    armed = { world: f.world.id, domain: f.domain, file: f.file };
    go.disabled = false;
    status.textContent = 'Opens setup with this map. Nothing starts yet.';
    const image = await loadMapPreview(f.file).catch(() => null);
    if (!live(n)) return;
    if (image) {
      image.setAttribute('role', 'img');
      image.setAttribute('aria-label', `Map preview: ${caption.textContent}`);
      art.replaceChildren(image);
    } else blankArt('No preview available for this map');
  }
  async function load() {
    const n = ++serial;
    retry.hidden = true;
    unavailable('Reading installed battlefields…');
    try {
      const data = await soloLibrary();
      if (!live(n)) return;
      const seen = new Set();
      for (const f of battlefieldEntries(data)) {
        if (f.p.id !== profile || seen.has(f.variantKey)) continue;
        seen.add(f.variantKey);
        const name = f.title || f.listTitle;
        choices[f.domain].push({ ...f, optionLabel: name === f.world.name || name.startsWith(f.world.name + ' ·') ? name : `${f.world.name} — ${name}` });
      }
      for (const list of Object.values(choices)) {
        const repeated = new Set(list.map(f => f.optionLabel).filter((label, i, all) => all.indexOf(label) < i));
        for (const f of list) if (repeated.has(f.optionLabel)) f.optionLabel += ` (${f.file})`;
      }
      for (const key of ['land', 'space']) {
        const preferred = choices[key].findIndex(f => f.world.name === 'Alderaan' && !f.authored);
        index[key] = Math.max(0, preferred);
      }
      changeDomain(domain);
    } catch {
      if (!live(n)) return;
      unavailable('Could not read the local battlefield catalog.');
      retry.hidden = false;
    }
  }
  picker.onchange = inspect;
  for (const b of steps) b.onclick = () => {
    picker.value = (index[domain] + Number(b.dataset.bfStep) + fields.length) % fields.length;
    inspect();
  };
  root.querySelector('.bf-domains').onchange = e => {
    if (e.target.checked) changeDomain(e.target.value);
  };
  // Do not let a domain change during the initial read invalidate the catalog
  // request; use the latest choice after the catalog arrives instead.
  const domainControls = [...root.querySelectorAll('input[name="bf-domain"]')];
  retry.onclick = start;
  function start() {
    domainControls.forEach(b => (b.disabled = true));
    return load().finally(() => domainControls.forEach(b => (b.disabled = false)));
  }
  unavailable('Reading installed battlefields…');
  return { start, selection: () => armed && { ...armed } };
}
