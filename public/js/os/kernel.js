// Blip OS Core (Layer 3 — Background Kernel & System Services):
// Owns Event Bus, App Router, Global Media Controller, HUD Mode, Clock, Theme, WakeLock,
// LocalStorage + QR Cloud Sync, Telemetry, and Feedback Tickets.
import { createEventBus } from './bus.js';
import {
  loadApps, saveApps,
  loadItems, saveItems,
  loadSettings, saveSettings,
  loadLastItemId, saveLastItemId,
  upgradeSavedData,
  resetAllData, exportBackupPayload, importBackupPayload
} from './storage.js';
import { loadServerConfig } from './server-config.js';
import { initTelemetry, reportClientError, setActiveSection, trackUsage } from './telemetry.js';
import { createFeedbackView } from './feedback.js';
import { createQrSync } from './qr-sync.js';
import { $, showToast, openInNewTab } from './ui.js';
import { resolveMediaSource } from '../url-parser.js';

export const TYPE_LABELS = {
  youtube: 'YouTube',
  ythome: 'YouTube',
  ytchannel: 'ช่อง YouTube',
  hls: 'ทีวีสด',
  audio: 'เพลง / วิทยุ',
  video: 'วิดีโอ',
  twitch: 'Twitch',
  web: 'เว็บ'
};

export function createBlipOS() {
  upgradeSavedData();

  const bus = createEventBus();
  const appRegistry = new Map();
  let engine = null; // Attached by Layer 2 (hud/hud-controller.js)

  const state = {
    apps: loadApps(),
    items: loadItems(),
    settings: loadSettings(),
    activeApp: 'home', // 'home' | 'youtube' | 'tv' | 'theater' | 'player'
    activeItemId: null,
    activeItem: null,
    activeResolved: null,
    queue: [],
    queueTitle: '',
    isPlaying: false,
    isMuted: false,
    isLive: false,
    volume: 100,
    speed: 1,
    hudMode: 'hidden', // 'hidden' | 'mini' | 'expanded' | 'fullscreen'
    wakeLock: null,
    isPro: false
  };

  function runtimeOptions() {
    return {
      hostname: window.location.hostname || 'localhost',
      origin: window.location.origin,
      noCookie: state.settings.useNoCookie,
      autoplay: state.settings.autoplay !== false
    };
  }

  // ---------- System Services (Clock, Auto/Day/Night Theme, WakeLock) ----------
  function resolveEffectiveTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    const hour = new Date().getHours();
    // Auto day/night: 06:00-17:59 = Day (light), 18:00-05:59 = Night (dark)
    return hour >= 6 && hour < 18 ? 'light' : 'dark';
  }

  function applyAppearance() {
    const accent = ['red', 'blue', 'white'].includes(state.settings.accent) ? state.settings.accent : 'red';
    const fontSize = state.settings.fontSize === 'large' ? 'large' : 'normal';
    document.documentElement.setAttribute('data-accent', accent);
    document.documentElement.setAttribute('data-font-size', fontSize);
  }

  function updateOnlineStatus() {
    const online = navigator.onLine !== false;
    $('topbar-online-pill')?.classList.toggle('is-offline', !online);
    if ($('topbar-online-text')) {
      $('topbar-online-text').textContent = online ? 'ออนไลน์ · พร้อมรับชม' : 'ออฟไลน์ · ใช้ข้อมูลในเครื่อง';
    }
  }

  function openWebAppFrame(item, externalUrl) {
    const stage = $('webapp-stage');
    if (stage) {
      stage.innerHTML = '';
      const iframe = document.createElement('iframe');
      iframe.src = externalUrl || item.url;
      iframe.title = item.name || 'Web App';
      iframe.referrerPolicy = 'no-referrer';
      iframe.setAttribute('allow', 'geolocation; fullscreen; autoplay');
      stage.appendChild(iframe);
      if ($('btn-webapp-reload')) {
        $('btn-webapp-reload').onclick = () => { iframe.src = iframe.src; };
      }
    }
    if ($('webapp-title')) $('webapp-title').textContent = item.name || 'เว็บแอป';
    if ($('webapp-sub')) $('webapp-sub').textContent = `เว็บแอปในกรอบ BlipPlay · ${item.group || 'เสียงเพลงยังเล่นต่อจากแถบล่าง'}`;
    if ($('webapp-ico')) $('webapp-ico').textContent = String(item.name || 'W').slice(0, 2).toUpperCase();
    if ($('btn-webapp-external')) $('btn-webapp-external').onclick = () => openInNewTab(externalUrl || item.url);
    openApp('webapp');
  }

  function applyTheme(mode, { notify = false } = {}) {
    const normalized = mode === 'light' || mode === 'dark' || mode === 'auto' ? mode : 'auto';
    const effective = resolveEffectiveTheme(normalized);
    document.documentElement.setAttribute('data-theme', effective);

    const iconMap = { auto: '#i-theme-auto', light: '#i-sun', dark: '#i-moon' };
    const labelMap = { auto: 'อัตโนมัติ', light: 'กลางวัน', dark: 'กลางคืน' };
    $('theme-icon')?.setAttribute('href', iconMap[normalized]);
    if ($('theme-label')) $('theme-label').textContent = labelMap[normalized];

    state.settings.theme = normalized;
    saveSettings(state.settings);
    bus.emit('system:theme', { mode: normalized, effective });
    if (notify) {
      const detail = normalized === 'auto'
        ? `โหมดอัตโนมัติ (ตอนนี้: ${effective === 'light' ? 'กลางวัน' : 'กลางคืน'})`
        : `โหมดหน้าจอ: ${labelMap[normalized]}`;
      showToast(detail);
    }
  }

  function cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    const cur = order.includes(state.settings.theme) ? state.settings.theme : 'auto';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    applyTheme(next, { notify: true });
  }

  function updateClock() {
    const elClock = $('topbar-clock');
    if (elClock) {
      elClock.textContent = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    if (state.settings.theme === 'auto') {
      const effective = resolveEffectiveTheme('auto');
      if (document.documentElement.getAttribute('data-theme') !== effective) {
        document.documentElement.setAttribute('data-theme', effective);
        bus.emit('system:theme', { mode: 'auto', effective });
      }
    }
  }

  async function keepScreenAwake() {
    if (state.settings.keepScreenAwake === false || state.wakeLock || !('wakeLock' in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
    } catch { /* ignore wake lock denial */ }
  }

  function releaseScreenAwake() {
    state.wakeLock?.release().catch(() => {});
    state.wakeLock = null;
  }

  // ---------- Persistence & Cloud Sync ----------
  const feedback = createFeedbackView({
    getContext: () => ({
      activeApp: state.activeApp,
      activeItem: state.activeItem ? { name: state.activeItem.name, type: state.activeItem.type } : null
    })
  });

  const qrSync = createQrSync({
    getLocalState: () => ({ apps: state.apps, items: state.items, settings: state.settings }),
    onCloudLoaded: (cloud) => {
      let changed = false;
      if (Array.isArray(cloud.apps) && cloud.apps.length) {
        state.apps = cloud.apps;
        saveApps(state.apps);
        changed = true;
      }
      if (Array.isArray(cloud.items) && cloud.items.length) {
        state.items = cloud.items;
        saveItems(state.items);
        changed = true;
      }
      if (changed) bus.emit('data:changed', { source: 'cloud' });
    },
    onSessionChange: (auth) => {
      state.isPro = Boolean(auth?.isPro);
      const planLabel = state.isPro ? 'Pro' : 'Free';
      for (const id of ['dock-plan-badge', 'settings-plan-badge']) {
        const badge = $(id);
        if (!badge) continue;
        badge.textContent = planLabel;
        badge.classList.toggle('is-pro', state.isPro);
      }
      const syncText = auth?.authenticated ? `เชื่อมแล้ว · ${auth.user?.name || 'ซิงก์อยู่'}` : 'ยังไม่เชื่อมต่อ';
      if ($('settings-sync-status')) {
        $('settings-sync-status').textContent = syncText;
        $('settings-sync-status').classList.toggle('tag-ok', Boolean(auth?.authenticated));
      }
      if ($('settings-plan-title')) $('settings-plan-title').textContent = planLabel;
      if ($('settings-plan-desc')) {
        $('settings-plan-desc').textContent = state.isPro
          ? 'ปลดล็อกซิงก์มือถือและปิดการ์ดผู้สนับสนุนแล้ว'
          : 'มีการ์ดผู้สนับสนุน 1 ใบที่หน้าหลัก';
      }
      if ($('settings-device-title')) {
        $('settings-device-title').textContent = auth?.authenticated
          ? (auth.user?.name || 'เชื่อมต่อมือถือแล้ว')
          : 'ยังไม่ได้เชื่อมมือถือ';
      }
      if ($('settings-device-sub')) {
        $('settings-device-sub').textContent = auth?.authenticated
          ? 'ซิงก์ช่องและค่าตั้งค่าระหว่างมือถือกับจอรถอัตโนมัติ (เซสชัน 90 วัน)'
          : 'สแกน QR เพื่อส่งลิงก์จากมือถือและซิงก์ช่องขึ้นจอรถ (จำเซสชัน 90 วันแบบไม่เก็บรหัสผ่าน)';
      }
      bus.emit('auth:changed', auth);
    }
  });

  function persistData() {
    saveApps(state.apps);
    saveItems(state.items);
    qrSync.pushCloudState();
    bus.emit('data:changed', { source: 'local' });
  }

  function applySettings(newSettings) {
    state.settings = newSettings;
    saveSettings(state.settings);
    engine?.setSettings(state.settings);
    if (state.settings.keepScreenAwake === false) releaseScreenAwake();
    qrSync.pushCloudState();
    bus.emit('settings:changed', state.settings);
  }

  function reloadFromStorage() {
    state.apps = loadApps();
    state.items = loadItems();
    state.settings = loadSettings();
    engine?.setSettings(state.settings);
    applyTheme(state.settings.theme);
    bus.emit('data:changed', { source: 'storage' });
  }

  // ---------- App Router ----------
  function syncDock(appKey) {
    for (const btn of document.querySelectorAll('.dock-btn')) {
      btn.classList.toggle('active', btn.dataset.app === appKey);
    }
  }

  function openApp(appId, opts = {}) {
    const prev = state.activeApp;
    state.activeApp = appId;
    setActiveSection(appId);
    if (prev !== appId) trackUsage('app_switch', appId, { from: prev });

    const isPlayer = appId === 'player';
    const isTv = appId === 'tv';
    const isMusic = appId === 'music';
    const isTheater = appId === 'theater';
    const isSettings = appId === 'settings';
    const isWelcome = appId === 'welcome';
    const isWebApp = appId === 'webapp';
    const isHomeOrYt = appId === 'home' || appId === 'youtube';

    $('view-welcome')?.classList.toggle('hidden', !isWelcome);
    $('view-home')?.classList.toggle('hidden', !isHomeOrYt);
    $('view-tv')?.classList.toggle('hidden', !isTv);
    $('view-music')?.classList.toggle('hidden', !isMusic);
    $('view-theater')?.classList.toggle('hidden', !isTheater);
    $('view-webapp')?.classList.toggle('hidden', !isWebApp);
    $('view-player')?.classList.toggle('hidden', !isPlayer);
    $('view-settings')?.classList.toggle('hidden', !isSettings);
    $('btn-back-home')?.classList.toggle('hidden', !isPlayer && !isSettings && !isWebApp);
    $('topbar-now-playing')?.classList.toggle('hidden', !isPlayer);
    $('btn-open-settings')?.classList.toggle('active', isSettings);

    // Notify HUD mode automatically: Mini HUD stays live when browsing other apps!
    if (isPlayer || isTv) {
      setHudMode('expanded', { target: isTv ? 'tv' : 'player' });
      keepScreenAwake();
    } else if (isMusic) {
      setHudMode('expanded', { target: 'music' });
      keepScreenAwake();
    } else if (state.activeItem) {
      setHudMode('mini');
    } else {
      setHudMode('hidden');
    }

    const dockKey = isPlayer
      ? (state.activeResolved?.type === 'hls' ? 'tv' : (state.activeResolved?.type === 'audio' ? 'music' : (state.activeResolved?.type === 'web' || state.activeResolved?.type === 'twitch' ? 'theater' : 'youtube')))
      : (isWebApp ? 'theater' : appId);
    syncDock(dockKey);

    appRegistry.get(appId)?.onEnter?.(opts);
    bus.emit('app:changed', { appId, prev, opts });
  }

  function registerApp(appId, controller) {
    appRegistry.set(appId, controller);
  }

  // ---------- HUD Mode Manager ----------
  function setHudMode(mode, meta = {}) {
    state.hudMode = mode;
    const isFs = mode === 'fullscreen';
    $('app-shell')?.classList.toggle('theater-mode', isFs);
    if (isFs) {
      if (state.activeApp !== 'tv' && state.activeApp !== 'player') openApp('player');
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    bus.emit('hud:mode', { mode, ...meta });
  }

  // ---------- Global Media Controller (Background Kernel) ----------
  function isPlayingFromQueue() {
    return state.queue.length > 0 && state.queue.some((q) => q.id === state.activeItemId);
  }

  function activePlaylist() {
    if (state.activeApp === 'tv' || state.activeItem?.type === 'hls') {
      return state.items.filter((i) => i.type === 'hls');
    }
    if (state.activeApp === 'music' || state.activeItem?.type === 'audio' || state.activeItem?.musicCategory) {
      return state.items.filter((i) => i.type === 'audio' || i.musicCategory);
    }
    return isPlayingFromQueue() ? state.queue : state.items;
  }

  function playMedia(item, { queue = null, queueTitle = '', openTarget = 'auto' } = {}) {
    if (!item || !engine) return;
    if (queue) {
      state.queue = queue;
      state.queueTitle = queueTitle;
    } else if (!state.queue.some((q) => q.id === item.id)) {
      state.queue = [];
    }

    const resolved = resolveMediaSource(item.url, item.type || 'auto', runtimeOptions());
    if (item.openMode === 'newtab' || (resolved.ok && resolved.blocksIframe)) {
      trackUsage('external_app_open', 'theater', { name: item.name });
      openInNewTab(resolved.ok ? resolved.externalUrl : item.url);
      showToast(`เปิด ${item.name} ในแท็บใหม่แล้ว`);
      return;
    }

    if (resolved.ok && resolved.type === 'web' && openTarget === 'auto') {
      trackUsage('webapp_embed_open', 'theater', { name: item.name });
      openWebAppFrame(item, resolved.embedUrl || resolved.externalUrl || item.url);
      return;
    }

    const targetApp = openTarget !== 'auto'
      ? openTarget
      : (resolved.ok && resolved.type === 'hls' ? 'tv' : (resolved.ok && resolved.type === 'audio' ? 'music' : 'player'));

    state.activeItem = item;
    state.activeItemId = item.id || null;
    state.activeResolved = resolved.ok ? resolved : null;

    openApp(targetApp, { skipAutoStart: true });
    engine.play(item);
  }

  function enqueueMedia(item) {
    if (!item) return;
    if (!state.queue.some((q) => q.id === item.id)) {
      state.queue.push(item);
      bus.emit('media:queue', { queue: state.queue, title: state.queueTitle || 'คิวถัดไป' });
      showToast(`เพิ่ม "${item.name}" เข้าคิวถัดไปแล้ว`);
    }
  }

  function stepMedia(delta) {
    const list = activePlaylist();
    if (!list.length) return;
    const idx = list.findIndex((i) => i.id === state.activeItemId);
    const next = list[(idx < 0 ? 0 : idx + delta + list.length) % list.length];
    const target = state.activeApp === 'tv' ? 'tv' : (state.activeApp === 'music' ? 'music' : 'auto');
    playMedia(next, { openTarget: target });
  }

  function attachPlayerEngine(playerInstance) {
    engine = playerInstance;
    engine.setSettings(state.settings);
  }

  // Callbacks invoked by Layer 2 (Player Engine) back into Blip OS Core
  const engineHooks = {
    onItemLoaded: (item, resolved) => {
      state.activeItemId = item.id || null;
      state.activeItem = item;
      state.activeResolved = resolved;
      if (item.id && !item.id.startsWith('temp-')) saveLastItemId(item.id);
      trackUsage('media_play', resolved.type === 'hls' ? 'tv' : 'youtube', { type: resolved.type });
      if (state.activeApp === 'player') {
        syncDock(resolved.type === 'hls' ? 'tv' : (resolved.type === 'web' || resolved.type === 'twitch' ? 'theater' : 'youtube'));
      }
      bus.emit('media:loaded', { item, resolved });
    },
    onPlayStateChange: (isPlaying) => {
      state.isPlaying = Boolean(isPlaying);
      bus.emit('media:playstate', state.isPlaying);
    },
    onMuteChange: (isMuted) => {
      state.isMuted = Boolean(isMuted);
      bus.emit('media:mute', state.isMuted);
    },
    onVolumeChange: (vol, muted) => {
      state.volume = vol;
      state.isMuted = Boolean(muted);
      bus.emit('media:volume', { volume: vol, muted: state.isMuted });
    },
    onSpeedChange: (rate) => {
      state.speed = rate;
      bus.emit('media:speed', rate);
    },
    onTimeUpdate: (progress) => {
      bus.emit('media:time', progress);
    },
    onLiveChange: (isLive) => {
      state.isLive = Boolean(isLive);
      bus.emit('media:live', state.isLive);
    },
    onError: (eventName, payload) => {
      reportClientError(eventName, state.activeApp, payload);
      bus.emit('media:error', { eventName, payload });
    },
    onPrev: () => stepMedia(-1),
    onNext: () => stepMedia(1),
    onEnded: () => {
      if (isPlayingFromQueue()) stepMedia(1);
    },
    onToast: showToast
  };

  async function boot() {
    applyTheme(state.settings.theme);
    applyAppearance();
    updateClock();
    updateOnlineStatus();
    setInterval(updateClock, 30_000);
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    initTelemetry();

    // Welcome screen actions (car-13-welcome.png)
    const dismissWelcome = () => {
      try { localStorage.setItem('blipplay_welcomed', '1'); } catch { /* ignore */ }
      openApp('home');
    };
    $('btn-welcome-skip')?.addEventListener('click', dismissWelcome);
    $('btn-welcome-pair')?.addEventListener('click', () => {
      dismissWelcome();
      qrSync.open();
    });
    $('btn-webapp-close')?.addEventListener('click', () => openApp('theater'));

    // Global OS chrome events
    $('btn-brand-home')?.addEventListener('click', () => openApp('home'));
    $('btn-back-home')?.addEventListener('click', () => openApp('home'));
    document.querySelector('[data-state-home]')?.addEventListener('click', () => openApp('home'));
    $('btn-theme-toggle')?.addEventListener('click', cycleTheme);
    for (const btn of document.querySelectorAll('.dock-btn')) {
      btn.addEventListener('click', () => openApp(btn.dataset.app));
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (state.activeApp === 'player' || state.activeApp === 'tv')) {
        keepScreenAwake();
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        $('app-shell')?.classList.remove('theater-mode');
        if (state.hudMode === 'fullscreen') setHudMode('expanded');
      }
    });

    // Global modal backdrop & Escape closing
    for (const btn of document.querySelectorAll('[data-close-modal]')) {
      btn.addEventListener('click', () => $(btn.dataset.closeModal)?.classList.add('hidden'));
    }
    for (const backdrop of document.querySelectorAll('.backdrop')) {
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.classList.add('hidden'); });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      for (const backdrop of document.querySelectorAll('.backdrop:not(.hidden)')) backdrop.classList.add('hidden');
    });

    bus.emit('data:changed', { source: 'boot' });

    const cfg = await loadServerConfig();
    if ($('sponsor-founding-left')) $('sponsor-founding-left').textContent = String(cfg.foundingRemaining ?? 100);

    const lastItem = state.items.find((i) => i.id === loadLastItemId());
    if (lastItem) bus.emit('media:resume_available', lastItem);
  }

  return {
    version: '2.0.0-mvp',
    bus,
    state,
    runtimeOptions,
    apps: {
      register: registerApp,
      open: openApp,
      syncDock
    },
    media: {
      attachEngine: attachPlayerEngine,
      engineHooks,
      play: playMedia,
      enqueue: enqueueMedia,
      step: stepMedia,
      isPlayingFromQueue,
      activePlaylist,
      togglePlay: () => engine?.togglePlay(),
      toggleMute: () => engine?.toggleMute(),
      setVolume: (v) => engine?.setVolume(v),
      cycleSpeed: () => engine?.cycleSpeed(),
      seekBy: (sec) => engine?.seekBy(sec),
      seekToRatio: (ratio) => engine?.seekToRatio(ratio),
      reload: () => engine?.reload()
    },
    hud: {
      setMode: setHudMode
    },
    system: {
      persistData,
      applySettings,
      applyTheme,
      applyAppearance,
      reloadFromStorage,
      keepScreenAwake,
      releaseScreenAwake,
      resetAllData,
      exportBackupPayload,
      importBackupPayload,
      qrSync,
      feedback,
      reportClientError,
      trackUsage
    },
    boot
  };
}
