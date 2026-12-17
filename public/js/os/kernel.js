// Stax OS Core (Layer 3 — Phase 1 Kernel & System Services):
// Manages Event Bus, View Router + Consent Gate, Live Clock, Auto/Day/Night Theme,
// TH/EN i18n, Global Volume/Mute + Drag Slider, Background Audio Engine, Pins/Queue/NowHero persistence.
import { createEventBus } from './bus.js';
import {
  loadSettings, saveSettings,
  loadPins, savePins,
  loadQueue, saveQueue,
  loadNowHero, saveNowHero,
  loadTvHealth, saveTvHealth,
  resetAllData
} from './storage.js';
import { loadServerConfig } from './server-config.js';
import { initTelemetry, setActiveSection, trackUsage } from './telemetry.js';
import { initI18n, setLang, getLang, t } from './i18n.js';
import { loadConsent, clearConsent } from './consent.js';
import { unlinkYoutube } from './youtube-account.js';
import { PHASE1_MUSIC_TRACKS, makeThumbFallback } from '../apps/phase1-data.js';
import { logoFor } from '../apps/logos.js';
import { $, showToast } from './ui.js';

export function attachDragSlider(el, onSet) {
  if (!el) return;
  const at = (e) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : 0;
  };
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    el.classList.add('drag');
    onSet(at(e));
  });
  el.addEventListener('pointermove', (e) => {
    if (el.classList.contains('drag')) onSet(at(e));
  });
  const end = () => el.classList.remove('drag');
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

export function createStaxOS() {
  const bus = createEventBus();
  const bgAudio = $('bg-audio');

  const state = {
    settings: loadSettings(),
    pins: loadPins(),
    queue: loadQueue(),
    nowHero: loadNowHero(),
    tvHealth: loadTvHealth(),
    activeView: 'home',
    previousView: 'home',
    volume: 68,
    muted: false,
    wakeLock: null,
    // Background music/radio state
    musicTracks: structuredClone(PHASE1_MUSIC_TRACKS),
    musicIdx: 0,
    musicPlaying: false,
    // Active media source for dock volume / mini-player
    activeMediaSource: 'music', // 'player' | 'tv' | 'music'
    mediaPlaying: { player: false, tv: false }, // reported by the video and TV pages through 'media:state'
    activeEngineRef: null // optional { setVolume, setMuted, pause }
  };

  // Auto trusts the car only when its browser reports dark mode (most car browsers report light by default),
  // otherwise the clock decides: 06:00-18:00 is day.
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveEffectiveTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    if (darkQuery?.matches) return 'dark';
    const hour = new Date().getHours();
    return hour >= 6 && hour < 18 ? 'light' : 'dark';
  }

  function applyAppearance() {
    const fontSize = state.settings.fontSize === 'large' ? 'large' : 'normal';
    document.documentElement.setAttribute('data-font-size', fontSize);
    const accent = ['red', 'blue', 'white'].includes(state.settings.accent) ? state.settings.accent : 'red';
    document.documentElement.setAttribute('data-accent', accent);
  }

  function applyTheme(mode, { notify = false } = {}) {
    const normalized = ['auto', 'light', 'dark'].includes(mode) ? mode : 'dark';
    const effective = resolveEffectiveTheme(normalized);
    document.documentElement.setAttribute('data-theme', effective);
    const iconMap = { auto: '#i-theme-auto', light: '#i-sun', dark: '#i-moon' };
    $('theme-icon')?.setAttribute('href', iconMap[normalized]);
    if ($('theme-lbl')) $('theme-lbl').hidden = normalized !== 'auto';
    $('btn-theme')?.classList.toggle('has-lbl', normalized === 'auto');

    document.querySelectorAll('#theme-seg button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.themeMode === normalized));
    });

    state.settings.theme = normalized;
    saveSettings(state.settings);
    bus.emit('system:theme', { mode: normalized, effective });
    if (notify) {
      const names = {
        auto: t('โหมดอัตโนมัติ', 'Auto mode'),
        light: t('โหมดกลางวัน', 'Day mode'),
        dark: t('โหมดกลางคืน', 'Night mode')
      };
      showToast(names[normalized]);
    }
  }

  function cycleTheme() {
    const order = ['dark', 'light', 'auto'];
    const cur = order.includes(state.settings.theme) ? state.settings.theme : 'dark';
    applyTheme(order[(order.indexOf(cur) + 1) % order.length], { notify: true });
  }

  function updateClock() {
    const elClock = $('topbar-clock');
    if (elClock) {
      elClock.textContent = new Date().toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
    if (state.settings.theme === 'auto') {
      const eff = resolveEffectiveTheme('auto');
      if (document.documentElement.getAttribute('data-theme') !== eff) {
        document.documentElement.setAttribute('data-theme', eff);
      }
    }
  }

  function updateOnlineStatus() {
    const online = navigator.onLine !== false;
    $('state-pill')?.classList.toggle('offline', !online);
    const txt = $('state-text');
    if (txt) {
      txt.textContent = online
        ? t('ออนไลน์ · พร้อมรับชม', 'Online · Ready to watch')
        : t('ออฟไลน์ · ใช้ข้อมูลในเครื่อง', 'Offline · Using local data');
    }
  }

  async function keepScreenAwake() {
    if (state.settings.keepScreenAwake === false || state.wakeLock || !('wakeLock' in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
    } catch { /* ignore */ }
  }

  function releaseScreenAwake() {
    state.wakeLock?.release().catch(() => {});
    state.wakeLock = null;
  }

  // ---------- Volume & Mute (Dock + Active Media Engine) ----------
  function paintVolumeUI() {
    const vol = state.volume;
    const muted = state.muted;
    const track = $('dock-vol-track');
    if (track) {
      const fill = track.querySelector('i');
      const knob = track.querySelector('b');
      if (fill) fill.style.width = `${vol}%`;
      if (knob) {
        knob.style.left = `${vol}%`;
        knob.dataset.v = `${vol}%`;
      }
      track.setAttribute('aria-valuenow', String(vol));
    }
    $('dock-mute')?.setAttribute('aria-pressed', String(muted));
    $('dock-mute-ic')?.setAttribute('href', muted ? '#i-mute' : '#i-vol');
    $('dock-vol')?.classList.toggle('muted', muted);
    const pctEl = $('vol-pct');
    if (pctEl) pctEl.textContent = muted ? t('ปิดเสียง', 'Muted') : `${vol}%`;
    const pvMuteUse = document.querySelector('#pv-mute use');
    if (pvMuteUse) pvMuteUse.setAttribute('href', muted ? '#i-mute' : '#i-vol');
  }

  function setVolume(ratio) {
    const v = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
    state.volume = v;
    if (state.muted && v > 0) state.muted = false;
    if (bgAudio) {
      bgAudio.volume = v / 100;
      bgAudio.muted = state.muted;
    }
    const tvVid = $('tv-video');
    if (tvVid) {
      tvVid.volume = v / 100;
      tvVid.muted = state.muted;
    }
    state.activeEngineRef?.setVolume?.(v);
    if (!state.muted) state.activeEngineRef?.setMuted?.(false);
    paintVolumeUI();
    bus.emit('audio:volume', { volume: state.volume, muted: state.muted });
  }

  function toggleMute() {
    state.muted = !state.muted;
    if (bgAudio) bgAudio.muted = state.muted;
    const tvVid = $('tv-video');
    if (tvVid) tvVid.muted = state.muted;
    state.activeEngineRef?.setMuted?.(state.muted);
    paintVolumeUI();
    bus.emit('audio:volume', { volume: state.volume, muted: state.muted });
    return state.muted;
  }

  // ---------- Background Music / Radio Engine ----------
  function currentTrack() {
    return state.musicTracks[state.musicIdx] || state.musicTracks[0];
  }

  // owner 2026-12-15: the dock's mini player is whatever is current; tapping it opens that page
  function miniSource() {
    if (state.activeMediaSource === 'player' && state.nowHero?.video) return 'player';
    if (state.activeMediaSource === 'tv' && state.nowTv) return 'tv';
    return 'music';
  }
  function paintMiniPlayer() {
    const source = miniSource();
    $('dock-mini')?.setAttribute('title', { player: t('เปิดเครื่องเล่น YouTube'), tv: t('เปิดทีวีสด'), music: t('เปิดหน้าเพลง') }[source]);
    if (source !== 'music') {
      const item = source === 'player' ? state.nowHero.video : state.nowTv;
      const name = source === 'player' ? item.title : item.name;
      const src = (source === 'player' && item.thumb) || logoFor(name) || makeThumbFallback(item.color || '#B91C1C', (name || 'TV').slice(0, 2));
      const img = document.createElement('img'); // src may come from saved history: set it as a property
      img.className = 'ph'; img.alt = ''; img.src = src;
      $('mini-art')?.replaceChildren(img);
      if ($('mini-t')) $('mini-t').textContent = name || '';
      const isOn = state.mediaPlaying[source];
      if ($('mini-s')) {
        $('mini-s').textContent = source === 'player'
          ? (isOn ? t('YouTube · เล่นอยู่เบื้องหลัง', 'YouTube · Playing in background') : t('YouTube · หยุดไว้ แตะเพื่อดูต่อ'))
          : (isOn ? t('ทีวีสด · เล่นอยู่เบื้องหลัง', 'Live TV · Playing in background') : t('ทีวีสด · แตะเพื่อดูต่อ'));
      }
      $('mini-play-ic')?.setAttribute('href', isOn ? '#i-pause' : '#i-play');
      return;
    }
    const trk = currentTrack();
    if (!trk) return;
    const art = $('mini-art');
    if (art) {
      const src = trk.thumb || logoFor(trk.name) || makeThumbFallback(trk.color || '#6D28D9', trk.badge || 'FM');
      art.innerHTML = `<img class="ph" src="${src}" alt="">`;
    }
    if ($('mini-t')) $('mini-t').textContent = trk.name;
    if ($('mini-s')) {
      $('mini-s').textContent = state.musicPlaying
        ? (trk.category === 'radio' ? t('วิทยุสด · เล่นอยู่เบื้องหลัง', 'Live radio · Playing in background') : t('เพลง · เล่นอยู่เบื้องหลัง', 'Music · Playing in background'))
        : trk.subtitle;
    }
    $('mini-play-ic')?.setAttribute('href', state.musicPlaying ? '#i-pause' : '#i-play');
  }

  function playMusicTrack(trackOrIndex, { autoPlay = true } = {}) {
    let idx = typeof trackOrIndex === 'number'
      ? ((trackOrIndex % state.musicTracks.length) + state.musicTracks.length) % state.musicTracks.length
      : state.musicTracks.findIndex((x) => x.id === trackOrIndex?.id);

    if (idx === -1 && trackOrIndex && typeof trackOrIndex === 'object') {
      state.musicTracks.unshift(trackOrIndex);
      idx = 0;
    }
    if (idx < 0) idx = 0;
    state.musicIdx = idx;
    const trk = state.musicTracks[idx];
    if (!trk) return;
    if (autoPlay) rememberRecent('recentMusic', trk.id);

    if (trk.type === 'youtube' && trk.videoId) {
      pauseMusic();
      bus.emit('player:playVideo', {
        id: trk.videoId,
        title: trk.name,
        channelTitle: 'YouTube Music',
        duration: '2:04:11',
        viewCount: NaN,
        publishedAt: ''
      });
      return;
    }

    // Pause video player & TV before playing background music
    bus.emit('media:stopVideo');
    state.activeMediaSource = 'music';

    if (bgAudio && trk.url) {
      if (bgAudio.src !== trk.url) bgAudio.src = trk.url;
      bgAudio.volume = state.volume / 100;
      bgAudio.muted = state.muted;
      if (autoPlay) {
        state.musicPlaying = true;
        bgAudio.play().catch(() => {
          // Autoplay may be blocked before user gesture
          state.musicPlaying = false;
          paintMiniPlayer();
          bus.emit('music:changed', { idx: state.musicIdx, track: trk, playing: state.musicPlaying });
        });
      }
    }
    paintMiniPlayer();
    bus.emit('music:changed', { idx: state.musicIdx, track: trk, playing: state.musicPlaying });
  }

  // Per-device play history that orders each app's suggestions (owner 2026-12-15)
  function rememberRecent(key, item) {
    const id = item?.id ?? item;
    if (!id) return;
    const list = Array.isArray(state.settings[key]) ? state.settings[key] : [];
    state.settings = { ...state.settings, [key]: [item, ...list.filter((x) => (x?.id ?? x) !== id)].slice(0, 20) };
    saveSettings(state.settings);
  }

  function openMiniSource() {
    const source = miniSource();
    if (source !== 'music') { openView(source); return; }
    bus.emit('music:source', 'radio'); // the playing station lives in the radio tab
    openView('music');
  }

  function toggleMusicPlay() {
    const trk = currentTrack();
    if (!trk) return;
    if (state.musicPlaying) {
      pauseMusic();
    } else {
      playMusicTrack(state.musicIdx, { autoPlay: true });
    }
  }

  function pauseMusic() {
    if (bgAudio) bgAudio.pause();
    state.musicPlaying = false;
    paintMiniPlayer();
    bus.emit('music:changed', { idx: state.musicIdx, track: currentTrack(), playing: false });
  }

  if (bgAudio) {
    bgAudio.addEventListener('play', () => {
      state.musicPlaying = true;
      paintMiniPlayer();
      bus.emit('music:changed', { idx: state.musicIdx, track: currentTrack(), playing: true });
    });
    bgAudio.addEventListener('pause', () => {
      state.musicPlaying = false;
      paintMiniPlayer();
      bus.emit('music:changed', { idx: state.musicIdx, track: currentTrack(), playing: false });
    });
    bgAudio.addEventListener('ended', () => {
      playMusicTrack(state.musicIdx + 1, { autoPlay: true });
    });
  }

  // ---------- Pins, Queue, NowHero & TV Health State ----------
  function setPins(nextPins) {
    state.pins = Array.isArray(nextPins) ? nextPins : [];
    savePins(state.pins);
    bus.emit('pins:changed', state.pins);
  }

  function setQueue(nextQueue) {
    state.queue = Array.isArray(nextQueue) ? nextQueue : [];
    saveQueue(state.queue);
    bus.emit('queue:changed', state.queue);
  }

  function enqueueVideo(video) {
    if (!video || !video.id) return false;
    const exists = state.queue.some((q) => q.id === video.id);
    if (exists) {
      showToast(t('คลิปนี้อยู่ในคิวแล้ว', 'Clip is already in queue'));
      return false;
    }
    setQueue([...state.queue, video]);
    showToast(t(`เพิ่ม "${video.title}" เข้าคิวแล้ว`, `Added "${video.title}" to queue`));
    return true;
  }

  function setNowHero(hero) {
    state.nowHero = { ...state.nowHero, ...hero };
    saveNowHero(state.nowHero);
    bus.emit('hero:changed', state.nowHero);
  }

  function markTvChannelHealth(channelId, status) {
    state.tvHealth = { ...state.tvHealth, [channelId]: { status, at: Date.now() } };
    saveTvHealth(state.tvHealth);
    bus.emit('tv:health', state.tvHealth);
  }

  // owner 2026-12-14: phase 1 has one local profile; tap it to pick a drawn picture and a name
  const avatarKeys = () => [...document.querySelectorAll('#avatar-grid button')].map((b) => b.dataset.av);
  const profileName = () => {
    const n = typeof state.settings.profileName === 'string' ? state.settings.profileName.trim().slice(0, 20) : '';
    return n || t('คนขับ');
  };
  // bump when the drawings in public/img/avatars change: static files are cached for an hour (server.js)
  const avatarSrc = (key) => `/img/avatars/${key}.svg?v=4`;
  function paintAvatar() {
    const key = avatarKeys().includes(state.settings.avatar) ? state.settings.avatar : 'driver';
    document.querySelectorAll('#btn-me img, #prof-me img').forEach((img) => { img.src = avatarSrc(key); });
    if ($('prof-me-name')) $('prof-me-name').textContent = profileName();
    $('btn-me')?.setAttribute('title', profileName());
  }
  function openProfileSheet() {
    const key = avatarKeys().includes(state.settings.avatar) ? state.settings.avatar : 'driver';
    pickSheetAvatar(key);
    $('pe-name').value = profileName();
    $('pe-h').textContent = `${t('โปรไฟล์')} ${profileName()}`;
    $('prof-sheet').classList.add('open');
  }
  function pickSheetAvatar(key) {
    $('pe-img').src = avatarSrc(key);
    $('pe-img').dataset.av = key;
    document.querySelectorAll('#avatar-grid button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.av === key)));
  }
  const closeProfileSheet = () => $('prof-sheet')?.classList.remove('open');
  function saveProfileSheet() {
    applySettings({ avatar: $('pe-img').dataset.av, profileName: $('pe-name').value.trim().slice(0, 20) });
    paintAvatar();
    closeProfileSheet();
  }

  function applySettings(patch) {
    state.settings = { ...state.settings, ...patch };
    saveSettings(state.settings);
    applyAppearance();
    if (patch.theme) applyTheme(patch.theme);
    if (state.settings.keepScreenAwake === false) releaseScreenAwake();
    bus.emit('settings:changed', state.settings);
  }

  // ---------- View Router (with First-Run Consent Gate) ----------
  function openView(viewId, opts = {}) {
    // owner 2026-12-15: the profile page now lives in settings; old links to #view=profiles still land there
    if (viewId === 'profiles') return openView('settings', { ...opts, pane: 'profile' });
    if (viewId === 'accounts') return openView('settings', { ...opts, pane: 'accounts' });
    // owner 2026-12-16: the package page moved into the settings menu; old links to #view=plans land there
    if (viewId === 'plans') return openView('settings', { ...opts, pane: 'plan' });
    // owner 2026-12-17: the cinema page is gone; old links to #view=theater land on home
    if (viewId === 'theater') return openView('home', opts);
    const hasConsent = Boolean(loadConsent());
    const target = (!hasConsent && viewId !== 'consent') ? 'consent' : viewId;

    if (state.activeView !== target) {
      if (state.activeView !== 'consent') state.previousView = state.activeView;
      trackUsage('app_switch', target, { from: state.activeView });
    }
    state.activeView = target;
    setActiveSection(target);

    const carEl = $('car-display');
    carEl?.classList.toggle('gate', target === 'consent');

    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `v-${target}`);
    });

    const dockApp = target === 'player' ? 'youtube' : (target === 'search' ? (opts.dockApp || 'home') : target);
    document.querySelectorAll('.dock-item').forEach((btn) => {
      btn.setAttribute('aria-current', String(btn.dataset.app === dockApp));
    });
    $('btn-me')?.classList.toggle('active', target === 'settings');

    // owner 2026-12-15: the volume slider is only on the video player page; every other page shows the mini player
    const inPlayer = target === 'player';
    if ($('dock-mini')) $('dock-mini').style.display = (inPlayer || target === 'consent') ? 'none' : 'flex';
    if ($('dock-vol')) $('dock-vol').style.display = inPlayer ? 'flex' : 'none';

    if (['player', 'tv', 'music'].includes(target)) keepScreenAwake();
    bus.emit('view:changed', { view: target, opts });
  }

  function bindGlobalChrome() {
    $('btn-theme')?.addEventListener('click', () => cycleTheme());
    darkQuery?.addEventListener?.('change', () => { if (state.settings.theme === 'auto') applyTheme('auto'); });
    // Phase 1 has no accounts or paid plans: the chips match the mockup and explain that instead of opening pages
    // owner 2026-12-14: both open their own page; phase 1 shows one local profile and the Free plan only
    $('btn-plan')?.addEventListener('click', () => openView('plans'));
    $('btn-me')?.addEventListener('click', () => openView('settings', { pane: 'profile' }));
    $('btn-prof-data')?.addEventListener('click', () => openView('settings', { pane: 'privacy' }));
    $('btn-accounts')?.addEventListener('click', () => openView('settings', { pane: 'accounts' }));
    $('prof-me')?.addEventListener('click', openProfileSheet);
    document.querySelectorAll('#avatar-grid button').forEach((btn) => btn.addEventListener('click', () => pickSheetAvatar(btn.dataset.av)));
    $('pe-save')?.addEventListener('click', saveProfileSheet);
    $('pe-cancel')?.addEventListener('click', closeProfileSheet);
    $('prof-sheet')?.addEventListener('click', (e) => { if (e.target === $('prof-sheet')) closeProfileSheet(); });
    $('dock-home-brand')?.addEventListener('click', () => openView('home'));

    document.querySelectorAll('.dock-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const app = btn.dataset.app;
        if (app) openView(app);
      });
    });

    document.querySelectorAll('[data-go]').forEach((btn) => {
      btn.addEventListener('click', () => openView(btn.dataset.go));
    });

    // Mini-player controls
    $('dock-mini')?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openMiniSource();
    });
    $('mini-play-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (miniSource() === 'music') toggleMusicPlay();
      else bus.emit('media:toggle', miniSource());
    });
    bus.on('media:state', ({ source, playing }) => {
      state.mediaPlaying[source] = playing;
      paintMiniPlayer();
    });
    bus.on('hero:changed', paintMiniPlayer);
    bus.on('tv:playing', paintMiniPlayer);
    $('mini-next-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      playMusicTrack(state.musicIdx + 1, { autoPlay: true });
    });

    // Dock volume slider + mute button
    $('dock-mute')?.addEventListener('click', () => toggleMute());
    attachDragSlider($('dock-vol-track'), (r) => setVolume(r));

    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') updateClock();
      if (document.visibilityState === 'visible' && ['player', 'tv', 'music'].includes(state.activeView)) {
        keepScreenAwake();
      }
    });
  }

  function boot() {
    initI18n($('car-display'), () => {
      paintVolumeUI();
      paintMiniPlayer();
    });
    applyAppearance();
    applyTheme(state.settings.theme || 'dark');
    paintAvatar();
    bindGlobalChrome();
    updateClock();
    setInterval(() => { if (!document.hidden) updateClock(); }, 15000);
    updateOnlineStatus();
    paintVolumeUI();
    paintMiniPlayer();
    initTelemetry();
    loadServerConfig().then((cfg) => bus.emit('config:loaded', cfg));

    // Support URL hash deep-link for quick verification (e.g., #view=home) while respecting consent gate
    const hashView = (window.location.hash.match(/view=([a-z-]+)/) || [])[1];
    if (!loadConsent()) {
      openView('consent');
    } else {
      openView(hashView || 'home');
    }
  }

  return {
    state,
    bus,
    boot,
    openView,
    applySettings,
    applyTheme,
    setLang: (l) => setLang(l, () => {
      paintVolumeUI();
      paintMiniPlayer();
      updateOnlineStatus();
      paintAvatar();
      bus.emit('lang:changed', l);
    }),
    getLang,
    t,
    setPins,
    setQueue,
    enqueueVideo,
    setNowHero,
    markTvChannelHealth,
    playMusicTrack,
    toggleMusicPlay,
    pauseMusic,
    setVolume,
    toggleMute,
    registerEngine: (ref) => { state.activeEngineRef = ref; },
    rememberRecent,
    clearAllLocalData: () => {
      resetAllData();
      unlinkYoutube(); // also revokes Google's permission for this browser
      clearConsent();
      state.settings = loadSettings();
      state.pins = loadPins();
      state.queue = loadQueue();
      state.nowHero = loadNowHero();
      state.tvHealth = loadTvHealth();
      bus.emit('pins:changed', state.pins);
      bus.emit('queue:changed', state.queue);
      bus.emit('hero:changed', state.nowHero);
      openView('consent');
    }
  };
}
