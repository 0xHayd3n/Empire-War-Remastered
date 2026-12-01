// The launcher brokers only bounded display data. Saves stay at their original origins.
export function campaignSaveHost(frame, enter) {
  let listing, rows = [], coverJob, pending;
  const slot = s => typeof s === 'string' && /^[\w-]{1,120}$/.test(s);
  const stamp = s => typeof s === 'string' && s.length <= 40 && Number.isFinite(Date.parse(s));
  const clean = (s, n = 160) => typeof s === 'string' ? s.slice(0, n) : '';
  async function mount(id) {
    const r = await fetch('/api/mount/' + encodeURIComponent(id), { method: 'POST', signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw Error('Profile unavailable');
    const u = new URL((await r.json()).url);
    if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1') throw Error('Unavailable local profile');
    return u.origin;
  }
  function read(origin, row) {
    const request = crypto.randomUUID(), child = document.createElement('iframe'), u = new URL('/campaign-saves.html', origin);
    u.searchParams.set('request', request);
    if (row) {
      u.searchParams.set('slot', row.id);
      u.searchParams.set('saved', row.saved);
    }
    return new Promise((resolve, reject) => {
      child.hidden = true;
      child.title = 'Read local campaign checkpoint metadata';
      const end = (result, err) => {
        clearTimeout(timer);
        removeEventListener('message', message);
        child.remove();
        err ? reject(err) : resolve(result);
      };
      const message = e => {
        const m = e.data;
        if (e.source === child.contentWindow && e.origin === origin && m?.kind === 'campaign-save-reader' && m.request === request)
          end(m, m.error && Error('Checkpoints unavailable'));
      };
      const timer = setTimeout(() => end(null, Error('Checkpoint reader timed out')), 12000);
      addEventListener('message', message);
      child.src = u.href;
      document.body.append(child);
    });
  }
  function list() {
    if (!listing) {
      listing = (async () => {
        const response = await fetch('/api/campaign-save-profiles', { signal: AbortSignal.timeout(4000) });
        if (!response.ok) throw Error('Campaign profiles unavailable');
        const profiles = await response.json();
        let index = 0, incomplete = false;
        const found = [];
        await Promise.all(Array.from({ length: 3 }, async () => {
          while (index < profiles.length) {
            const p = profiles[index++];
            try {
              const origin = await mount(p.id), data = await read(origin);
              for (const r of (data.rows || []).slice(0, 100)) {
                if (!slot(r.id) || r.id === 'resume' || !stamp(r.saved) || !['conquest', 'story'].includes(r.family)) continue;
                found.push({ profile: p.id, mod: p.name, origin, id: r.id, saved: r.saved, family: r.family, name: clean(r.name), campaign: clean(r.campaign), location: clean(r.location) });
              }
            } catch { incomplete = true; }
          }
        }));
        rows = found.sort((a, b) => Date.parse(b.saved) - Date.parse(a.saved) || a.profile.localeCompare(b.profile) || a.id.localeCompare(b.id));
        return { rows: rows.map(({ origin, ...r }) => r), incomplete };
      })().finally(() => { listing = null; });
    }
    return listing;
  }
  function match(m) {
    return rows.find(r => r.profile === m.profile && r.id === m.slot && r.saved === m.saved);
  }
  return async function receive(m, origin) {
    const kind = m?.kind, request = m?.request;
    if (!['campaign-save-list', 'campaign-save-cover', 'campaign-save-open', 'campaign-save-claim'].includes(kind)) return;
    if (!/^[\da-f-]{36}$/.test(request || '')) return true;
    const send = body => frame.contentWindow.postMessage({ kind: kind + '-result', request, ...body }, origin);
    try {
      if (kind === 'campaign-save-list') send(await list());
      else if (kind === 'campaign-save-claim') {
        if (pending?.origin === origin && pending?.token === m.token && pending.expires > Date.now()) {
          const { row } = pending;
          pending = null;
          send({ row });
        } else send({ error: 'This continuation request is no longer available.' });
      } else {
        const row = match(m);
        if (!row) throw Error('This checkpoint is not in the latest list. Reopen Recent Saves.');
        if (kind === 'campaign-save-cover') {
          if (row !== rows[0]) throw Error('Checkpoint changed');
          const key = JSON.stringify([row.origin, row.id, row.saved]);
          if (coverJob?.key !== key) coverJob = { key, result: read(row.origin, row) };
          const { cover } = await coverJob.result;
          const ok = cover && ['battlefield', 'campaign-chart'].includes(cover.kind) && typeof cover.src === 'string' && cover.src.length < 100000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(cover.src);
          send({ cover: ok ? cover : null });
        } else {
          if (pending?.expires > Date.now()) throw Error('A checkpoint is already opening.');
          const token = crypto.randomUUID();
          pending = { token, origin: row.origin, expires: Date.now() + 120000, row: { id: row.id, saved: row.saved, family: row.family } };
          try {
            if (!await enter(row.profile, token)) throw Error('Could not open the checkpoint’s profile.');
          } catch (e) {
            if (pending?.token === token) pending = null;
            throw e;
          }
        }
      }
    } catch (e) {
      send({ error: e.message });
    }
    return true;
  };
}
