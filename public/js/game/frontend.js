import { db } from '../gamedata.js';
import { expansion } from '../edition.js';
import { MenuArtwork } from './menuartwork.js';
import { Menus } from './menus.js';
import { titleMenu } from './titlemenu.js';
import { classifySave, recentCampaign, saveModes } from './modesaves.js';
import { whileLoading } from '../splash.js';
import { openCampaignMenu } from './campaignmenu.js';
import { openMainCampaignMenu, suggestTutorial, tutorialSuggested, markTutorialSuggested } from './storycampaignmenu.js';
import { TacticalMovies } from './tacticalmovies.js';
import { tutorialFinished } from './tutorialprofile.js';
import { loadDialogs } from './dialogs.js';

const PANEL = { cls: 'front', stretch: true };

export function titlePreviews(current) {
  const life = new AbortController();
  const ready = import('./universalsolowarm.js').then(({ soloWarmer }) => {
    if (life.signal.aborted) return;
    const warm = soloWarmer(current, life.signal);
    if (!navigator.connection?.saveData) for (const mode of ['conquest', 'story', 'skirmish']) void warm(mode);
    return warm;
  }).catch(() => undefined);
  return { ready, close: () => life.abort() };
}

// The options column gains a Tweaks button. Empire at War draws the button pads into its panel art
// (MenuBack_overlay_panel_6button) with no spare pad, so there Tweaks takes the pad of Mods Options, which this
// edition never enables. Forces of Corruption buttons draw their own pads on a plain panel, so there everything above
// Back moves up one step and Tweaks sits above Back.
function optionsColumn(def, frameBackground) {
  const controls = def?.controls || [];
  const buttons = controls.filter(c => /^IDC_MAIN_OPTIONS_|^IDC_OK_MAIN$/.test(c.id) && /PUSHBUTTON/.test(c.kind)).sort((a, b) => a.y - b.y);
  const back = buttons.find(c => c.id === 'IDC_OK_MAIN') || { id: 'IDC_OK_MAIN', x: 265, y: 706, w: 236, h: 21 };
  const above = buttons.filter(c => c.y < back.y).at(-1);
  const step = above ? back.y - above.y : 36;
  const mods = buttons.find(c => c.id === 'IDC_MAIN_OPTIONS_MODS');
  if (mods && /_\d+button\./i.test(frameBackground || '')) {
    const tweaks = { x: mods.x, y: mods.y, w: mods.w, h: mods.h, skin: mods.id };
    return { tweaks, placed: new Map(), replaces: mods.id };
  }
  const tweaks = { x: back.x, y: back.y - step, w: back.w, h: back.h, skin: back.id };
  const moved = controls.filter(c => c.id !== back.id && c.id !== 'IDC_MENU_PETRO_LOGO' && c.y < back.y);
  return { tweaks, placed: new Map(moved.map(c => [c.id, { ...c, y: c.y - step }])), replaces: null };
}

export class FrontEnd {
  constructor(audio, { skirmish, instant, sandbox, leave, start, multiplayer, playlist, mapRotation, universal, load, restoreCheckpoint }) {
    this.universal = universal;
    this.audio = audio;
    // Save, presence and leave guards use this marker for non-playable menu sessions.
    this.setup = { attract: true };
    this.menus = new Menus(this);
    this.skirmish = skirmish;
    this.instant = instant;
    this.sandbox = sandbox;
    this.leave = leave;
    this.load = load;
    this.restoreCheckpoint = restoreCheckpoint;
    this.start = start;
    this.openLobbies = multiplayer;
    this.playlist = playlist;
    this.mapRotation = mapRotation;
    this.events = new AbortController();
    this.onKey = e => {
      if (this.universal && document.querySelector('.era-panel[open], [data-universal-screen]')) return;
      if (e.target.closest?.('#armyPainter')) return;
      const top = this.menus.stack[this.menus.stack.length - 1];
      if (e.code === 'Escape' && !this.menus.listening && this.menus.stack.length > 1 && top.veil.style.display !== 'none') {
        e.stopPropagation();
        this.menus.pop();
      }
    };
  }

  async open() {
    const m = this.menus;
    if (!(await m.ready)) return false;
    const o = (this.overlay = document.createElement('div'));
    o.id = 'frontOverlay';
    document.body.appendChild(o);
    document.body.classList.add('front-end');
    if (!globalThis.SWR_BASE && ['localhost', '127.0.0.1'].includes(location.hostname)) {
      document.body.style.setProperty('--title-photo', 'url("/api/title-orbit.jpg")');
    }
    this.artwork = new MenuArtwork(o);
    const listen = { capture: true, signal: this.events.signal };
    addEventListener('keydown', this.onKey, listen);
    const unlock = () => this.audio.unlock();
    for (const event of ['pointerdown', 'keydown']) addEventListener(event, unlock, { ...listen, once: true });
    this.audio.menuOnly = true;
    this.menuMusic();
    return this.main();
  }
  menuMusic() {
    this.audio.setPlaylist(db.music.get('MAIN_MENU_MUSIC_EVENT')?.list('Files') || []);
  }
  message(text) {
    return this.menus.notify(text);
  }
  dispose() {
    this.campaignRequest?.abort();
    this.events.abort();
    this.previews?.close();
    cancelAnimationFrame(this.movieFrame);
    if (this.tacticalMovies) this.tacticalMovies.onFinish = null;
    this.menus.closeAll();
    document.body.classList.remove('front-end');
    document.body.style.removeProperty('--title-photo');
    this.artwork?.dispose();
    this.overlay?.remove();
  }

  async screen(id, hide = [], opts = {}) {
    void this.artwork.refresh(); // Keep localized artwork on the native submenus.
    const dlg = await this.menus.push(id, { ...PANEL, ...opts });
    if (!dlg) return null;
    for (const c of ['IDC_MENU_PETRO_LOGO', ...hide]) dlg.show(c, false);
    dlg.on('IDC_MENU_CREDITS', () => this.credits(dlg));
    return dlg;
  }

  credits(dlg) {
    if (this.rolling) return;
    const overlay = this.overlay,
      show = on => {
        dlg.veil.style.display = on ? '' : 'none';
        if (overlay) overlay.style.display = on ? '' : 'none';
      };
    this.audio.unlock();
    show(false);
    this.audio.stopMusic();
    const movies = (this.tacticalMovies ||= new TacticalMovies(this, { missing: new Map() }));
    movies.canvas.style.zIndex = '90';
    this.rolling = true;
    const back = () => {
      this.rolling = false;
      show(true);
      cancelAnimationFrame(this.movieFrame);
      this.menuMusic();
      dlg.focus?.();
    };
    movies.play('Credits', { loop: true, skippable: true });
    movies.onFinish = back;
    // Credits need a clock; an idle title screen does not.
    let last = performance.now();
    const tick = now => {
      movies.update(Math.min((now - last) / 1000, 0.1), false);
      last = now;
      if (movies.active) this.movieFrame = requestAnimationFrame(tick);
    };
    this.movieFrame = requestAnimationFrame(tick);
  }

  async main() {
    const defs = (await loadDialogs())?.dialogs;
    if (this.universal) this.previews ||= titlePreviews(this.universal.current);
    let dlg = this.title = titleMenu(defs?.get('IDD_MAIN_MENU_DIALOG'), this.audio, {
      mapRotation: this.mapRotation,
      profile: this.universal?.current,
      findMatch: this.playlist && (async options => {
        this.audio.unlock();
        await this.playlist({...options, back: () => {
          dlg.veil.style.display = this.overlay.style.display = '';
          options.returned();
        }});
        if (options.signal.aborted || !dlg.veil.isConnected) return;
        dlg.veil.style.display = this.overlay.style.display = 'none';
      }),
      singleDef: defs?.get('IDD_SINGLE_PLAYER_GAMES_MENU_DIALOG'), multiDef: defs?.get('IDD_MULTIPLAYER_DIALOG'), instant: !!this.instant, sandbox: !!this.sandbox, latest: recentCampaign
    });
    if (dlg) {
      this.menus.stack.push(dlg);
      dlg.on('IDC_MENU_CREDITS', () => this.credits(dlg));
      dlg.on('IDC_CUSTOM_CAMPAIGN_BUTTON', () => this.universal ? this.pickEra('conquest', dlg) : this.campaign(dlg));
      dlg.on('IDC_NEW_CAMPAIGN_BUTTON', () => this.universal ? this.pickEra('story', dlg) : this.newCampaign(dlg));
      const show = on => { dlg.veil.style.display = this.overlay.style.display = on ? '' : 'none'; if (on) dlg.focus(); };
      dlg.on('IDC_SKIRMISH_GAMES_BUTTON', async () => {
        if (this.universal) return this.pickEra('skirmish', dlg);
        show(false); if (!await this.skirmish(() => show(true)).catch(() => false)) show(true);
      });
      if (this.universal && dlg.ctl('TITLE_BATTLEFIELD'))
        dlg.on('TITLE_BATTLEFIELD', selection => {
          if (!selection) return;
          show(false);
          return this.universal.run('skirmish', () => show(true), selection);
        });
      dlg.on('IDC_INSTANT_BATTLE_BUTTON', () => this.universal ? this.pickEra('instant', dlg) : this.runInstant(show));
      // Sandbox has no era picker: it opens on the data that is mounted, so both frontends reach the same screen.
      dlg.on('IDC_SANDBOX_BUTTON', () => this.runMode(this.extraModes().find(m => m.id === 'IDC_SANDBOX_BUTTON'), show, dlg));
      for (const [id,kind] of [['IDC_MULTIPLAYER_INTERNET_BUTTON','internet'],['IDC_MULTIPLAYER_LAN_BUTTON','lan']]) dlg.on(id, () => { this.audio.unlock(); return this.openLobbies(kind); });
      for (const mode of saveModes) dlg.on('load-'+mode, () => this.universal ? this.pickEra('load-'+mode,dlg) : this.menus.load(mode));
      dlg.on('CHOOSE_CAMPAIGN', () => this.chooseCampaign());
      if (this.universal && dlg.ctl('TITLE_SURVEY'))
        dlg.on('TITLE_SURVEY', () => this.pickEra('conquest', dlg, { survey: true }));
      dlg.on('CONTINUE', async () => {
        if (dlg.veil.hasAttribute('data-home-patrol')) return this.recentCampaigns();
        const row = await recentCampaign();
        if (!row) return dlg.show('home');
        if (this.universal) return this.universal.resume(row.profile);
        if (row.id) await this.menus.loadChecked(row.id, this.load);
      });
    } else dlg = await this.screen('IDD_MAIN_MENU_DIALOG', ['IDC_MAIN_MENU_PLAY_DEMO']);
    if (!dlg) return false;
    if (!this.title && this.universal && new URLSearchParams(location.search).get('universal-home') === 'patrol-home')
      this.nativeRecentEntry(dlg);
    dlg.on('IDC_MAIN_MENU_TUTORIAL', () => this.campaign(dlg, true));
    dlg.on('IDC_MAIN_MENU_MULTIPLAYER', () => this.multiplayer());
    dlg.on('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', () => this.single());
    dlg.on('IDC_LOAD_GAME_MAIN', () => this.universal ? this.pickEra('load', dlg) : this.menus.load());
    dlg.on('IDC_OPTIONS', () => this.options());
    dlg.on('IDC_MAIN_MENU_EXIT2', () => this.leave());
    return true;
  }

  nativeRecentEntry(dlg) {
    const button = document.createElement('button'), cover = document.createElement('span');
    button.type = 'button';
    button.className = 'ph-native-continue';
    button.setAttribute('aria-haspopup', 'dialog');
    cover.className = 'ph-checkpoint-art';
    cover.hidden = true;
    button.append(cover, 'Continue Campaign');
    dlg.veil.append(button);
    button.onclick = () => this.recentCampaigns(() => button.focus({ preventScroll: true }));
    import('./recentcampaigns.js').then(m => m.latestCampaignCover(this.events.signal)).then(art => {
      if (!art || !button.isConnected) return;
      cover.append(art.image);
      cover.dataset.kind = art.kind;
      cover.hidden = false;
    }).catch(() => {});
  }

  async recentCampaigns(back = () => this.title?.focus()) {
    const { openRecentCampaigns } = await import('./recentcampaigns.js');
    if (this.events.signal.aborted || document.querySelector('.recent-campaigns[open]')) return;
    openRecentCampaigns({ load: row => this.loadRecentCampaign(row), back, signal: this.events.signal });
  }

  loadRecentCampaign(row) {
    return this.menus.loadChecked(row.id, snap => this.restoreCheckpoint(snap, text => this.message(text)),
      async snap => snap.saved === row.saved && (await classifySave(snap).catch(() => null)) === row.family);
  }

  async chooseCampaign(heading) {
    return (await import('./campaignpicker.js')).chooseCampaign({ heading, load:id=>this.menus.loadChecked(id,this.load), back:()=>this.title?.focus() });
  }

  async pickEra(mode, dlg, presentation) {
    // The Universal conquest atlas catalogs Forces of Corruption campaigns.
    // Base Empire at War must start with a campaign from its own mounted data.
    if (mode === 'conquest' && !expansion() && this.universal.current === 'stock') return this.campaign(dlg);
    if (['conquest', 'story', 'skirmish', 'instant'].includes(mode)) {
      const button = dlg.ctl({ conquest:'IDC_CUSTOM_CAMPAIGN_BUTTON', story:'IDC_NEW_CAMPAIGN_BUTTON', skirmish:'IDC_SKIRMISH_GAMES_BUTTON', instant:'IDC_INSTANT_BATTLE_BUTTON' }[mode]);
      await (await this.previews?.ready)?.(mode);
      if (this.events.signal.aborted || !dlg.veil.isConnected || (button && !button.isConnected)) return;
    }
    const overlay = document.getElementById('frontOverlay');
    dlg.veil.style.display = 'none';
    if (overlay) overlay.style.display = 'none';
    return this.universal.pick(mode, () => {
      dlg.veil.style.display = '';
      if (overlay) overlay.style.display = '';
      dlg.focus?.();
    }, presentation);
  }

  // Extra single player modes this edition adds below Skirmish Battles: Instant Battle and Sandbox.
  extraModes() {
    return [
      this.instant && { id: 'IDC_INSTANT_BATTLE_BUTTON', label: 'Instant Battle', era: 'instant', open: this.instant },
      this.sandbox && { id: 'IDC_SANDBOX_BUTTON', label: 'Sandbox', era: null, open: this.sandbox }
    ].filter(Boolean);
  }

  async single() {
    if (this.title) return this.title.show('play', 'IDC_CUSTOM_CAMPAIGN_BUTTON');
    if (this.universal) void import('./universalcampaign.js').then(m => m.campaignLibrary()).catch(() => {});
    const modes = this.extraModes();
    const def = modes.length ? (await loadDialogs())?.dialogs.get('IDD_SINGLE_PLAYER_GAMES_MENU_DIALOG') : null,
      slots = def ? extraSlots(def, modes.length) : null;
    const dlg = await this.screen(
      'IDD_SINGLE_PLAYER_GAMES_MENU_DIALOG',
      ['IDC_HINT_LIST', 'IDC_DEBUG_LOAD_SKIRMISH_MAP_BUTTON'],
      slots
        ? { extra: modes.map((mode, i) => ({ kind: 'PUSHBUTTON', text: '', id: mode.id, fontOf: 'IDC_SKIRMISH_GAMES_BUTTON', ...slots[i], style: '' })) }
        : {}
    );
    if (!dlg) return;
    dlg.on('IDC_NEW_CAMPAIGN_BUTTON', () => this.universal ? this.pickEra('story', dlg) : this.newCampaign(dlg));
    dlg.on('IDC_CUSTOM_CAMPAIGN_BUTTON', () => this.universal ? this.pickEra('conquest', dlg) : this.campaign(dlg));
    const show = on => {
      dlg.veil.style.display = on ? '' : 'none';
      const o = document.getElementById('frontOverlay');
      if (o) o.style.display = on ? '' : 'none';
    };
    dlg.on('IDC_SKIRMISH_GAMES_BUTTON', async () => {
      if (this.universal) return this.pickEra('skirmish', dlg);
      show(false);
      const ok = await this.skirmish(() => show(true)).catch(() => false);
      if (!ok) show(true);
    });
    dlg.on('IDC_BACK_BUTTON_MAIN', () => this.menus.pop());
    if (slots) {
      this.stackBelowSkirmish(dlg, modes);
      for (const mode of modes) {
        dlg.setText(mode.id, mode.label);
        dlg.on(mode.id, () => this.runMode(mode, show, dlg));
      }
    } else modes.forEach((mode, i) => this.extraEntry(dlg, mode, i, modes.length, show));
  }

  // Kept for the Universal title menu, which binds Instant Battle on its own surface.
  runInstant(show, dlg) {
    return this.runMode({ id: 'IDC_INSTANT_BATTLE_BUTTON', label: 'Instant Battle', era: 'instant', open: this.instant }, show, dlg);
  }

  // The added buttons take Back's place one under another, each on a copy of Back's pad from the panel art, and Back
  // moves to the bottom.
  stackBelowSkirmish(dlg, modes) {
    const back = dlg.ctl('IDC_BACK_BUTTON_MAIN'),
      first = dlg.ctl(modes[0].id),
      bg = dlg.el.querySelector('.dlg-bg');
    if (!back || !first || !bg) return;
    const bx = parseFloat(back.style.left),
      by = parseFloat(back.style.top),
      bw = parseFloat(back.style.width),
      bh = parseFloat(back.style.height),
      pad = 8;
    const padAt = top => {
      const copy = document.createElement('div');
      copy.className = 'dlg-bg';
      Object.assign(copy.style, {
        position: 'absolute',
        left: bx - pad + 'px',
        top: top - pad + 'px',
        width: bw + 2 * pad + 'px',
        height: bh + 2 * pad + 'px',
        backgroundImage: bg.style.backgroundImage,
        backgroundSize: bg.style.width + ' ' + bg.style.height,
        backgroundPosition: `${pad - bx}px ${pad - by}px`,
        backgroundRepeat: 'no-repeat'
      });
      bg.after(copy);
    };
    // the rows below Back's own pad get copies of it; Back itself goes to the last row
    const rowStep = parseFloat(first.style.top) - by;
    const rows = modes.map((_, i) => by + i * rowStep);
    const backTop = by + modes.length * rowStep;
    for (const top of [...rows.slice(1), backTop]) padAt(top);
    modes.forEach((mode, i) => {
      const own = dlg.ctl(mode.id);
      if (!own) return;
      for (const k of ['left', 'width', 'height']) own.style[k] = back.style[k];
      for (const k of ['--up', '--over', '--down', '--off']) {
        const v = back.style.getPropertyValue(k);
        if (v) own.style.setProperty(k, v);
      }
      own.style.backgroundImage = back.style.backgroundImage;
      own.style.top = rows[i] + 'px';
    });
    back.style.top = backTop + 'px';
  }

  async runMode(mode, show, dlg) {
    if (!mode) return;
    if (mode.era && this.universal) return this.pickEra(mode.era, dlg);
    this.audio.unlock();
    show(false);
    const ok = await mode.open(() => show(true)).catch(e => {
      console.warn(mode.label, e);
      return false;
    });
    if (!ok) show(true);
  }

  // Without room below Skirmish Battles in a column of equal buttons, the column moves up a step for each added one.
  extraEntry(dlg, mode, index, count, show) {
    const box = id => dlg.def.controls.find(c => c.id === id);
    const skirmish = box('IDC_SKIRMISH_GAMES_BUTTON'),
      back = box('IDC_BACK_BUTTON_MAIN');
    if (!skirmish || !back) return;
    const ys = ['IDC_NEW_CAMPAIGN_BUTTON', 'IDC_CUSTOM_CAMPAIGN_BUTTON', 'IDC_SKIRMISH_GAMES_BUTTON']
      .map(box)
      .filter(Boolean)
      .map(c => c.y)
      .sort((a, b) => a - b);
    const gaps = ys.slice(1).map((y, i) => y - ys[i]).filter(d => d > 0),
      gap = gaps.length ? Math.min(...gaps) : back.y - skirmish.y,
      room = Math.max(0, Math.floor((back.y - skirmish.y) / gap) - 1),
      lift = Math.max(0, count - room);
    if (index === 0 && lift)
      for (const id of ['IDC_STATIC_OPTIONS', 'IDC_NEW_CAMPAIGN_BUTTON', 'IDC_CUSTOM_CAMPAIGN_BUTTON', 'IDC_SKIRMISH_GAMES_BUTTON']) {
        const c = box(id),
          e = dlg.ctl(id);
        if (c && e) e.style.top = c.y - lift * gap + 'px';
      }
    const y = skirmish.y - lift * gap + (index + 1) * gap;
  }

  async multiplayer(custom = false) {
    if (this.title) {
      this.title.show(custom ? 'custom' : 'multi', custom ? 'IDC_OK_MAIN' : 'FLIGHT_PLAYLIST');
      return;
    }
    const dlg = await this.screen('IDD_MULTIPLAYER_DIALOG');
    if (!dlg) return;
    const go = kind => {
      this.audio.unlock();
      this.openLobbies(kind);
    };
    dlg.on('IDC_MULTIPLAYER_INTERNET_BUTTON', () => go('internet'));
    dlg.on('IDC_MULTIPLAYER_LAN_BUTTON', () => go('lan'));
    dlg.enable('IDC_MAIN_OPTIONS_NETWORK', false);
    dlg.on('IDC_OK_MAIN', () => this.menus.pop());
  }

  async options() {
    if (this.universal) return this.menus.options();
    const dialogs = await loadDialogs();
    const column = optionsColumn(dialogs?.dialogs.get('IDD_MAIN_OPTIONS_DIALOG'), dialogs?.textures.get('IDD_MAIN_OPTIONS_DIALOG')?.get('Frame_Background'));
    const dlg = await this.screen('IDD_MAIN_OPTIONS_DIALOG', [], {
      extra: [{ kind: 'PUSHBUTTON', text: '', ...column.tweaks, id: 'IDC_MAIN_OPTIONS_TWEAKS', style: '' }],
      adjust: c => column.placed.get(c.id) || null
    });
    if (!dlg) return;
    if (this.title) dlg.setText('IDC_STATIC_OPTIONS', 'Settings');
    if (column.replaces) dlg.ctl(column.replaces).hidden = true;
    dlg.setText('IDC_MAIN_OPTIONS_TWEAKS', 'Tweaks');
    dlg.on('IDC_MAIN_OPTIONS_TWEAKS', () => this.menus.tweaks());
    dlg.on('IDC_MAIN_OPTIONS_KEYBOARD', () => this.menus.keyboard());
    dlg.enable('IDC_MAIN_OPTIONS_MODS', false);
    dlg.on('IDC_MAIN_OPTIONS_AUDIO', () => this.menus.audio());
    dlg.on('IDC_MAIN_OPTIONS_VIDEO', () => this.menus.video());
    dlg.on('IDC_MAIN_OPTIONS_GAMEPLAY', () => this.menus.gameplay());
    dlg.on('IDC_OK_MAIN', () => this.menus.pop());
  }

  async newCampaign(parent) {
    if (!tutorialSuggested()) {
      markTutorialSuggested();
      const answer = await suggestTutorial();
      if (answer === 'yes') return this.campaign(parent, true);
      if (answer !== 'no' && answer !== null) return;
    }
    return this.campaign(parent, false, true);
  }

  async campaign(parent, tutorial = false, story = false) {
    this.campaignRequest?.abort();
    const request = (this.campaignRequest = new AbortController());
    const { signal } = request;
    const title = story ? 'Story campaigns' : tutorial ? 'Training missions' : 'Galactic Conquest';
    const build = story ? openMainCampaignMenu : openCampaignMenu;
    const trigger = parent.ctl(story ? 'IDC_NEW_CAMPAIGN_BUTTON' : tutorial ? 'IDC_MAIN_MENU_TUTORIAL' : 'IDC_CUSTOM_CAMPAIGN_BUTTON');
    const overlay = document.getElementById('frontOverlay');
    const show = on => {
      parent.veil.style.display = on ? '' : 'none';
      if (overlay) overlay.style.display = on || tutorial ? '' : 'none';
    };
    show(false);
    const restore = () => {
      if (signal.aborted) return;
      show(true);
      if (trigger) { trigger.tabIndex = 0; trigger.focus({ preventScroll: true }); }
    };
    const ok = await whileLoading('conquest', title, () => build({
      signal, tutorial,
      isTutorialComplete: c => tutorialFinished(c.name),
      audio: this.audio,
      cancel: restore,
      start: setup => {
        this.audio.unlock();
        this.start(setup);
      }
    })).catch(e => {
      console.warn('Campaign menu', e);
      return false;
    });
    if (signal.aborted) return;
    if (!ok) {
      // Recovery must not depend on the unavailable game dialog resources.
      const dialog = document.getElementById('briefFailure');
      dialog.querySelector('p').textContent = `Could not open ${title}.`;
      dialog.returnValue = '';
      const close = () => { if (dialog.open) dialog.close(); };
      signal.addEventListener('abort', close, { once: true });
      dialog.addEventListener('close', () => {
        signal.removeEventListener('abort', close);
        if (signal.aborted) return;
        restore();
        if (dialog.returnValue === 'retry') this.campaign(parent, tutorial, story);
      }, { once: true });
      dialog.showModal();
    }
  }
}

function extraSlots(def, count) {
  const box = id => def.controls.find(c => c.id === id),
    skirmish = box('IDC_SKIRMISH_GAMES_BUTTON'),
    back = box('IDC_BACK_BUTTON_MAIN');
  if (!skirmish || !back || back.y <= skirmish.y) return null;
  const column = ['IDC_NEW_CAMPAIGN_BUTTON', 'IDC_CUSTOM_CAMPAIGN_BUTTON', 'IDC_SKIRMISH_GAMES_BUTTON', 'IDC_BACK_BUTTON_MAIN']
    .map(box)
    .filter(Boolean)
    .every(c => c.x === skirmish.x);
  if (column) return null;
  const step = back.y - skirmish.y;
  return Array.from({ length: count }, (_, i) => ({ x: back.x, y: back.y + (i + 1) * step, w: back.w, h: back.h }));
}
