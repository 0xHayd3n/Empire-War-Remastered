import { el, action, option, universalHost, profile } from './commandui.js';
import { classifySave } from './modesaves.js';
import { recentCampaignRows } from './recent-campaign-rows.js';
import { getSave } from './savegame.js';

function requestHost(kind, body = {}, signal) {
  const host = universalHost();
  if (!host || parent === window) return Promise.reject(Error('Open the Universal launcher.'));
  return new Promise((resolve, reject) => {
    const request = crypto.randomUUID();
    const stop = new AbortController();
    const finish = (value, error) => {
      clearTimeout(timer);
      stop.abort();
      error ? reject(error) : resolve(value);
    };
    const timer = setTimeout(() => finish(null, Error('The launcher didn’t respond. Try reopening Recent Saves.')), kind === 'campaign-save-list' ? 80000 : 15000);
    addEventListener('message', e => {
      if (e.source === parent && e.origin === host && e.data?.kind === kind + '-result' && e.data.request === request)
        finish(e.data, e.data.error && Error(e.data.error));
    }, { signal: stop.signal });
    const abort = () => finish(null, Error('Cancelled'));
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { signal: stop.signal, once: true });
    parent.postMessage({ kind, request, ...body }, host);
  });
}
const handle = row => ({ profile: row.profile, slot: row.id, saved: row.saved });
export async function latestCampaignCover(signal) {
  const { rows } = await requestHost('campaign-save-list', {}, signal);
  if (!rows.length) return null;
  const { cover } = await requestHost('campaign-save-cover', handle(rows[0]), signal);
  if (!cover) return null;
  const image = new Image();
  image.alt = '';
  image.src = cover.src;
  await image.decode();
  return { image, kind: cover.kind };
}
export async function claimRecentCampaign(token) {
  if (!/^[\da-f-]{36}$/.test(token || '')) return null;
  return (await requestHost('campaign-save-claim', { token })).row;
}
async function verifyRecentCampaign({ id, saved, family }) {
  const snap = await getSave(id);
  return snap?.saved === saved && await classifySave(snap) === family;
}

export function openRecentCampaigns({ load, back, signal }) {
  const d = el('dialog', 'campaign-picker recent-campaigns');
  d.setAttribute('aria-labelledby', 'recent-campaign-heading');
  d.innerHTML = `<h2 id="recent-campaign-heading">Recent Saves</h2>
    <label>Campaign <select aria-label="Filter by campaign" disabled></select></label>
    <p role="status">Reading campaign saves…</p><div class="checkpoint-rows"></div><footer></footer>`;
  const filter = d.querySelector('select'), status = d.querySelector('p'), list = d.querySelector('.checkpoint-rows'),
    events = new AbortController();
  let rows = [], incomplete = false, pending = false;
  const remove = () => {
    events.abort();
    d.close();
    d.remove();
  };
  signal?.addEventListener('abort', remove, { signal: events.signal, once: true });
  const close = () => {
    if (pending) return;
    remove();
    back();
  };
  d.onkeydown = e => e.stopPropagation();
  d.oncancel = e => { e.preventDefault(); close(); };
  const backButton = action(d.querySelector('footer'), 'Back', close);
  document.body.append(d);
  d.showModal();
  backButton.focus();
  const type = row => row.family === 'story' ? 'Story campaign' : 'Galactic Conquest';
  const campaign = row => {
    if (!row.campaign) return type(row);
    const native = /^Full_Story_Campaign_(Rebel|Empire|Underworld)$/i.exec(row.campaign);
    return native ? `${native[1]} Story Campaign` : row.campaign.replaceAll('_', ' ');
  };
  const key = row => JSON.stringify([row.profile, row.family, row.campaign]);
  function render() {
    list.replaceChildren();
    const shown = filter.value ? rows.filter(row => key(row) === filter.value) : rows;
    status.textContent = !shown.length ? (incomplete ? 'No saves found in the profiles that responded.' : 'No campaign saves yet.')
      : incomplete ? 'Some installed profiles could not be read.' : '';
    for (const row of shown) {
      const b = action(list, '', () => choose(row, b), 'index-row');
      const when = new Date(row.saved).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      b.append(el('strong', '', row.name || 'Campaign save'), el('small', '', [campaign(row), row.mod, row.location, when].filter(Boolean).join(' · ')));
    }
  }
  async function choose(row, button) {
    if (pending) return;
    pending = true;
    status.textContent = 'Opening checkpoint…';
    list.inert = backButton.disabled = filter.disabled = true;
    try {
      if (row.profile === profile()) {
        if (!await verifyRecentCampaign(row)) throw Error('That checkpoint changed or was removed. Reopen Recent Saves.');
        pending = false;
        close();
        void load(row);
      } else await requestHost('campaign-save-open', handle(row), events.signal);
    } catch (e) {
      if (!d.open) return;
      list.inert = backButton.disabled = pending = false;
      filter.disabled = filter.options.length < 3;
      status.textContent = e.message;
      button.focus();
    }
  }
  (async () => {
    try {
      ({ rows, incomplete } = await requestHost('campaign-save-list', {}, events.signal));
    } catch {
      if (!d.open) return;
      rows = (await recentCampaignRows().catch(() => [])).map(r => ({ ...r, profile: profile(), location: r.summary?.planet }));
      incomplete = true;
    }
    if (!d.open) return;
    option(filter, '', 'All campaigns');
    const campaigns = new Map(rows.map(row => [key(row), [campaign(row), row.mod].filter(Boolean).join(' · ')]));
    for (const [id, label] of [...campaigns].sort((a, b) => a[1].localeCompare(b[1]))) option(filter, id, label);
    filter.disabled = campaigns.size < 2;
    filter.onchange = render;
    render();
  })();
}
