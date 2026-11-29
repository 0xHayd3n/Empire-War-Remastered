// HTML title attributes use the OS/browser bubble. Keep their text for game
// tooltips and accessibility; authored encyclopedia and survey cards are separate.
export function installInterfaceTips() {
  const body = document.body;
  const moveTitle = el => {
    const text = el.getAttribute('title');
    if (text === null) return;
    el.removeAttribute('title');
    if (!text) { delete el.dataset.swrTip; return; }
    el.dataset.swrTip = text;
    if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !el.textContent.trim()) {
      if (el.matches('button, input, select, [role="button"]')) el.setAttribute('aria-label', text);
    }
  };
  const scan = el => {
    if (!(el instanceof HTMLElement)) return;
    if (el.hasAttribute('title')) moveTitle(el);
    for (const child of el.querySelectorAll('[title]')) if (child instanceof HTMLElement) moveTitle(child);
  };
  scan(document.documentElement);
  new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'attributes') {
        if (r.target instanceof HTMLElement && r.target.hasAttribute('title')) moveTitle(r.target);
      } else for (const el of r.addedNodes) scan(el);
    }
    if (target && (!target.isConnected || !target.dataset.swrTip)) dismiss();
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

  const tip = document.createElement('div');
  tip.className = 'swr-interface-tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  body.append(tip);
  let target = null, timer = 0;
  function dismiss() {
    clearTimeout(timer);
    timer = 0;
    tip.hidden = true;
    target = null;
  }
  function point(e, node) {
    const next = node?.closest?.('[data-swr-tip]');
    if (e.buttons || e.pointerType === 'touch') { dismiss(); return; }
    if (target === next) return;
    dismiss();
    if (!next) return;
    target = next;
    const { clientX: x, clientY: y } = e;
    timer = setTimeout(() => {
      if (!next.isConnected || !next.getClientRects().length || !next.dataset.swrTip) return;
      tip.textContent = next.dataset.swrTip;
      tip.hidden = false;
      const { width, height } = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - width - 8))}px`;
      tip.style.top = `${Math.max(8, y + 20 + height <= innerHeight - 8 ? y + 20 : y - height - 8)}px`;
    }, 650);
  }
  addEventListener('pointerover', e => point(e, e.target), true);
  addEventListener('pointerout', e => point(e, e.relatedTarget), true);
  for (const name of ['pointerdown', 'wheel', 'blur', 'keydown', 'pointercancel']) addEventListener(name, dismiss, true);
}
