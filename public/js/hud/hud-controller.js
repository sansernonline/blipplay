// Independent Blip HUD Player Controller (Layer 2):
// Owns the player engine, Expanded Car HUD, Live Interactive Mini HUD & Dock Volume Slider,
// TV Zapper transport mirror, and Player Queue Drawer.
// Communicates strictly through BlipOS Core (os.bus & os.media).
import { DrivePlayer } from './player-engine.js';
import { TYPE_LABELS } from '../os/kernel.js';
import { $, el, showToast, openInNewTab } from '../os/ui.js';

function formatHudTime(sec) {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function itemBadgeText(item) {
  const name = String(item?.name || 'BP').trim();
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 3).toUpperCase();
}

function itemBadgeBg(item) {
  const palette = ['#E52222', '#0369A1', '#6D28D9', '#0F766E', '#C2410C', '#1D4ED8', '#BE123C'];
  const key = String(item?.id || item?.name || 'a');
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) - hash) + key.charCodeAt(i);
  return palette[Math.abs(hash) % palette.length];
}

export function createHudController(os, { onAddChannel } = {}) {
  let drawerFilter = '';
  let lastResumableItem = null;

  const engine = new DrivePlayer(
    {
      viewport: $('main-stage-host'),
      iframeHost: $('iframe-host'),
      videoEl: $('video-player'),
      hudEl: $('video-hud'),
      stateEl: $('stage-state'),
      bannerEl: $('iframe-banner')
    },
    os.media.engineHooks
  );
  os.media.attachEngine(engine);

  function mountStageInto(targetEl) {
    const stage = $('main-stage-host');
    if (stage && targetEl && stage.parentElement !== targetEl) {
      if (targetEl.classList.contains('stage-column')) targetEl.prepend(stage);
      else targetEl.appendChild(stage);
    }
  }

  function defaultFeaturedItem() {
    return os.state.items.find((i) => i.type === 'audio' || i.musicCategory)
      || os.state.items.find((i) => i.type === 'hls')
      || os.state.items[0]
      || null;
  }

  function expandActiveMedia() {
    const target = os.state.activeItem || lastResumableItem || defaultFeaturedItem();
    if (!target) return;
    if (os.state.activeItemId === target.id) {
      const dest = target.type === 'hls' ? 'tv' : (target.type === 'audio' || target.musicCategory ? 'music' : 'player');
      os.apps.open(dest);
    } else {
      os.media.play(target);
    }
  }

  function updateMiniHud(item, isResumeOnly = false) {
    const target = item || defaultFeaturedItem();
    if (!target) return;
    lastResumableItem = target;

    if ($('dock-mini-title')) $('dock-mini-title').textContent = target.name;
    if ($('dock-mini-sub')) {
      const label = TYPE_LABELS[target.type] || 'สื่อ';
      $('dock-mini-sub').textContent = isResumeOnly
        ? `${label} · แตะเพื่อเล่นต่อ`
        : `${label} · เล่นอยู่เบื้องหลัง`;
    }
    const art = $('dock-mini-art');
    if (art) {
      art.innerHTML = '';
      if (target.icon && /^https?:\/\//i.test(target.icon)) {
        const img = el('img');
        img.src = target.icon;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => {
          art.textContent = itemBadgeText(target);
          art.style.background = itemBadgeBg(target);
        });
        art.appendChild(img);
      } else {
        art.textContent = itemBadgeText(target);
        art.style.background = itemBadgeBg(target);
      }
    }
    syncDockRightSlot();
  }

  function syncDockRightSlot() {
    const isPlayingView = os.state.activeApp === 'player' || os.state.activeApp === 'tv' || os.state.activeApp === 'music';
    const hasMiniTarget = Boolean(os.state.activeItem || lastResumableItem || defaultFeaturedItem());
    $('dock-mini')?.classList.toggle('hidden', isPlayingView || !hasMiniTarget);
    $('dock-vol')?.classList.toggle('hidden', !isPlayingView);
  }

  function renderDrawer() {
    const list = $('drawer-list');
    if (!list) return;
    const isQueue = os.media.isPlayingFromQueue();
    const source = isQueue ? os.state.queue : os.state.items;
    if ($('drawer-title')) $('drawer-title').textContent = isQueue ? (os.state.queueTitle || 'ถัดไป') : 'ถัดไป · ช่องของฉัน';
    if ($('drawer-count')) $('drawer-count').textContent = `${source.length} รายการ`;

    const q = drawerFilter.trim().toLowerCase();
    const visible = source.filter((i) => !q || i.name.toLowerCase().includes(q) || (i.group || '').toLowerCase().includes(q));
    list.innerHTML = '';
    if (!visible.length) {
      list.appendChild(el('div', 'empty', source.length ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มีช่อง กด + เพื่อเพิ่ม'));
      return;
    }

    for (const item of visible) {
      const isCurrent = item.id === os.state.activeItemId;
      const row = el('button', `drawer-row${isCurrent ? ' active' : ''}`);
      row.type = 'button';

      const thumb = el('div', 'drawer-thumb');
      if (item.icon && /^https?:\/\//i.test(item.icon)) {
        const img = el('img');
        img.src = item.icon;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => {
          thumb.textContent = itemBadgeText(item);
          thumb.style.background = itemBadgeBg(item);
          thumb.style.color = '#FFFFFF';
        });
        thumb.appendChild(img);
      } else {
        thumb.textContent = itemBadgeText(item);
        thumb.style.background = itemBadgeBg(item);
        thumb.style.color = '#FFFFFF';
      }

      const info = el('div', 'drawer-row-info');
      const sub = isCurrent
        ? `กำลังเล่น · ${TYPE_LABELS[item.type] || item.type}`
        : [TYPE_LABELS[item.type] || item.type, item.group].filter(Boolean).join(' · ');
      info.append(el('div', 'drawer-row-title', item.name), el('div', 'drawer-row-sub', sub));
      row.append(thumb, info);
      row.addEventListener('click', () => os.media.play(item));
      list.appendChild(row);
    }
  }

  // ---------- Subscribe to BlipOS Bus ----------
  os.bus.on('hud:mode', ({ mode, target }) => {
    if (mode === 'expanded') {
      if (target === 'tv') {
        mountStageInto($('tv-stage-mount'));
        $('tv-empty-hint')?.classList.toggle('hidden', Boolean(os.state.activeItem?.type === 'hls'));
      } else if (target === 'player') {
        mountStageInto(document.querySelector('.stage-column'));
        renderDrawer();
      }
    }
    syncDockRightSlot();
  });

  os.bus.on('app:changed', () => {
    if (!lastResumableItem) updateMiniHud(defaultFeaturedItem(), true);
    syncDockRightSlot();
  });

  os.bus.on('media:loaded', ({ item, resolved }) => {
    if ($('stage-title')) $('stage-title').textContent = item.name;
    if ($('stage-type-pill')) $('stage-type-pill').textContent = TYPE_LABELS[resolved.type] || resolved.type;
    if ($('now-bar-title')) $('now-bar-title').textContent = item.name;
    if ($('now-bar-sub')) {
      $('now-bar-sub').textContent = [TYPE_LABELS[resolved.type] || resolved.type, item.group].filter(Boolean).join(' · ');
    }

    const extBtn = $('btn-open-external');
    if (extBtn) {
      extBtn.classList.toggle('hidden', !resolved.externalUrl);
      extBtn.onclick = () => openInNewTab(resolved.externalUrl);
    }
    $('btn-reload-page')?.classList.toggle('hidden', resolved.type !== 'web');
    updateMiniHud(item, false);
    renderDrawer();
  });

  os.bus.on('media:resume_available', (item) => {
    updateMiniHud(item, true);
  });

  os.bus.on('media:playstate', (isPlaying) => {
    const iconRef = isPlaying ? '#i-pause' : '#i-play';
    $('hud-play-icon')?.setAttribute('href', iconRef);
    $('tv-play-icon')?.setAttribute('href', iconRef);
    $('dock-mini-play-icon')?.setAttribute('href', iconRef);
  });

  os.bus.on('media:mute', (isMuted) => {
    const iconRef = isMuted ? '#i-mute' : '#i-volume';
    $('hud-mute-icon')?.setAttribute('href', iconRef);
    $('dock-vol-icon')?.setAttribute('href', iconRef);
  });

  os.bus.on('media:volume', ({ volume, muted }) => {
    const num = muted ? 0 : Math.round(Number(volume) || 0);
    if ($('hud-volume')) $('hud-volume').value = String(num);
    if ($('dock-vol-slider')) $('dock-vol-slider').value = String(num);
    if ($('dock-vol-pct')) $('dock-vol-pct').textContent = `${num}%`;
  });

  os.bus.on('media:speed', (rate) => {
    if ($('hud-speed')) $('hud-speed').textContent = `${rate}x`;
  });

  os.bus.on('media:time', ({ current, duration, isLive }) => {
    const seek = $('hud-seek');
    if (!seek) return;
    seek.classList.toggle('hidden', isLive);
    $('hud-time-cur')?.classList.toggle('hidden', isLive);
    $('hud-time-dur')?.classList.toggle('hidden', isLive);
    $('hud-live-indicator')?.classList.toggle('hidden', !isLive);
    if (!isLive) {
      if ($('hud-time-cur')) $('hud-time-cur').textContent = formatHudTime(current);
      if ($('hud-time-dur')) $('hud-time-dur').textContent = formatHudTime(duration);
      if (duration > 0 && document.activeElement !== seek) {
        seek.value = String(Math.round((current / duration) * 1000));
      }
    }
  });

  os.bus.on('media:live', (isLive) => {
    $('live-badge')?.classList.toggle('hidden', !isLive);
    for (const id of ['hud-back10', 'hud-fwd10', 'hud-speed']) $(id)?.classList.toggle('hidden', isLive);
  });

  os.bus.on('data:changed', () => {
    renderDrawer();
    if (!os.state.activeItem) updateMiniHud(defaultFeaturedItem(), true);
  });
  os.bus.on('media:queue', renderDrawer);

  // ---------- Bind HUD & Dock Volume Controls ----------
  $('hud-prev')?.addEventListener('click', () => os.media.step(-1));
  $('hud-play')?.addEventListener('click', () => os.media.togglePlay());
  $('hud-back10')?.addEventListener('click', () => os.media.seekBy(-10));
  $('hud-fwd10')?.addEventListener('click', () => os.media.seekBy(10));
  $('hud-next')?.addEventListener('click', () => os.media.step(1));
  $('hud-speed')?.addEventListener('click', () => {
    const rate = os.media.cycleSpeed();
    if (rate) showToast(`ความเร็ว ${rate}x`);
  });
  $('hud-mute')?.addEventListener('click', () => os.media.toggleMute());
  $('hud-volume')?.addEventListener('input', (e) => os.media.setVolume(e.target.value));
  $('hud-seek')?.addEventListener('input', (e) => os.media.seekToRatio(Number(e.target.value) / 1000));
  $('hud-fullscreen')?.addEventListener('click', () => os.hud.setMode('fullscreen'));
  $('btn-player-fs')?.addEventListener('click', () => os.hud.setMode('fullscreen'));
  $('btn-player-report')?.addEventListener('click', () => {
    os.system.feedback.open('video_error', `พบปัญหากับ: ${os.state.activeItem?.name || ''}`);
  });

  $('dock-vol-mute')?.addEventListener('click', () => os.media.toggleMute());
  $('dock-vol-slider')?.addEventListener('input', (e) => os.media.setVolume(e.target.value));

  // Topbar player controls & fullscreen exit
  $('btn-prev-item')?.addEventListener('click', () => os.media.step(-1));
  $('btn-next-item')?.addEventListener('click', () => os.media.step(1));
  $('btn-reload-page')?.addEventListener('click', () => os.media.reload());
  $('btn-theater-toggle')?.addEventListener('click', () => os.hud.setMode('fullscreen'));
  $('theater-exit-fab')?.addEventListener('click', () => os.hud.setMode('expanded'));
  $('btn-toggle-drawer')?.addEventListener('click', () => {
    const isHidden = $('player-layout')?.classList.toggle('drawer-hidden');
    $('btn-toggle-drawer')?.setAttribute('aria-pressed', String(!isHidden));
  });
  $('btn-drawer-add')?.addEventListener('click', () => onAddChannel?.());
  $('drawer-filter-input')?.addEventListener('input', (e) => {
    drawerFilter = e.target.value;
    renderDrawer();
  });

  // Live Interactive Mini HUD in Bottom Dock + Home Resume Hero
  $('btn-resume-stage')?.addEventListener('click', expandActiveMedia);
  $('dock-mini-expand')?.addEventListener('click', expandActiveMedia);
  $('dock-mini-play')?.addEventListener('click', () => {
    if (os.state.activeItem) os.media.togglePlay();
    else expandActiveMedia();
  });
  $('dock-mini-next')?.addEventListener('click', () => os.media.step(1));

  // Error stage 1-tap ticket report
  $('btn-stage-report')?.addEventListener('click', () => {
    os.system.feedback.open(
      os.state.activeItem?.type === 'hls' ? 'tv_error' : 'video_error',
      `พบปัญหากับ: ${os.state.activeItem?.name || ''}`
    );
  });

  // Initialize dock mini pill immediately so bottom-right slot matches mockup on first paint
  updateMiniHud(defaultFeaturedItem(), true);

  return { renderDrawer, expandActiveMedia };
}
