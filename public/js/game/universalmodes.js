// Navigation inside the live game. Only the host may resolve a known era ID to its local content origin.
import { operationProfiles } from './universaloperationprofiles.js';
import { openChoiceSheet } from './universaldialog.js';
import { isLoadMode } from './modesaves.js';
import { askDesk } from './commandui.js';
import { readReplayFile, replayContentWarning, startReplay, REPLAY_EXT } from './replay.js';
import { replayComparePanel } from './replay-compare.js';
const names = {
  conquest: 'Galactic Conquest',
  story: 'Story campaign',
  skirmish: 'Skirmish',
  instant: 'Instant Battle',
  load: 'Load game'
};
export const periods = {
  stock: 'Galactic Civil War',
  3417277973: 'Old Republic',
  1976399102: 'Clone Wars',
  3387971722: 'Clone Wars',
  1397421866: 'Galactic Civil War',
  1770851727: 'Galactic Civil War',
  1125571106: 'New Republic'
};
export const chronology = ['Old Republic', 'Clone Wars', 'Galactic Civil War', 'New Republic'];
const briefing = {
  stock: 'The Empire, Rebellion and Zann Consortium contest the galaxy in Forces of Corruption.',
  3417277973: 'Return to the age of the Old Republic, from the Mandalorian Wars to the Jedi Civil War.',
  1976399102: 'Follow the Republic and the Separatist crisis through the final years of the Republic.',
  3387971722: 'Command the Republic or its rivals in Awakening’s take on the Clone Wars.',
  1397421866: 'Fight for control of the galaxy in Awakening’s Galactic Civil War campaigns.',
  1770851727: 'Explore the Galactic Civil War through Remake’s fleet and faction campaigns.',
  1125571106: 'In the aftermath of Endor, the New Republic and Imperial successor states struggle for control.'
};
const modeName = mode => names[mode] || (mode === 'continue' ? 'Continue Campaign' : 'Load ' + (names[mode.slice(5)] || 'Tutorial'));
const operation = mode => ['story', 'skirmish', 'instant'].includes(mode);
export const eraMode = mode => Object.hasOwn(names, mode) || isLoadMode(mode) || mode === 'continue';
export function universalModeNavigation({ setup, current, host }) {
  let panel = null;
  const close = () => {
    panel?.close();
    panel?.remove();
    panel = null;
  };
  const open = (kicker, title, back) => {
    close();
    const d = document.createElement('dialog');
    d.className = 'era-panel';
    panel = d;
    d.innerHTML = '<small></small><h1></h1><p role="status"></p><div class="era-choices"></div><footer></footer>';
    d.querySelector('small').textContent = kicker;
    d.querySelector('h1').textContent = title;
    d.oncancel = e => {
      e.preventDefault();
      if (back && !d.querySelector('footer button:disabled')) {
        close();
        back();
      }
    };
    d.addEventListener('keydown', e => e.stopPropagation());
    if (back)
      button(d.querySelector('footer'), 'Back', () => {
        close();
        back();
      });
    document.body.append(d);
    d.showModal();
    return d;
  };
  function button(parent, text, action, disabled = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.disabled = disabled;
    b.onclick = action;
    parent.append(b);
    return b;
  }
  const home = (mode = 'title') => {
    if (window.parent === window) {
      location.assign('play.html');
      return;
    }
    window.parent.postMessage({ kind: 'universal-select', id: 'stock', mode }, host);
  };
  const localModes = () => {
    const d = open('EMPIRE WAR REMASTERED · UNIVERSAL', 'Single player', null);
    for (const [mode, name] of Object.entries(names)) button(d.querySelector('.era-choices'), name, () => pick(mode, localModes));
    button(d.querySelector('footer'), 'Main menu', () => home());
  };
  const pick = async (mode, back = localModes, presentation) => {
    if (!eraMode(mode)) return;
    if (mode === 'conquest' || operation(mode)) return run(mode, back, null, presentation);
    close();
    let selected,
      closed = false,
      busy = false;
    const sheet = await openChoiceSheet({
      screen: 'eras',
      heading: modeName(mode) + ' — Choose your era',
      context: 'Select a time period, then a storyline.',
      section: 'Time period',
      back: () => {
        if (!busy) {
          finish();
          back();
        }
      },
      next: () => {
        if (busy || !selected?.ready) return;
        if (selected.id === current) {
          finish();
          run(mode, back);
          return;
        }
        if (window.parent === window) {
          sheet.info('Open the Universal game window to change eras.');
          return;
        }
        busy = sheet.el.inert = true;
        sheet.info('Loading ' + selected.name + '…');
        addEventListener('message', onError);
        window.parent.postMessage({ kind: 'universal-select', id: selected.id, mode }, host);
      }
    });
    function finish() {
      closed = true;
      removeEventListener('message', onError);
      sheet.close();
    }
    function onError(e) {
      if (e.source !== window.parent || e.origin !== host || e.data?.kind !== 'universal-error') return;
      removeEventListener('message', onError);
      busy = sheet.el.inert = false;
      sheet.info(e.data.error);
      sheet.focus();
    }
    sheet.allow(false);
    sheet.info('Reading available eras…');
    try {
      const r = await fetch('/api/universal/eras');
      if (!r.ok) throw Error('Era catalog is unavailable.');
      const rows = await r.json();
      if (closed) return;
      sheet.sections(
        chronology.filter(p => rows.some(r => periods[r.id] === p)).map(p => ({ key: p, label: p })),
        periods[current],
        ({ key: p }) => {
          const stories = rows
            .filter(r => periods[r.id] === p)
            .map(r => ({ ...r, key: r.id, label: r.ready ? r.name : r.name + ' (not built)' }));
          const first = stories.find(r => r.id === current) || stories.find(r => r.ready) || stories[0];
          sheet.values('Storyline', stories, first.key, r => {
            selected = r;
            sheet.allow(r.ready);
            sheet.info(
              (briefing[r.id] || r.name) +
                '\n' +
                (r.ready ? 'Continue to ' + modeName(mode) + '.' : 'Not built locally. Choose another storyline or build this pack.')
            );
          });
        }
      );
      sheet.focus();
    } catch (e) {
      if (!closed) sheet.info(e.message);
    }
  };
  const run = async (mode, back = () => home(mode === 'continue' ? 'title' : 'modes'), selection = null, presentation) => {
    close();
    const again = () => pick(mode, back);
    const returnTo = mode === 'conquest' || operation(mode) ? back : again;
    // Game data belongs to a profile origin. A switch re-enters this same board
    // inside the host's newly mounted frame, never a native staging redirect.
    const profiles = operation(mode) ? ui => operationProfiles(ui, { current, mode, host, selection }) : undefined;
    try {
      const ok = await setup(mode, returnTo, profiles, presentation);
      if (ok !== false) return true;
    } catch (e) {
      console.warn('Universal mode setup', e);
    }
    const d = open('UNIVERSAL · ' + modeName(mode).toUpperCase(), 'Setup unavailable', mode === 'continue' ? back : returnTo);
    d.querySelector('[role=status]').textContent =
      mode === 'continue' ? 'No readable Galactic Conquest checkpoint remains in this era.' : `This era could not open ${modeName(mode)}.`;
  };
  function addArchiveReplayActions(d) {
    const footer = d.querySelector('footer');
    footer.classList.add('era-archive-actions');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.className = 'era-replay-status';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = REPLAY_EXT;
    file.hidden = true;
    d.insertBefore(status, footer);
    d.append(file);
    let reading = false;
    const start = async replay => {
      if (!d.open || panel !== d) return;
      try {
        await startReplay(replay);
        if (panel === d) close();
      } catch (e) {
        status.textContent = e.message;
      }
    };
    file.onchange = async () => {
      const picked = file.files[0];
      file.value = '';
      if (!picked || reading) return;
      reading = true;
      status.textContent = 'Reading replay…';
      try {
        const replay = await readReplayFile(picked);
        if (!replay) throw Error(`Choose a ${REPLAY_EXT} file.`);
        const warning = await replayContentWarning(replay);
        if (!d.open || panel !== d) return;
        status.textContent = '';
        if (warning) askDesk(d, warning, { label: 'Play replay', run: () => start(replay) });
        else await start(replay);
      } catch (e) {
        status.textContent = e.message;
      } finally {
        reading = false;
      }
    };
    button(footer, 'Import replay', () => { if (!reading) file.click(); });
    button(footer, 'Compare replays', () => { if (!reading) replayComparePanel(d, readReplayFile); });
  }
  const saves = (rows, load, back, mode = 'load') => {
    const d = open('UNIVERSAL · SAVE ARCHIVE', modeName(mode), back),
      list = rows.filter(r => !r.mp);
    d.setAttribute('aria-label', modeName(mode));
    if (mode === 'load') addArchiveReplayActions(d);
    if (!list.length) d.querySelector('[role=status]').textContent = 'No matching single-player saves in this era.';
    for (const sv of list)
      button(d.querySelector('.era-choices'), sv.name || sv.id, () => {
        close();
        load(sv.id);
      });
    return true;
  };
  function resume(profile) {
    if (!profile || profile === current || parent === window) return run('continue');
    const d = open('GALACTIC CONQUEST', 'Opening campaign', () => home());
    const failed=e=>{if(e.origin===host && e.source===parent && e.data?.kind==='universal-error')d.querySelector('[role=status]').textContent=e.data.error;};
    addEventListener('message',failed);d.addEventListener('close',()=>removeEventListener('message',failed),{once:true});
    parent.postMessage({kind:'universal-select',id:profile,mode:'continue'},host);
  }
  return { current, pick, run, resume, localModes, home, saves, supports: eraMode };
}
