import { menuMotion } from './menumotion.js';

// This view owns preview and checkpoint presentation only. titleMenu owns every route.
export function mountLaunchDeck(home, { button, survey, canContinue, tools, prefetch, patrol = false }) {
  home.innerHTML = `<div class="ld-mast">
      <span class="ld-brand">Star Wars</span>
      <div class="title-tools ld-tools" role="group" aria-label="Menu tools"></div>
    </div>
    <div class="ld-identity">
      <span class="ld-script" aria-hidden="true">Empire at War</span>
      <h1 class="ld-title">Empire at War <span>Remastered</span></h1>
    </div>
    <div class="ld-console">
      <div class="ld-main">
        ${patrol ? '' : '<p class="ld-label" id="ld-destinations">Main menu</p>'}
        <div class="ld-actions" role="group" ${patrol ? 'aria-label="Main menu"' : 'aria-labelledby="ld-destinations"'}></div>
      </div>
      ${patrol ? '' : `<aside class="ld-brief" aria-labelledby="ld-preview">
        <p class="ld-label" id="ld-preview">Destination preview</p>
        <div class="ld-brief-copy"><h2></h2><p></p></div>
      </aside>`}
    </div>`;
  const $ = s => home.querySelector(s),
    rail = $('.ld-actions'),
    brief = $('.ld-brief-copy'),
    heading = brief?.querySelector('h2'),
    copy = brief?.querySelector('p'),
    destinations = new Map();
  $('.ld-tools').append(...tools);
  let checkpoint, checkpointText, choose, patrolArt, shown, motion;
  function describe(entry) {
    if (!brief) return;
    const label = entry.button.querySelector('.ld-name').textContent;
    heading.textContent = label;
    copy.textContent = entry.description;
  }
  function show(entry, animate = true) {
    if (shown === entry) return;
    shown?.button.removeAttribute('data-preview');
    shown = entry;
    shown.button.setAttribute('data-preview', '');
    describe(entry);
    motion?.cancel();
    if (brief && animate && !menuMotion.matches) {
      motion = brief.animate?.([{ opacity: 0.7 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
    }
  }
  function add(id, label, description, hint = '') {
    const row = document.createElement('div');
    row.className = 'ld-row';
    rail.append(row);
    const b = button(row, id, '');
    b.innerHTML = '<span class="ld-name"></span><span class="ld-chevron" aria-hidden="true">›</span>';
    b.querySelector('.ld-name').textContent = label;
    const desc = document.createElement('span');
    desc.id = 'ld-desc-' + id;
    desc.hidden = true;
    desc.textContent = description;
    row.append(desc);
    if (hint) {
      const line = Object.assign(document.createElement('small'), { textContent: hint });
      line.className = 'ld-hint';
      line.setAttribute('aria-hidden', 'true');
      b.insertBefore(line, b.lastChild);
    }
    b.setAttribute('aria-describedby', desc.id);
    const entry = { button: b, row, description };
    destinations.set(b, entry);
    b.addEventListener('focus', () => show(entry));
    b.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse' && !b.disabled) show(entry);
    });
    return entry;
  }
  if (patrol && canContinue) {
    const { button: resume, row } = add('CONTINUE', 'Continue Campaign', 'Open campaign checkpoints.');
    row.classList.add('ph-continue');
    patrolArt = document.createElement('span');
    patrolArt.className = 'ph-checkpoint-art';
    patrolArt.setAttribute('aria-hidden', 'true');
    patrolArt.hidden = true;
    resume.prepend(patrolArt);
  }
  const atlas = survey && add('TITLE_SURVEY', 'Survey campaigns', 'Compare the starting galaxies of installed campaigns before opening setup.', 'Galactic Conquest');
  const play = add('TITLE_PLAY', 'Play', 'Choose a campaign, set up a skirmish, or find a multiplayer match.', 'Single player and multiplayer');
  const first = atlas || play;
  first.button.dataset.primary = '';
  if (canContinue && !patrol) {
    checkpoint = add('CONTINUE', 'Continue Campaign', 'Resume your latest Galactic Conquest checkpoint.');
    checkpointText = document.createElement('p');
    checkpointText.className = 'ld-checkpoint';
    checkpointText.id = 'ld-checkpoint';
    checkpointText.setAttribute('role', 'status');
    checkpoint.row.append(checkpointText);
    checkpoint.button.setAttribute('aria-describedby', checkpointText.id);
  }
  const workshop = add('TITLE_WORKSHOP', 'Workshop', 'Browse mods and build playsets.');
  const painter = add('TITLE_CUSTOMIZE', 'Army Painter', 'Customize the markings on your armies and fleets.');
  if (canContinue && !patrol) {
    choose = add('CHOOSE_CAMPAIGN', 'Campaign saves', 'Open the save archive and choose a Galactic Conquest checkpoint.');
    choose.row.hidden = true;
  }
  for (const { button: b } of [workshop, painter]) {
    b.addEventListener('focus', prefetch);
    b.addEventListener('pointerenter', prefetch);
  }
  rail.addEventListener('pointerleave', () => show(destinations.get(document.activeElement) || first));
  rail.addEventListener('keydown', e => {
    const entries = [...destinations].filter(([b, entry]) => !b.disabled && !entry.row.hidden),
      index = entries.findIndex(([b]) => b === e.target),
      count = entries.length;
    const next = { ArrowDown: (index + 1) % count, ArrowUp: (index + count - 1) % count, Home: 0, End: count - 1 }[e.key];
    if (index < 0 || next === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    entries[next][0].focus();
  });
  show(first, false);
  return {
    setPlayLabel(label) {
      play.button.querySelector('.ld-name').textContent = label;
      if (shown === play) describe(play);
    },
    reset() {
      motion?.cancel();
      show(destinations.get(document.activeElement) || first, false);
    },
    setCheckpointArt(preview) {
      if (!patrolArt) return;
      patrolArt.replaceChildren(...(preview ? [preview.image] : []));
      patrolArt.hidden = !preview;
      patrolArt.dataset.kind = preview?.kind || '';
    },
    setCheckpoint(state, row) {
      if (!checkpoint) return;
      const ready = state === 'ready';
      if (!ready && document.activeElement === checkpoint.button) play.button.focus();
      checkpoint.button.disabled = !ready;
      checkpointText.textContent = ready
        ? row.name || 'Resume your latest checkpoint.'
        : state === 'loading' ? 'Checking campaign saves…'
        : state === 'error' ? 'Campaign saves unavailable. You can still open Play.'
        : 'No Galactic Conquest checkpoint yet.';
      if (state === 'ready' || state === 'empty') choose.row.hidden = false;
      if (shown === checkpoint && !ready) show(first, false);
    }
  };
}
