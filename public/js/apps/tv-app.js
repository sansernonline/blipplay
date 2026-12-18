import { AdaptiveVideoRenderer } from '../hud/video-renderer.js';
import { JsmpegStreamSession } from '../hud/jsmpeg-client.js?v=2.2.13';
// Live TV App (#v-tv) — Phase 1 exact match.
// Left 360px guide (9 rows fitting 690px with zero scroll, shows amber 'สัญญาณไม่ดี' before clicking when degraded),
// Right HLS stage with lower-third + zapper (< ช่องก่อนหน้า, ช่องถัดไป >, แจ้งช่องเสีย, เต็มจอ).
import { PHASE1_TV_CHANNELS } from './phase1-data.js';
import { $, showToast } from '../os/ui.js';
import { badgeHtml } from './logos.js';
import { reportClientError, trackUsage } from '../os/telemetry.js';

export function createTvApp(os) {
  const videoEl = $('tv-video');
  let tvCanvasEl = $('tv-canvas');
  let tvRenderer = null;

  function ensureTvRenderer() {
    if (!tvCanvasEl || !videoEl) return null;
    const mode = os.state.settings?.renderMode || 'auto';
    if (!tvRenderer) {
      tvRenderer = new AdaptiveVideoRenderer(videoEl, tvCanvasEl, {
        mode,
        onTierChange: (tier) => {
          if (tier === 'fallback-native') {
            tvCanvasEl.classList.add('hidden');
            videoEl.classList.remove('hidden');
          }
        }
      });
    } else if (tvRenderer.preferredMode !== mode) {
      tvRenderer.initContext(mode);
    }
    return tvRenderer;
  }
  const stageEl = $('tv-stage');
  const stateEl = $('tv-state');
  let tvLoaderEl = null;
  function setTvLoading(show, text = os.t('กำลังโหลดสัญญาณ...', 'Loading stream...')) {
    if (!stageEl) return;
    if (!tvLoaderEl) {
      tvLoaderEl = document.createElement('div');
      tvLoaderEl.className = 'bp-loader hidden';
      tvLoaderEl.innerHTML = '<div class="bp-spinner"></div><span class="bp-loader-txt"></span>';
      stageEl.appendChild(tvLoaderEl);
    }
    const txt = tvLoaderEl.querySelector('.bp-loader-txt');
    if (txt) txt.textContent = text;
    tvLoaderEl.classList.toggle('hidden', !show);
    stageEl.classList.toggle('is-loading', Boolean(show));
  }

  let activeCat = 'all';
  let activeIdx = 0;
  let hls = null;
  let jsmpegSession = null;
  let triedProxy = false;

  function filteredChannels() {
    if (activeCat === 'news') return PHASE1_TV_CHANNELS.filter((c) => c.cat === 'news');
    if (activeCat === 'ent') return PHASE1_TV_CHANNELS.filter((c) => c.cat === 'ent');
    if (activeCat === 'mine') {
      const pinnedIds = new Set(os.state.pins.filter((p) => p.kind === 'tv').map((p) => p.channelId));
      const mine = PHASE1_TV_CHANNELS.filter((c) => pinnedIds.has(c.id));
      return mine.length ? mine : PHASE1_TV_CHANNELS.slice(0, 4);
    }
    return PHASE1_TV_CHANNELS;
  }

  function currentChannel() {
    return PHASE1_TV_CHANNELS[activeIdx] || PHASE1_TV_CHANNELS[0];
  }

  function isDegraded(channelId) {
    return os.state.tvHealth?.[channelId]?.status === 'bad';
  }

  function renderGuide() {
    const listEl = $('channels');
    if (!listEl) return;
    const ch = currentChannel();
    const list = filteredChannels().slice(0, 20); // owner 2026-12-15: up to 20 suggestions, the list scrolls

    listEl.innerHTML = '';
    for (const item of list) {
      const isActive = item.id === ch.id;
      const degraded = isDegraded(item.id);
      const btn = document.createElement('button');
      btn.className = `ch${isActive ? ' on' : ''}`;
      btn.type = 'button';

      const statusTag = degraded
        ? `<span class="tag warn">${os.t('สัญญาณไม่ดี', 'Weak signal')}</span>`
        : (isActive ? '<span class="tag live">LIVE</span>' : '');

      btn.innerHTML = `
        <span class="ch-num">${item.num}</span>
        ${badgeHtml('ch-logo', item.name, item.badge, item.color)}
        <span style="min-width:0"><div class="ch-name"></div><div class="ch-prog"></div></span>
        ${statusTag}
      `;
      btn.querySelector('.ch-name').textContent = item.name;
      btn.querySelector('.ch-prog').textContent = item.program;
      btn.addEventListener('click', () => selectChannelById(item.id, { play: true }));
      listEl.appendChild(btn);
    }

    if ($('tv-now-ch')) $('tv-now-ch').textContent = `${ch.num} · ${ch.name}`;
    if ($('tv-now-prog')) $('tv-now-prog').textContent = ch.program;
  }

  function stopStream() {
    setTvLoading(false);
    if (jsmpegSession) {
      jsmpegSession.destroy();
      jsmpegSession = null;
      os.bus.emit('media:state', { source: 'tv', playing: false });
    }
    if (tvRenderer) { tvRenderer.stop(); }
    if (hls) {
      hls.destroy();
      hls = null;
    }
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
  }

  function showNoSignal(ch) {
    os.markTvChannelHealth(ch.id, 'bad');
    stateEl?.classList.remove('hidden');
    if ($('tv-state-title')) {
      $('tv-state-title').textContent = os.t(`${ch.name} ยังไม่ส่งสัญญาณมา`, `${ch.name} isn't sending a signal yet`);
    }
    renderGuide();
  }

  function playStream(ch, { useProxy = false } = {}) {
    if (!ch || !videoEl) return;
    if (!ch.url) {
      stopStream();
      showNoSignal(ch);
      return;
    }
    os.pauseMusic();
    os.bus.emit('media:stopVideo'); // pauses the YouTube player; this page's own stream restarts just below
    os.state.activeMediaSource = 'tv';
    os.state.nowTv = ch;
    os.bus.emit('tv:playing', ch);
    stateEl?.classList.add('hidden');
    stopStream();

    const renderMode = os.state.settings?.renderMode || 'auto';
    if (renderMode === 'jsmpeg' && tvCanvasEl) {
      tvCanvasEl.classList.remove('hidden');
      videoEl.classList.add('hidden');
      const tvQ = Number(os.state.settings?.jsmpegQuality) || 480;
      tvCanvasEl = $('tv-canvas') || tvCanvasEl;
      jsmpegSession = new JsmpegStreamSession(tvCanvasEl, {
        type: 'tv',
        target: ch.url,
        onCanvasReplaced: (fresh) => { tvCanvasEl = fresh; },
        quality: tvQ,
        volume: os.state.volume / 100,
        muted: os.state.muted,
        onLoading: () => setTvLoading(true, os.t('กำลังเชื่อมต่อภาพ...', 'Connecting video...')),
        onReady: () => {
          setTvLoading(false);
          os.markTvChannelHealth(ch.id, 'ok');
        },
        onStateChange: (playing) => {
          os.bus.emit('media:state', { source: 'tv', playing: Boolean(playing) });
        },
        onError: () => {
          setTvLoading(false);
          os.bus.emit('media:state', { source: 'tv', playing: false });
          showNoSignal(ch);
        }
      });
      jsmpegSession.start();
      return;
    }
    tvCanvasEl?.classList.add('hidden');
    videoEl.classList.remove('hidden');

    const shouldProxy = Boolean(useProxy || os.state.settings.useCorsProxy);
    if (shouldProxy) triedProxy = true;
    const streamUrl = shouldProxy ? `/api/proxy?url=${encodeURIComponent(ch.url)}` : ch.url;

    videoEl.volume = os.state.volume / 100;
    videoEl.muted = os.state.muted;
    trackUsage('play_tv', 'tv', { id: ch.id, name: ch.name, proxy: shouldProxy });

    if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 30 });
      hls.loadSource(streamUrl);
      hls.attachMedia(videoEl);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        os.markTvChannelHealth(ch.id, 'ok');
        videoEl.play().catch(() => {});
      });
      hls.on(window.Hls.Events.ERROR, (_ev, data) => {
        if (!data?.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && !triedProxy) {
          triedProxy = true;
          playStream(ch, { useProxy: true });
          return;
        }
        reportClientError('tv_hls_error', 'tv', { channel: ch.name, type: data.type, details: data.details });
        showNoSignal(ch);
      });
    } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = streamUrl;
      videoEl.play().catch(() => {});
    }
  }

  function selectChannelById(id, { play = true } = {}) {
    const idx = PHASE1_TV_CHANNELS.findIndex((c) => c.id === id);
    if (idx === -1) return;
    activeIdx = idx;
    triedProxy = false;
    renderGuide();
    if (play && os.state.activeView === 'tv') playStream(PHASE1_TV_CHANNELS[idx]);
  }

  function stepChannel(delta) {
    activeIdx = (activeIdx + delta + PHASE1_TV_CHANNELS.length) % PHASE1_TV_CHANNELS.length;
    triedProxy = false;
    renderGuide();
    playStream(currentChannel());
  }

  document.querySelectorAll('#tv-cats .tv-cat').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeCat = tab.dataset.tvcat || 'all';
      document.querySelectorAll('#tv-cats .tv-cat').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      renderGuide();
    });
  });

  $('btn-tv-prev')?.addEventListener('click', () => stepChannel(-1));
  $('btn-tv-next')?.addEventListener('click', () => stepChannel(1));
  $('btn-tv-fs')?.addEventListener('click', () => stageEl?.requestFullscreen?.().catch(() => {}));
  $('btn-tv-proxy-retry')?.addEventListener('click', () => {
    showToast(os.t('กำลังเชื่อมต่อผ่านเซิร์ฟเวอร์สำรอง...', 'Connecting via backup proxy...'));
    playStream(currentChannel(), { useProxy: true });
  });

  const openBrokenChannelReport = () => {
    const ch = currentChannel();
    os.openView('settings', {
      pane: 'report',
      category: 'tv_error',
      prefill: `${ch.name} (${ch.num}): `
    });
  };
  $('btn-tv-report')?.addEventListener('click', openBrokenChannelReport);
  $('btn-tv-state-report')?.addEventListener('click', openBrokenChannelReport);

  os.bus.on('tv:select', (id) => selectChannelById(id, { play: true }));
  os.bus.on('tv:health', renderGuide);
  os.bus.on('media:stopVideo', stopStream);
  os.bus.on('media:stopTv', stopStream);
  os.bus.on('media:toggle', (source) => {
    if (source !== 'tv') return;
    if (jsmpegSession) {
      jsmpegSession.isPaused() ? jsmpegSession.play() : jsmpegSession.pause();
      return;
    }
    videoEl.paused ? videoEl.play().catch(() => {}) : videoEl.pause();
  });
  os.bus.on('audio:volume', ({ volume, muted }) => {
    if (jsmpegSession) {
      jsmpegSession.setVolume(volume / 100);
      jsmpegSession.setMuted(muted);
    }
  });
  videoEl?.addEventListener('play', () => {
      const mode = os.state.settings?.renderMode || 'auto';
      if (tvCanvasEl && mode !== 'auto') {
        tvCanvasEl.classList.remove('hidden');
        ensureTvRenderer()?.start();
      } else if (tvCanvasEl) {
        tvCanvasEl.classList.add('hidden');
        tvRenderer?.stop();
      }
      os.bus.emit('media:state', { source: 'tv', playing: true });
    });
  videoEl?.addEventListener('pause', () => { tvRenderer?.stop(); os.bus.emit('media:state', { source: 'tv', playing: false }); });
  // owner 2026-12-15: the channel keeps playing when you leave this page; coming back must not restart it
  os.bus.on('view:changed', ({ view }) => {
    if (view !== 'tv') return;
    renderGuide();
    const jsmpegPlaying = Boolean(jsmpegSession && !jsmpegSession.isPaused());
    const nativePlaying = Boolean(videoEl && !videoEl.paused);
    const isOnAir = os.state.activeMediaSource === 'tv' && os.state.nowTv?.id === currentChannel().id && (jsmpegPlaying || nativePlaying);
    if (!isOnAir) playStream(currentChannel());
  });
  os.bus.on('settings:changed', () => {
    const mode = os.state.settings?.renderMode || 'auto';
    if (os.state.activeView === 'tv') {
      const usingJsmpeg = Boolean(jsmpegSession);
      if ((mode === 'jsmpeg' && !usingJsmpeg) || (mode !== 'jsmpeg' && usingJsmpeg)) {
        playStream(currentChannel());
        return;
      }
      if (usingJsmpeg && os.state.settings?.jsmpegQuality) {
        jsmpegSession.setQuality(os.state.settings.jsmpegQuality);
      }
    }
  });
  os.bus.on('lang:changed', renderGuide);

  renderGuide();
  return { selectChannelById, stepChannel, renderGuide };
}
