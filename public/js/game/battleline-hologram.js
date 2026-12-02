import { iconUrl } from '../icons.js';

// Owns only what the projector displays. The live tooltip renderer, advisor,
// unit portraits and selection still belong to the tactical command bar.
export function hologramSignal({ selected, preview }) {
  return selected ? 'selection' : preview ? 'preview' : 'idle';
}

export function mountBattleHologram(bar, rail, commands) {
  const doc = rail.ownerDocument;
  const make = (tag, cls) => Object.assign(doc.createElement(tag), { className: cls });
  const bezel = make('section', 'deck-projector deck-projector-details');
  bezel.setAttribute('aria-label', 'Command preview hologram');
  const roster = make('div', 'deck-projector-roster');
  const subject = make('section', 'deck-projector deck-projector-subject');
  subject.setAttribute('aria-label', 'Unit details hologram');
  const notices = make('section', 'deck-projector deck-projector-notices');
  notices.setAttribute('aria-label', 'Battle communications');
  const stage = make('div', 'deck-projector-stage'),
    subjectStage = make('div', 'deck-projector-stage'),
    feed = make('div', 'deck-projector-stage');
  subject.append(subjectStage);
  const advisor = make('div', 'deck-projector-advisor'),
    copy = make('p', 'deck-projector-copy');
  const log = make('button', 'deck-projector-log');
  log.type = 'button';
  log.textContent = 'Advisor log';
  log.onclick = () => bar.game.advisor?.openLog?.();
  advisor.setAttribute('role', 'status');
  advisor.append(copy);
  const portrait = make('span', 'deck-comms-portrait'),
    droid = make('img', 'deck-comms-droid'),
    transcript = make('div', 'deck-comms-transcript');
  const incoming = make('h2', 'deck-comms-heading');
  incoming.textContent = 'Incoming transmission';
  incoming.hidden = true;
  droid.alt = '';
  portrait.setAttribute('aria-hidden', 'true');
  portrait.append(droid);
  transcript.append(incoming, advisor);
  feed.append(portrait, transcript);
  notices.append(feed, log);
  bezel.append(stage, notices);
  commands.append(bezel);
  roster.append(subject);
  rail.prepend(roster);
  const messages = doc.getElementById('messages');
  const events = new AbortController(),
    opts = { signal: events.signal };
  const targetOf = node =>
    node?.closest?.(
      '.deck-quick-tile, [data-deck-action], .deck-plan-toggle, .deck-support .hb, [data-utility-tile], .deck-command-picker > summary'
    );
  let home,
    messageHome,
    advice,
    active = false,
    signal,
    hovered,
    focused,
    tip;
  bar.root.addEventListener('pointerover', e => (hovered = targetOf(e.target)), opts);
  bar.root.addEventListener('pointerout', e => (hovered = targetOf(e.relatedTarget)), opts);
  bar.root.addEventListener('focusin', e => (focused = targetOf(e.target)), opts);
  bar.root.addEventListener('focusout', e => (focused = targetOf(e.relatedTarget)), opts);
  function controlTip() {
    if (!active) return null;
    const node = hovered || (focused?.matches(':focus-visible, :has(:focus-visible)') && focused);
    if (!node || !bar.root.contains(node) || !node.getClientRects().length) return null;
    const text = node.dataset.deckCommandName || node.title || node.dataset.swrTip || node.getAttribute('aria-label') || node.dataset.deckLabel;
    if (!text) return null;
    const warning = node.dataset.component === 'B_RETREAT' ? bar.game.retreatWarning?.() : '';
    const help = warning || node.dataset.deckCommandHelp;
    const key = `${text}|${help || ''}`;
    if (tip?.id !== node || tip.key !== key)
      tip = {
        id: node,
        key,
        show() {
          const box = bar.info,
            heading = make('strong', 'deck-projector-control-name');
          heading.textContent = text;
          bar.infoKey = 'control|' + key;
          bar.infoPinned = false;
          box.replaceChildren(heading);
          if (node.dataset.supportArt) {
            const art = node.querySelector('.deck-support-glyph')?.cloneNode(true);
            const mounted = node.querySelector('.hb-art-icon:not([hidden])');
            const image = mounted && getComputedStyle(mounted).backgroundImage;
            if (image && image !== 'none' && node.dataset.supportArt === 'space') {
              const face = make('span', 'deck-projector-support-art');
              face.style.backgroundImage = image;
              face.setAttribute('aria-hidden', 'true');
              heading.before(face);
            } else if (art) {
              art.classList.add('deck-projector-support-art');
              heading.before(art);
            }
          }
          if (help && help !== text) {
            const details = make('p', warning ? 'deck-projector-control-help deck-retreat-warning' : 'deck-projector-control-help');
            details.textContent = help;
            box.append(details);
          }
          box.classList.remove('hint', 'hidden');
        }
      };
    return tip;
  }
  function enable(on) {
    if (on === active) return;
    active = on;
    const { info } = bar;
    if (on) {
      if (info?.parentNode) {
        home = doc.createComment('native encyclopedia position');
        info.before(home);
        stage.append(info);
      }
      if (messages?.parentNode) {
        messageHome = doc.createComment('native battle message position');
        messages.before(messageHome);
        transcript.append(messages);
      }
    } else {
      if (home) home.replaceWith(info);
      if (messageHome) messageHome.replaceWith(messages);
      home = messageHome = null;
      if (advice && performance.now() < advice.until) bar.showHint(advice.text, (advice.until - performance.now()) / 1000);
    }
    bezel.hidden = roster.hidden = !on;
  }
  function refreshSubject(onlyChanged = false) {
    const profile = bar.commandDeck?.selectionProfile;
    if (!active || !profile) return;
    const state = profile.update(true, bar.ui?.hover, onlyChanged);
    if (subject.dataset.signal !== state) subject.dataset.signal = state;
  }
  function update(now = performance.now()) {
    if (!active) return;
    refreshSubject(true);
    if (advice && now >= advice.until) advice = null;
    const comms = advice ? 'advisor' : messages?.childElementCount ? 'battle' : 'idle';
    const preview = bar.info && !bar.info.classList.contains('hidden') && bar.tips?.alpha > 0;
    const next = comms !== 'idle' ? 'transmission' : preview ? 'preview' : 'idle';
    stage.hidden = next !== 'preview';
    notices.hidden = next !== 'transmission';
    if (next !== signal) bezel.dataset.signal = signal = next;
    if (notices.dataset.signal !== comms) notices.dataset.signal = comms;
    incoming.hidden = comms === 'idle';
    advisor.hidden = !advice;
    const showDroid = !!advice || !!messages?.querySelector(':scope > :not([data-deck-speaker])');
    if (portrait.hidden === showDroid) portrait.hidden = !showDroid;
    if (showDroid) {
      const icon = bar.player?.faction?.str('Helper_Icon_Name') || bar.game.human?.faction?.str('Helper_Icon_Name');
      const src = iconUrl(icon) || 'images/projector-droid.svg';
      if (droid.getAttribute('src') !== src) droid.setAttribute('src', src);
    }
    if (advice && copy.textContent !== advice.text) copy.textContent = advice.text;
    log.hidden = !bar.game.advisor?.openLog;
  }
  return {
    subject,
    subjectStage,
    bezel,
    roster,
    notices,
    enable,
    update,
    refreshSubject,
    controlTip,
    get active() {
      return active;
    },
    advice(text, seconds, urgent) {
      const now = performance.now();
      if (advice?.urgent && !urgent && now < advice.until) return;
      advice = { text, until: now + seconds * 1000, urgent };
      update(now);
    },
    restore() {
      enable(false);
      events.abort();
      bezel.remove();
      roster.remove();
    }
  };
}
