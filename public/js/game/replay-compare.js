const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function compareBranches(a, b) {
  const fork = a?.forkStep;
  if (!Number.isSafeInteger(fork) || fork < 1 || fork !== b?.forkStep || a.until <= fork || b.until <= fork)
    throw Error('Choose two new Replay Takeover exports from the same fork point.');
  if (a.build !== b.build || !same(a.content, b.content) || !same(a.setup, b.setup))
    throw Error('The branches need the same build, content order and battle setup.');
  const prefix = r => r.inputs.filter(e => Array.isArray(e) && e[0] < fork);
  if (!same(prefix(a), prefix(b))) throw Error('Recorded inputs before takeover differ.');
  const until = Math.min(a.until, b.until);
  const stats = r => {
    const input = r.inputs.filter(
      e => Array.isArray(e) && Number.isSafeInteger(e[0]) && e[0] >= fork && e[0] < until && e[1] >= 0 && typeof e[2]?.c === 'string'
    );
    const relevant = (Array.isArray(r.timeline) ? r.timeline : []).filter(e => e?.step >= fork && e.step <= until);
    return {
      orders: input.length,
      losses: relevant.filter(e => e.kind === 'loss-detail').length,
      firstReserve: input.find(([, , cmd]) => cmd.c === 'reinforce')?.[0] ?? null,
      actions: input.slice(0, 10).map(([step, , cmd]) => ({ step, label: cmd.c.slice(0, 40) }))
    };
  };
  return { fork, until, left: stats(a), right: stats(b) };
}
export function replayComparePanel(parent, read) {
  const panel = document.createElement('dialog');
  panel.className = 'replay-compare';
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const title = make('h2', 'Compare replay branches');
  panel.setAttribute('aria-label', title.textContent);
  const data = make('p', 'Choose two .swrreplay files recorded from the same Replay Takeover point. Files stay on this device.');
  const out = make('p', 'Select both branches.');
  out.setAttribute('role', 'status');
  const list = make('div', ''),
    close = make('button', 'Close comparison');
  close.type = 'button';
  close.onclick = () => panel.close();
  panel.onclose = () => panel.remove();
  const reads = [],
    tokens = [0, 0],
    slots = ['A', 'B'].map((name, i) => {
      const row = make('label', `Branch ${name} `),
        picker = make('input', '');
      picker.type = 'file';
      picker.accept = '.swrreplay';
      row.append(picker);
      picker.onchange = async () => {
        list.replaceChildren();
        reads[i] = null;
        const token = ++tokens[i];
        if (!picker.files[0]) return;
        out.textContent = `Reading branch ${name}…`;
        try {
          const r = await read(picker.files[0]);
          if (token !== tokens[i] || !panel.open) return;
          if (!r) throw Error('Choose a .swrreplay file.');
          reads[i] = r;
          if (!reads[0] || !reads[1]) {
            out.textContent = 'Select the other branch.';
            return;
          }
          const c = compareBranches(...reads);
          const elapsed = s => `${((s - c.fork) / 30).toFixed(1)}s`;
          out.textContent = `Same takeover at tick ${c.fork} · comparing the next ${elapsed(c.until)} recorded on both sides.`;
          for (const [label, s] of [
            ['A', c.left],
            ['B', c.right]
          ]) {
            const h = make('section', '');
            h.append(
              make('h3', `Branch ${label}`),
              make('p', `${s.orders} recorded orders · ${s.losses} recorded friendly ship losses`),
              make('p', `First reserve order: ${s.firstReserve == null ? 'none in window' : '+' + elapsed(s.firstReserve)}`)
            );
            const steps = make('ol', '');
            for (const e of s.actions) steps.append(make('li', `+${elapsed(e.step)} · ${e.label}`));
            h.append(steps);
            list.append(h);
          }
        } catch (e) {
          if (token === tokens[i]) out.textContent = e.message;
        }
      };
      return row;
    });
  panel.append(title, data, ...slots, out, list, close);
  parent.append(panel);
  panel.showModal();
}
