// Layer 2: BlipPlay Car HUD Player Controller (#v-player)
// Implements Phase 1 tasks #3, #4, #5, #6:
// - Real YouTube IFrame API (controls=0) + HTML5/HLS fallback
// - 3-second HUD auto-hide while playing, center 40%x50% play/pause tap, outer edge HUD toggle
// - Tap layer covers the whole YouTube video: taps never reach YouTube's own controls (owner 2026-12-18)
// - Custom seek drag slider, Speed menu (0.75x-2x), Quality menu (HLS levels / YouTube auto note)
// - Clickable underlined channel name -> YouTube search + real view count & published date + Pin Channel toggle
// - Hold-to-edit (550ms) Queue Rail persisted to localStorage + auto-play next switch
import { createHoldEdit } from '../os/edit-mode.js';
import { attachDragSlider } from '../os/kernel.js';
import { formatRelativeDate, formatViewCount } from '../youtube-api.js';
import { STARTER_VIDEOS, makeThumbFallback } from '../apps/phase1-data.js';
import { $, showToast } from '../os/ui.js';
import { logoFor } from '../apps/logos.js';
import { reportClientError, trackUsage } from '../os/telemetry.js';
import { AdaptiveVideoRenderer } from './video-renderer.js';
import { JsmpegStreamSession } from './jsmpeg-client.js?v=2.2.13';

const YT_IFRAME_API = 'https://www.youtube.com/iframe_api';
let ytApiPromise = null;

function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = YT_IFRAME_API;
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API failed'));
      };
      document.head.appendChild(script);
    });
  }
  return ytApiPromise;
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

function parseDurationSec(str) {
  if (typeof str === 'number' && Number.isFinite(str)) return str;
  if (typeof str !== 'string' || !str.includes(':')) return 0;
  const parts = str.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function createHudController(os) {
  const stageEl = $('player-stage');
  const ytHost = $('yt-host');
  const videoEl = $('player-video');
  let canvasEl = $('player-canvas');
  let videoRenderer = null;
  let jsmpegSession = null;

  function ensureVideoRenderer() {
    if (!canvasEl || !videoEl) return null;
    const mode = os.state.settings?.renderMode || 'auto';
    if (!videoRenderer) {
      videoRenderer = new AdaptiveVideoRenderer(videoEl, canvasEl, {
        mode,
        onTierChange: (tier) => {
          if (tier === 'fallback-native') {
            canvasEl.classList.add('hidden');
            videoEl.classList.remove('hidden');
            videoEl.style.position = '';
            videoEl.style.left = '';
          }
        }
      });
    } else if (videoRenderer.preferredMode !== mode) {
      videoRenderer.initContext(mode);
    }
    return videoRenderer;
  }
  const posterEl = $('player-poster');
  const stateEl = $('player-state');
  let playerLoaderEl = null;
  let freezeEl = null;
  function showFreezeFrame(dataUrl) {
    if (!stageEl || !dataUrl) return;
    if (!freezeEl) {
      freezeEl = document.createElement('img');
      freezeEl.className = 'stage-freeze hidden';
      freezeEl.alt = '';
      stageEl.appendChild(freezeEl);
    }
    freezeEl.src = dataUrl;
    freezeEl.classList.remove('hidden');
  }
  function clearFreezeFrame() {
    if (freezeEl) {
      freezeEl.classList.add('hidden');
      freezeEl.removeAttribute('src');
    }
  }
  function setPlayerLoading(show, text = os.t('กำลังโหลดวิดีโอ...', 'Loading video...')) {
    if (!stageEl) return;
    if (!playerLoaderEl) {
      playerLoaderEl = document.createElement('div');
      playerLoaderEl.className = 'bp-loader hidden';
      playerLoaderEl.innerHTML = '<div class="bp-spinner"></div><span class="bp-loader-txt"></span>';
      stageEl.appendChild(playerLoaderEl);
    }
    const txt = playerLoaderEl.querySelector('.bp-loader-txt');
    if (txt) txt.textContent = text;
    playerLoaderEl.classList.toggle('hidden', !show);
    stageEl.classList.toggle('is-loading', Boolean(show));
  }
  const qEl = $('queue');
  const qRail = $('queue-rail');

  let currentVideo = os.state.nowHero?.video || STARTER_VIDEOS[0];
  let playedHistory = [];
  let ytPlayer = null;
  let ytReady = false;
  let ytToken = 0;
  let isPlaying = false;
  let playbackRate = 1;
  let jsmpegQuality = Number(os.state.settings?.jsmpegQuality) || 480;
  let jsmpegActualQuality = 0;
  let jsmpegSourceRes = '';
  let jsmpegAvailableQualities = [360, 480, 720, 1080];
  let lastPrewarmKey = '';

  function prewarmNextInQueue() {
    if (os.state.settings?.renderMode !== 'jsmpeg') return;
    const next = os.state.queue?.[0];
    if (!next?.id) return;
    const key = `${next.id}:${jsmpegQuality}`;
    if (lastPrewarmKey === key) return;
    lastPrewarmKey = key;
    fetch('/api/stream/prewarm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: next.id, q: jsmpegQuality })
    }).catch(() => {});
  }
  let hudTimer = null;
  let tickTimer = null;
  let activeMode = 'youtube'; // 'youtube' | 'video'

  // ---------- Unified Engine Facade ----------
  const E = {
    paused: () => {
      if (activeMode === 'jsmpeg' && jsmpegSession) return jsmpegSession.isPaused();
      if (activeMode === 'youtube') {
        try { return !(ytReady && ytPlayer?.getPlayerState?.() === 1); } catch { return !isPlaying; }
      }
      return videoEl ? videoEl.paused : true;
    },
    play: () => {
      if (activeMode === 'jsmpeg' && jsmpegSession) jsmpegSession.play();
      else if (activeMode === 'youtube' && ytReady) ytPlayer?.playVideo?.();
      else if (activeMode === 'video' && videoEl) { videoEl.play().catch(() => {}); ensureVideoRenderer()?.start(); }
      isPlaying = true;
    },
    pause: () => {
      const curSec = Math.floor(E.time());
      if (activeMode === 'jsmpeg' && jsmpegSession) jsmpegSession.pause();
      else if (activeMode === 'youtube' && ytReady) ytPlayer?.pauseVideo?.();
      else if (activeMode === 'video' && videoEl) { videoEl.pause(); videoRenderer?.stop(); }
      isPlaying = false;
      if (currentVideo && curSec > 0) persistPlaybackPosition({ force: true, overrideSec: curSec });
    },
    time: () => {
      if (activeMode === 'jsmpeg' && jsmpegSession) return jsmpegSession.getTime();
      if (activeMode === 'youtube' && ytReady) {
        try { return Number(ytPlayer?.getCurrentTime?.() || 0); } catch { return 0; }
      }
      return Number(videoEl?.currentTime || 0);
    },
    dur: () => {
      const fallbackDur = Number(currentVideo?.durationSec) || parseDurationSec(currentVideo?.duration) || 0;
      if (activeMode === 'youtube' && ytReady) {
        try { return Number(ytPlayer?.getDuration?.() || fallbackDur); } catch { return fallbackDur; }
      }
      if (activeMode === 'jsmpeg') {
        return fallbackDur;
      }
      const vDur = Number(videoEl?.duration);
      return Number.isFinite(vDur) && vDur > 0 ? vDur : fallbackDur;
    },
    seek: (t) => {
      const clamped = Math.max(0, Math.min(t, E.dur() || t));
      if (activeMode === 'jsmpeg' && jsmpegSession) { jsmpegSession.seek(clamped); return; }
      if (activeMode === 'youtube' && ytReady) ytPlayer?.seekTo?.(clamped, true);
      else if (activeMode === 'video' && videoEl) videoEl.currentTime = clamped;
    },
    setRate: (r) => {
      playbackRate = r;
      if (jsmpegSession) { jsmpegSession.setRate(r); return; }
      if (activeMode === 'youtube' && ytReady) ytPlayer?.setPlaybackRate?.(r);
      else if (activeMode === 'video' && videoEl) videoEl.playbackRate = r;
    },
    setVolume: (v) => {
      if (jsmpegSession) { jsmpegSession.setVolume(v / 100); return; }
      if (activeMode === 'youtube' && ytReady) ytPlayer?.setVolume?.(v);
      else if (activeMode === 'video' && videoEl) videoEl.volume = v / 100;
    },
    setMuted: (m) => {
      if (jsmpegSession) { jsmpegSession.setMuted(m); return; }
      if (activeMode === 'youtube' && ytReady) m ? ytPlayer?.mute?.() : ytPlayer?.unMute?.();
      else if (activeMode === 'video' && videoEl) videoEl.muted = m;
    }
  };

  os.registerEngine({ setVolume: E.setVolume, setMuted: E.setMuted, pause: E.pause });

  function isRepeatOn() {
    return $('pv-repeat')?.getAttribute('aria-pressed') === 'true';
  }
  function isAutoplayOn() {
    return $('sw-autoplay')?.getAttribute('aria-checked') === 'true';
  }
  function paintPlaybackToggles() {
    const rep = Boolean(os.state.settings?.playerRepeat);
    const auto = os.state.settings?.playerAutoplay !== false;
    const repBtn = $('pv-repeat');
    if (repBtn) {
      repBtn.setAttribute('aria-pressed', String(rep));
      repBtn.title = rep
        ? os.t('กำลังเล่นวนซ้ำคลิปนี้ (แตะเพื่อปิด)', 'Repeating this clip (tap to turn off)')
        : os.t('เล่นวนซ้ำคลิปนี้', 'Repeat this clip');
    }
    const autoBtn = $('sw-autoplay');
    if (autoBtn) {
      autoBtn.setAttribute('aria-checked', String(auto));
      autoBtn.title = auto
        ? os.t('เล่นต่ออัตโนมัติ: เปิด', 'Auto-play next: On')
        : os.t('เล่นต่ออัตโนมัติ: ปิด', 'Auto-play next: Off');
    }
    const lbl = $('sw-autoplay-lbl');
    if (lbl) lbl.textContent = os.t('อัตโนมัติ', 'Auto');
  }
  function handleClipEnded() {
    if (isRepeatOn()) {
      if (activeMode === 'jsmpeg' && jsmpegSession) {
        jsmpegSession.endedSignaled = false;
        jsmpegSession.paused = false;
        jsmpegSession.startOffset = 0;
        jsmpegSession.start({ freezeCurrent: false });
        return;
      }
      if (activeMode === 'youtube' && ytReady && ytPlayer) {
        ytPlayer.seekTo?.(0, true);
        ytPlayer.playVideo?.();
        return;
      }
      if (activeMode === 'video' && videoEl) {
        videoEl.currentTime = 0;
        videoEl.play().catch(() => {});
        return;
      }
    }
    if (isAutoplayOn() && os.state.queue.length) nextClip();
  }

  videoEl?.addEventListener('ended', handleClipEnded);
  function closePopovers() {
    $('speed-menu').hidden = true;
    $('quality-menu').hidden = true;
  }

  function hudShow() {
    stageEl?.classList.remove('hud-off');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(hudAutoHide, 3000);
  }

  function hudAutoHide() {
    const menuOpen = !$('speed-menu').hidden || !$('quality-menu').hidden;
    if (E.paused() || menuOpen || os.state.activeView !== 'player') {
      hudTimer = setTimeout(hudAutoHide, 3000);
      return;
    }
    stageEl?.classList.add('hud-off');
  }

  // Looked up once: paintTime runs every 500 ms on the player page, and car browsers are slow
  const trackEl = $('pv-track');
  const trackFill = trackEl?.querySelector('i');
  const trackKnob = trackEl?.querySelector('b');
  const timeEl = $('pv-time');
  const playIconUse = document.querySelector('#hud-play use');
  let paintedTime = { pct: -1, text: '', icon: '' };

  let lastSavedHeroSec = -1;

  function persistPlaybackPosition({ force = false, overrideSec = null } = {}) {
    if (!currentVideo) return;
    const dur = E.dur();
    const cur = overrideSec !== null ? overrideSec : E.time();
    if (!Number.isFinite(cur) || cur <= 0) return;
    const sec = Math.floor(cur);
    if (!force && Math.abs(sec - lastSavedHeroSec) < 5) return;
    lastSavedHeroSec = sec;
    const nextHero = {
      ...(os.state.nowHero || {}),
      app: 'player',
      video: currentVideo,
      positionSec: sec
    };
    if (dur > 0) {
      nextHero.progressPct = Math.round(Math.min(100, (cur / dur) * 100));
      nextHero.remainingText = fmtTime(Math.max(0, dur - cur));
    }
    os.setNowHero(nextHero);
  }

  function paintTime() {
    const cur = E.time();
    const dur = E.dur();
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    const text = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    const icon = E.paused() ? '#i-play' : '#i-pause';
    // Write to the page only what changed, so a paused clip costs no layout work
    if (pct !== paintedTime.pct) {
      if (trackFill) trackFill.style.width = `${pct}%`;
      if (trackKnob) trackKnob.style.left = `${pct}%`;
      trackEl?.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
    if (text !== paintedTime.text && timeEl) timeEl.textContent = text;
    if (icon !== paintedTime.icon) playIconUse?.setAttribute('href', icon);
    paintedTime = { pct, text, icon };

    if (dur > 0 && currentVideo) {
      const rem = Math.max(0, dur - cur);
      os.state.nowHero.progressPct = Math.round(pct);
      os.state.nowHero.remainingText = fmtTime(rem);
      os.state.nowHero.positionSec = Math.floor(cur);
      persistPlaybackPosition();
    }
  }

  function showStageState(title, detail, externalUrl, { showAutoFallback = false } = {}) {
    if (!stateEl) return;
    stateEl.classList.remove('hidden');
    stateEl.querySelector('[data-state-title]').textContent = title;
    stateEl.querySelector('[data-state-desc]').textContent = detail;
    const openBtn = stateEl.querySelector('[data-state-open]');
    const retryBtn = stateEl.querySelector('[data-state-retry]');
    const autoBtn = stateEl.querySelector('[data-state-auto]');
    if (openBtn) {
      openBtn.classList.toggle('hidden', !externalUrl);
      openBtn.onclick = () => window.open(externalUrl, '_blank', 'noopener');
    }
    if (retryBtn) {
      retryBtn.classList.remove('hidden');
      retryBtn.onclick = () => loadVideo(currentVideo, { autoplay: true });
    }
    if (autoBtn) {
      const showAuto = Boolean(showAutoFallback && (os.state.settings?.renderMode || 'auto') === 'jsmpeg');
      autoBtn.classList.toggle('hidden', !showAuto);
      const autoLbl = autoBtn.querySelector('span');
      if (autoLbl) autoLbl.textContent = os.t('สลับเป็นโหมดอัตโนมัติ', 'Switch to Auto mode');
      autoBtn.onclick = () => {
        hideStageState();
        os.applySettings({ renderMode: 'auto' });
        os.bus.emit('settings:changed');
        showToast(os.t('สลับเป็นโหมดอัตโนมัติแล้ว', 'Switched to Auto mode'));
      };
    }
  }

  function hideStageState() {
    stateEl?.classList.add('hidden');
  }

  // ---------- Info Bar (Channel Link + Real Views/Date + Pin Channel) ----------
  function paintPinButton() {
    const btn = $('pin-btn');
    if (!btn || !currentVideo) return;
    const ch = currentVideo.channelTitle || 'YouTube';
    const isPinned = os.state.pins.some((p) => p.name.toLowerCase() === ch.toLowerCase());
    btn.setAttribute('aria-pressed', String(isPinned));
    const span = btn.querySelector('span');
    if (span) span.textContent = isPinned ? os.t('ปักหมุดแล้ว', 'Pinned') : os.t('ปักหมุดช่อง', 'Pin channel');
  }

  function paintVideoInfo(video) {
    if (!video) return;
    const lang = os.getLang();
    if ($('pv-title')) $('pv-title').textContent = video.title || '';

    const av = $('pinfo-av');
    if (av) {
      const badge = video.channelBadge || (video.channelTitle || 'YT').replace(/[^A-Za-z0-9ก-๙]/g, '').slice(0, 2).toUpperCase() || 'YT';
      const logo = logoFor(video.channelTitle);
      av.classList.toggle('img', Boolean(logo));
      if (logo) {
        av.innerHTML = `<img class="logo-img" src="${logo}" alt="">`;
        av.style.background = '';
      } else {
        av.textContent = badge;
        av.style.background = video.channelColor || '#B91C1C';
      }
    }

    const sub = $('pv-sub');
    if (sub) {
      sub.innerHTML = '';
      const chBtn = document.createElement('button');
      chBtn.className = 'ch-link';
      chBtn.type = 'button';
      chBtn.title = os.t('ค้นหาคลิปจากช่องนี้', "Search this channel's clips");
      chBtn.textContent = video.channelTitle || 'YouTube';
      chBtn.onclick = () => {
        os.bus.emit('search:open', { query: `ช่อง ${chBtn.textContent}`, scope: 'yt' });
      };
      sub.appendChild(chBtn);

      const parts = [];
      const views = formatViewCount(video.viewCount, lang);
      const rel = formatRelativeDate(video.publishedAt, lang);
      if (views) parts.push(views);
      if (rel) parts.push(rel);
      if (parts.length) {
        const dot = document.createElement('span');
        dot.textContent = '·';
        const meta = document.createElement('span');
        meta.textContent = parts.join(' · ');
        sub.append(dot, meta);
      }
    }

    if (posterEl) {
      posterEl.src = video.thumb || makeThumbFallback(video.channelColor || '#1F2229', video.channelTitle);
      posterEl.onerror = () => {
        posterEl.src = makeThumbFallback(video.channelColor || '#1F2229', video.channelTitle);
      };
    }
    paintPinButton();
  }

  // ---------- Load Video into YouTube IFrame API ----------
  function loadVideo(video, { autoplay = true, takeOver = true, startSec = 0 } = {}) {
    if (!video || !video.id) return;
    const initialSec = Math.max(0, Math.floor(Number(startSec) || 0));
    if (takeOver) { // owner 2026-12-15: only a new play stops the other media; just opening the page must not
      os.pauseMusic();
      os.bus.emit('media:stopTv');
      os.state.activeMediaSource = 'player';
    }
    currentVideo = video;
    activeMode = 'youtube';
    stageEl?.classList.add('yt');
    hideStageState();
    paintVideoInfo(video);
    lastSavedHeroSec = initialSec;
    os.setNowHero({ app: 'player', video, progressPct: initialSec > 0 ? (os.state.nowHero?.progressPct || 0) : 0, remainingText: video.duration || '', positionSec: initialSec });
    if ($('pv-src')) $('pv-src').textContent = 'YouTube';
    trackUsage('play_video', 'player', { id: video.id, channel: video.channelTitle });

    const token = ++ytToken;
    if (jsmpegSession) { jsmpegSession.destroy(); jsmpegSession = null; }
    videoRenderer?.stop();

    if (os.state.settings?.renderMode === 'jsmpeg' && canvasEl) {
      activeMode = 'jsmpeg';
      ytHost?.classList.add('hidden');
      videoEl?.classList.add('hidden');
      posterEl?.classList.remove('hidden');
      canvasEl.classList.remove('hidden');
      clearFreezeFrame();
      jsmpegActualQuality = 0;
      jsmpegSourceRes = '';
      jsmpegAvailableQualities = [360, 480, 720, 1080];
      if ($('pv-quality-val')) $('pv-quality-val').textContent = `${jsmpegQuality}p`;
      canvasEl = $('player-canvas') || canvasEl;
      jsmpegSession = new JsmpegStreamSession(canvasEl, {
        type: 'yt',
        target: video.id,
        startSec: initialSec,
        durationSec: E.dur(),
        onCanvasReplaced: (fresh) => { canvasEl = fresh; },
        quality: jsmpegQuality,
        rate: playbackRate,
        volume: os.state.volume / 100,
        muted: os.state.muted,
        onFreeze: (dataUrl) => {
          showFreezeFrame(dataUrl);
        },
        onLoading: ({ isFreeze } = {}) => {
          if (isFreeze) {
            posterEl?.classList.add('hidden');
          } else {
            clearFreezeFrame();
            posterEl?.classList.remove('hidden');
          }
          setPlayerLoading(true, isFreeze ? os.t('กำลังปรับสตรีม...', 'Updating stream...') : os.t('กำลังโหลดวิดีโอ...', 'Loading video...'));
        },
        onMeta: ({ durationSec, actualQuality, sourceWidth, sourceHeight, availableQualities } = {}) => {
          if (durationSec > 0 && currentVideo && currentVideo.durationSec !== durationSec) {
            currentVideo.durationSec = durationSec;
            currentVideo.duration = fmtTime(durationSec);
            paintTime();
          }
          if (actualQuality > 0) {
            jsmpegActualQuality = actualQuality;
            jsmpegSourceRes = sourceWidth && sourceHeight ? `${sourceWidth}×${sourceHeight}` : '';
            if ($('pv-quality-val')) {
              $('pv-quality-val').textContent = actualQuality < jsmpegQuality
                ? `${jsmpegQuality}p (${actualQuality}p)`
                : `${actualQuality}p`;
            }
          }
          if (Array.isArray(availableQualities) && availableQualities.length) {
            jsmpegAvailableQualities = availableQualities;
          }
        },
        onReady: () => {
          clearFreezeFrame();
          posterEl?.classList.add('hidden');
          setPlayerLoading(false);
          isPlaying = true;
          paintTime();
          hudShow();
          prewarmNextInQueue();
        },
        onEnded: () => {
          clearFreezeFrame();
          setPlayerLoading(false);
          isPlaying = false;
          os.bus.emit('media:state', { source: 'player', playing: false });
          paintTime();
          handleClipEnded();
        },
        onStateChange: (playing) => {
          isPlaying = Boolean(playing);
          if (!isPlaying && !jsmpegSession?.pendingSeek) {
            setPlayerLoading(false);
          }
          os.bus.emit('media:state', { source: 'player', playing: isPlaying });
          paintTime();
        },
        onError: (err) => {
          clearFreezeFrame();
          setPlayerLoading(false);
          isPlaying = false;
          os.bus.emit('media:state', { source: 'player', playing: false });
          const reason = err?.message
            ? `${err.message}`
            : os.t('ตรวจสอบว่าเซิร์ฟเวอร์มี ffmpeg และติดตั้ง youtubei.js แล้ว หรือสลับกลับไปโหมดอัตโนมัติ', 'Check that ffmpeg & youtubei.js are installed on the server, or switch back to Auto mode');
          showStageState(
            os.t('ไม่สามารถเปิดสตรีม JSMpeg ได้', 'Could not start JSMpeg stream'),
            reason,
            `https://www.youtube.com/watch?v=${video.id}`,
            { showAutoFallback: true }
          );
        }
      });
      jsmpegSession.setVideoVisible(os.state.activeView === 'player' && !document.hidden);
      jsmpegSession.start();
      paintTime();
      return;
    }

    clearFreezeFrame();
    if ($('pv-quality-val')) $('pv-quality-val').textContent = os.t('อัตโนมัติ', 'Auto');
    canvasEl?.classList.add('hidden');
    videoEl?.classList.add('hidden');
    posterEl?.classList.remove('hidden');
    ytHost?.classList.remove('hidden');
    if (autoplay) setPlayerLoading(true, os.t('กำลังโหลดวิดีโอ...', 'Loading video...'));

    // If existing YouTube player is ready, reuse loadVideoById seamlessly!
    if (ytReady && ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
      try {
        if (autoplay) ytPlayer.loadVideoById({ videoId: video.id, startSeconds: initialSec });
        else ytPlayer.cueVideoById({ videoId: video.id, startSeconds: initialSec });
        hudShow();
        return;
      } catch {
        // Recreate below
      }
    }

    if (ytHost) {
      ytHost.innerHTML = '<div id="yt-player-mount"></div>';
    }
    ytReady = false;

    loadYouTubeApi()
      .then((YT) => {
        if (token !== ytToken) return;
        ytPlayer = new YT.Player('yt-player-mount', {
          videoId: video.id,
          playerVars: {
            controls: 0,
            rel: 0,
            playsinline: 1,
            iv_load_policy: 3,
            modestbranding: 1,
            autoplay: autoplay ? 1 : 0,
            ...(initialSec > 0 ? { start: initialSec } : {}),
            origin: window.location.origin
          },
          events: {
            onReady: (e) => {
              if (token !== ytToken) return;
              ytReady = true;
              try {
                e.target.setVolume(os.state.volume);
                if (os.state.muted) e.target.mute();
                if (playbackRate !== 1) e.target.setPlaybackRate(playbackRate);
              } catch { /* ignore */ }
              paintTime();
              hudShow();
            },
            onStateChange: (e) => {
              if (token !== ytToken) return;
              if (e.data === 1) {
                setPlayerLoading(false);
                isPlaying = true;
                posterEl?.classList.add('hidden');
                hudShow();
              } else if (e.data === 3) {
                setPlayerLoading(true, os.t('กำลังบัฟเฟอร์...', 'Buffering...'));
              } else if (e.data === 2) {
                setPlayerLoading(false);
                isPlaying = false;
                stageEl?.classList.remove('hud-off');
              } else if (e.data === 0) {
                isPlaying = false;
                handleClipEnded();
              }
              os.bus.emit('media:state', { source: 'player', playing: e.data === 1 || e.data === 3 }); // 3 = buffering: keep the pause icon steady
              paintTime();
            },
            onError: (e) => {
              if (token !== ytToken) return;
              setPlayerLoading(false);
              reportClientError(`yt_error_${e.data}`, 'player', { videoId: video.id, code: e.data });
              if (e.data === 101 || e.data === 150) {
                showStageState(
                  os.t('เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube', 'Owner disabled embedding for this clip'),
                  os.t('กดเปิดในแท็บใหม่ หรือเลือกคลิปถัดไปในคิว', 'Open in a new tab or pick the next clip in queue'),
                  `https://www.youtube.com/watch?v=${video.id}`
                );
              }
            }
          }
        });
      })
      .catch(() => {
        // Offline / iframe API blocked — keep poster + HUD usable gracefully
        ytReady = false;
      });
  }

  // ---------- Queue Management + Hold-to-Edit (550ms) ----------
  const qEdit = createHoldEdit(qRail, '.q-item', {
    onChange: () => paintQueueLabel(),
    onReorder: () => syncQueueOrderFromDom()
  });

  function paintQueueLabel() {
    const n = os.state.queue.length;
    const label = $('q-label');
    if (!label) return;
    if (!n) {
      label.textContent = os.t('ถัดไป', 'Next');
    } else if (qRail?.classList.contains('editing')) {
      label.textContent = os.t(
        `${n} คลิป · ลากเพื่อสลับ แตะ × เพื่อเอาออก`,
        `${n} clips · Drag to reorder, tap × to remove`
      );
    } else {
      label.textContent = os.t(
        `ถัดไป ${n} คลิป · แตะเพื่อเล่นเลย`,
        `Next ${n} clips · Tap to play now`
      );
    }
  }

  function syncQueueOrderFromDom() {
    const ids = [...qEl.querySelectorAll('.q-item')].map((el) => el.dataset.vid);
    const byId = new Map(os.state.queue.map((v) => [v.id, v]));
    const reordered = ids.map((id) => byId.get(id)).filter(Boolean);
    os.setQueue(reordered);
  }

  function renderQueue() {
    if (!qEl) return;
    const list = os.state.queue; // owner 2026-12-18: the whole queue shows and the rail scrolls by finger (was 5, no scroll)
    if (!list.length) {
      qEl.innerHTML = `<div class="q-empty">${os.t('คิวว่าง กด "ต่อคิว" จากหน้าค้นหาหรือหน้า YouTube', 'Queue is empty. Tap "Add to queue" from Search or YouTube')}</div>`;
      paintQueueLabel();
      return;
    }

    qEl.innerHTML = '';
    for (const v of list) {
      const item = document.createElement('div');
      item.className = 'q-item';
      item.dataset.vid = v.id;
      const thumbUrl = v.thumb || makeThumbFallback(v.channelColor || '#1F2229', v.channelTitle);
      item.innerHTML = `
        <span class="q-grip" title="${os.t('ลากเพื่อสลับลำดับ', 'Drag to reorder')}"><svg class="ic sm"><use href="#i-grip"/></svg></span>
        <span class="q-thumb"><img class="ph" src="${thumbUrl}" alt=""><span class="dur">${v.duration || ''}</span></span>
        <span class="q-text"><div class="q-title"></div><div class="q-sub"></div></span>
        <button class="q-del" type="button" title="${os.t('เอาออกจากคิว', 'Remove from queue')}" aria-label="${os.t('เอาออกจากคิว', 'Remove from queue')}"><svg class="ic sm"><use href="#i-close"/></svg></button>
      `;
      item.querySelector('.q-title').textContent = v.title;
      item.querySelector('.q-sub').textContent = v.channelTitle || 'YouTube';
      const img = item.querySelector('img');
      img.onerror = () => { img.src = makeThumbFallback(v.channelColor || '#1F2229', v.channelTitle); };

      item.addEventListener('click', () => {
        if (qEdit.isEditing()) return;
        playFromQueue(v.id);
      });
      item.querySelector('.q-del').addEventListener('click', (e) => {
        e.stopPropagation();
        os.setQueue(os.state.queue.filter((x) => x.id !== v.id));
        qEdit.bump();
      });
      qEl.appendChild(item);
    }
    paintQueueLabel();
  }

  function playFromQueue(videoId) {
    const idx = os.state.queue.findIndex((x) => x.id === videoId);
    if (idx === -1) return;
    const picked = os.state.queue[idx];
    if (currentVideo) playedHistory = [...playedHistory.slice(-49), currentVideo]; // keep the last 50 for "previous clip"
    const remaining = os.state.queue.filter((x) => x.id !== videoId);
    os.setQueue(remaining);
    loadVideo(picked, { autoplay: true });
  }

  function nextClip() {
    if (!os.state.queue.length) {
      showToast(os.t('ไม่มีคลิปถัดไปในคิว', 'No more clips in queue'));
      return;
    }
    playFromQueue(os.state.queue[0].id);
  }

  function prevClip() {
    if (!playedHistory.length) {
      E.seek(0);
      paintTime();
      return;
    }
    const prev = playedHistory.pop();
    if (currentVideo) os.setQueue([currentVideo, ...os.state.queue]);
    loadVideo(prev, { autoplay: true });
  }

  // ---------- Popovers: Quality & Speed ----------
  function paintQualityMenu() {
    const menu = $('quality-menu');
    if (!menu) return;
    if (activeMode === 'jsmpeg' || os.state.settings?.renderMode === 'jsmpeg') {
      const options = [
        { q: 360,  label: os.t('360p · ประหยัดเน็ต', '360p · Data saver') },
        { q: 480,  label: os.t('480p · แนะนำ', '480p · Recommended') },
        { q: 720,  label: os.t('720p · คมชัด (HD)', '720p · HD') },
        { q: 1080, label: os.t('1080p · คมชัดสูง (Full HD)', '1080p · Full HD') }
      ];
      let resNote;
      if (jsmpegSourceRes && jsmpegActualQuality > 0 && jsmpegActualQuality < jsmpegQuality) {
        resNote = os.t(
          `ต้นทางจริง: ${jsmpegActualQuality}p (${jsmpegSourceRes}) · YouTube จำกัดสตรีม HD เมื่อไม่ใส่ YT_COOKIE (ขยายภาพเป็น ${jsmpegQuality}p)`,
          `Actual source: ${jsmpegActualQuality}p (${jsmpegSourceRes}) · YouTube limits HD DASH without YT_COOKIE (upscaled to ${jsmpegQuality}p)`
        );
      } else if (jsmpegSourceRes) {
        resNote = os.t(
          `ต้นทางจริง: ${jsmpegActualQuality || jsmpegQuality}p (${jsmpegSourceRes}) · โหมด JSMpeg`,
          `Actual source: ${jsmpegActualQuality || jsmpegQuality}p (${jsmpegSourceRes}) · JSMpeg`
        );
      } else {
        resNote = os.t('โหมด JSMpeg ดึงภาพ DASH จริงตามความชัดที่เลือก', 'JSMpeg mode fetches real DASH video at your selected quality');
      }
      menu.innerHTML = options.map((o) =>
        `<button type="button" data-q="${o.q}" aria-pressed="${o.q === jsmpegQuality}">${o.label}</button>`
      ).join('') + `<div class="menu-note">${resNote}</div>`;
      menu.querySelectorAll('button').forEach((btn) => {
        btn.onclick = () => {
          const nextQ = Number(btn.dataset.q) || 480;
          jsmpegQuality = nextQ;
          os.applySettings({ jsmpegQuality: nextQ });
          if ($('pv-quality-val')) $('pv-quality-val').textContent = `${nextQ}p`;
          jsmpegSession?.setQuality(nextQ);
          prewarmNextInQueue();
          closePopovers();
          hudShow();
        };
      });
      return;
    }
    const now = ytReady && ytPlayer?.getPlaybackQuality ? ytPlayer.getPlaybackQuality() : '';
    const map = { hd2160: '2160p', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p' };
    const lbl = map[now] ? ` · ${map[now]}` : '';
    menu.innerHTML = `
      <button type="button" aria-pressed="true">${os.t('อัตโนมัติ', 'Auto')}${lbl}</button>
      <div class="menu-note">${os.t('YouTube เลือกความชัดให้เองตามความเร็วเน็ต แอปภายนอกเลือกเองไม่ได้', 'YouTube chooses quality automatically based on connection speed; external apps cannot override it')}</div>
    `;
    menu.querySelector('button').onclick = () => { menu.hidden = true; };
  }

  function toggleMenu(id) {
    const target = $(id);
    const willOpen = target.hidden;
    closePopovers();
    if (willOpen) {
      if (id === 'quality-menu') paintQualityMenu();
      target.hidden = false;
      hudShow();
    }
  }

  // ---------- Bind Player Controls ----------
  $('tap-layer')?.addEventListener('click', () => {
    closePopovers();
    // A tap on empty video area hides the controls, the next tap brings them back (owner 2026-12-14).
    // Play and pause stay on the big centre button, so a tap never stops the clip by surprise.
    if (stageEl.classList.contains('hud-off')) {
      hudShow();
    } else {
      clearTimeout(hudTimer);
      stageEl.classList.add('hud-off');
    }
  });

  $('player-hud')?.addEventListener('pointerdown', () => {
    if (!stageEl.classList.contains('hud-off')) hudShow();
  });

  $('btn-hud-back')?.addEventListener('click', () => {
    os.openView('youtube');
    document.querySelector('#yt-tabs .seg-tab[data-yttab="home"]')?.click();
  });
  $('btn-hud-fs-close')?.addEventListener('click', exitFullscreen);
  $('btn-hud-prev')?.addEventListener('click', () => { prevClip(); hudShow(); });
  $('btn-hud-next')?.addEventListener('click', () => { nextClip(); hudShow(); });
  $('btn-hud-back10')?.addEventListener('click', () => { E.seek(E.time() - 10); paintTime(); hudShow(); });
  $('btn-hud-fwd10')?.addEventListener('click', () => { E.seek(E.time() + 10); paintTime(); hudShow(); });
  $('hud-play')?.addEventListener('click', () => {
    E.paused() ? E.play() : E.pause();
    paintTime();
    hudShow();
  });
  $('pv-mute')?.addEventListener('click', () => { os.toggleMute(); hudShow(); });
  $('pv-quality')?.addEventListener('click', () => toggleMenu('quality-menu'));
  $('pv-speed')?.addEventListener('click', () => toggleMenu('speed-menu'));

  document.querySelectorAll('#speed-menu button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.dataset.rate) || 1;
      E.setRate(r);
      if ($('pv-speed-val')) $('pv-speed-val').textContent = `${r}x`;
      document.querySelectorAll('#speed-menu button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      closePopovers();
      hudShow();
    });
  });

  attachDragSlider($('pv-track'), (ratio) => {
    E.seek(ratio * E.dur());
    paintTime();
    hudShow();
  });

  $('pin-btn')?.addEventListener('click', () => {
    if (!currentVideo) return;
    const ch = currentVideo.channelTitle || 'YouTube';
    const exists = os.state.pins.some((p) => p.name.toLowerCase() === ch.toLowerCase());
    if (exists) {
      os.setPins(os.state.pins.filter((p) => p.name.toLowerCase() !== ch.toLowerCase()));
      showToast(os.t(`เอา ${ch} ออกจากปักหมุดแล้ว`, `Removed ${ch} from pins`));
    } else {
      const nextPin = {
        id: `pin-ch-${Date.now().toString(36)}`,
        name: ch,
        meta: 'ช่อง YouTube',
        badge: ch.replace(/[^A-Za-z0-9ก-๙]/g, '').slice(0, 2).toUpperCase() || 'YT',
        color: currentVideo.channelColor || '#B91C1C',
        kind: 'youtube-channel',
        query: ch
      };
      os.setPins([...os.state.pins.slice(0, 5), nextPin]);
      showToast(os.t(`ปักหมุดช่อง ${ch} แล้ว`, `Pinned channel ${ch}`));
    }
    paintPinButton();
  });

  // Widescreen (owner 2026-12-18): hide the queue rail so the video gets the full width; remembered per device
  function paintWide() {
    const isWide = Boolean(os.state.settings?.playerWide);
    stageEl?.closest('.player')?.classList.toggle('wide', isWide);
    const btn = $('btn-player-wide');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(isWide));
    btn.title = isWide ? os.t('แสดงคิวด้านขวา', 'Show the queue on the right') : os.t('จอกว้าง ซ่อนคิวด้านขวา', 'Widescreen, hide the queue');
    const span = btn.querySelector('span');
    if (span) span.textContent = isWide ? os.t('แสดงคิว', 'Show queue') : os.t('จอกว้าง', 'Widescreen');
  }
  paintWide();
  $('btn-player-wide')?.addEventListener('click', () => {
    os.applySettings({ playerWide: !os.state.settings?.playerWide });
    paintWide();
    window.dispatchEvent(new Event('resize')); // the stage changed size, so the video renderer re-fits
  });

  $('btn-player-fs')?.addEventListener('click', () => {
    const enter = stageEl?.requestFullscreen || stageEl?.webkitRequestFullscreen;
    enter?.call(stageEl)?.catch?.(() => {});
  });

  function exitFullscreen() {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (document.fullscreenElement || document.webkitFullscreenElement) exit?.call(document)?.catch?.(() => {});
  }

  // Leaving fullscreen: the screen size changes back, so re-fit the UI and show the HUD again, so the page
  // never looks stuck behind a hidden HUD with focus left inside the YouTube iframe.
  function onFullscreenChange() {
    const isFullscreen = (document.fullscreenElement || document.webkitFullscreenElement) === stageEl;
    stageEl.classList.toggle('is-fs', isFullscreen);
    if (isFullscreen) return;
    if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
    window.dispatchEvent(new Event('resize'));
    hudShow();
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  $('btn-q-clear')?.addEventListener('click', () => {
    os.setQueue([]);
    qEdit.bump();
  });
  $('btn-q-done')?.addEventListener('click', () => qEdit.exit());
  paintPlaybackToggles();
  $('pv-repeat')?.addEventListener('click', () => {
    const next = !isRepeatOn();
    os.applySettings({ playerRepeat: next });
    paintPlaybackToggles();
    showToast(next ? os.t('เปิดเล่นวนซ้ำคลิปนี้', 'Repeat clip: On') : os.t('ปิดเล่นวนซ้ำคลิปนี้', 'Repeat clip: Off'));
    hudShow();
  });
  $('sw-autoplay')?.addEventListener('click', () => {
    const next = !isAutoplayOn();
    os.applySettings({ playerAutoplay: next });
    paintPlaybackToggles();
    showToast(next ? os.t('เปิดเล่นต่ออัตโนมัติ', 'Auto-play next: On') : os.t('ปิดเล่นต่ออัตโนมัติ', 'Auto-play next: Off'));
    hudShow();
  });

  // ---------- OS Bus Hooks ----------
  let openingViaAction = false;

  os.bus.on('player:playFromQueue', (videoId) => {
    openingViaAction = true;
    os.openView('player');
    openingViaAction = false;
    playFromQueue(videoId);
  });

  os.bus.on('player:playVideo', (video) => {
    openingViaAction = true;
    os.openView('player');
    openingViaAction = false;
    loadVideo(video, { autoplay: true });
  });

  // Home "Now Hero" / "Resume" (owner 2026-12-18): behave like the bottom-right mini-player —
  // if the same clip is already active, open the player and keep/resume playback without reloading from 0:00.
  os.bus.on('player:resumeVideo', (video) => {
    const target = video || currentVideo;
    const sameLoaded = Boolean(target?.id && currentVideo?.id === target.id && (jsmpegSession || ytReady));
    if (sameLoaded) {
      openingViaAction = true;
      os.openView('player');
      openingViaAction = false;
      os.pauseMusic();
      os.bus.emit('media:stopTv');
      os.state.activeMediaSource = 'player';
      if (E.paused()) E.play();
      paintTime();
      hudShow();
      return;
    }
    const savedSec = (os.state.nowHero?.video?.id === target?.id && Number(os.state.nowHero?.positionSec) > 5)
      ? Math.floor(Number(os.state.nowHero.positionSec))
      : 0;
    openingViaAction = true;
    os.openView('player');
    openingViaAction = false;
    loadVideo(target, { autoplay: true, startSec: savedSec });
  });

  os.bus.on('media:stopVideo', () => {
    E.pause();
  });
  os.bus.on('media:toggle', (source) => {
    if (source === 'player') E.paused() ? E.play() : E.pause();
  });

  os.bus.on('view:changed', ({ view }) => {
    if (view === 'player') {
      paintVideoInfo(currentVideo);
      renderQueue();
      hudShow();
      if (!openingViaAction && !ytPlayer && !jsmpegSession && currentVideo) {
        const savedSec = (os.state.nowHero?.video?.id === currentVideo?.id && Number(os.state.nowHero?.positionSec) > 5)
          ? Math.floor(Number(os.state.nowHero.positionSec))
          : 0;
        loadVideo(currentVideo, { autoplay: true, takeOver: false, startSec: savedSec });
      }
    } else {
      closePopovers();
      qEdit.exit();
      // owner 2026-12-15: leaving the player page keeps the video playing (mini player in the dock)
    }
  });

  os.bus.on('queue:changed', () => {
    renderQueue();
    if (activeMode === 'jsmpeg' && isPlaying) prewarmNextInQueue();
  });
  os.bus.on('pins:changed', paintPinButton);
  os.bus.on('settings:changed', () => {
    const mode = os.state.settings?.renderMode || 'auto';
    if (mode === 'jsmpeg' && activeMode !== 'jsmpeg' && currentVideo && os.state.activeView === 'player') {
      loadVideo(currentVideo, { autoplay: true, takeOver: false });
      return;
    }
    if (mode !== 'jsmpeg' && activeMode === 'jsmpeg') {
      if (jsmpegSession) { jsmpegSession.destroy(); jsmpegSession = null; }
      clearFreezeFrame();
      setPlayerLoading(false);
      os.bus.emit('media:state', { source: 'player', playing: false });
      if (currentVideo && os.state.activeView === 'player') {
        loadVideo(currentVideo, { autoplay: true, takeOver: false });
      }
      return;
    }
    if (videoRenderer && os.state.settings?.renderMode) {
      videoRenderer.initContext(os.state.settings.renderMode);
    }
  });
  os.bus.on('lang:changed', () => {
    paintVideoInfo(currentVideo);
    paintPlaybackToggles();
    renderQueue();
  });

  // The progress bar ticks only while the player page is on screen; other pages and a hidden tab cost no timer
  function startTimeTicker() {
    if (!tickTimer) tickTimer = setInterval(paintTime, 500);
  }
  function stopTimeTicker() {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  function syncTimeTicker() {
    const visibleOnPlayer = os.state.activeView === 'player' && !document.hidden;
    if (visibleOnPlayer) startTimeTicker();
    else stopTimeTicker();
    jsmpegSession?.setVideoVisible(visibleOnPlayer);
  }
  os.bus.on('view:changed', syncTimeTicker);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persistPlaybackPosition({ force: true });
    syncTimeTicker();
  });
  window.addEventListener('pagehide', () => persistPlaybackPosition({ force: true }));
  window.addEventListener('beforeunload', () => persistPlaybackPosition({ force: true }));
  syncTimeTicker();

  // Initial paint
  paintVideoInfo(currentVideo);
  renderQueue();

  return {
    loadVideo,
    qEdit,
    enterQueueEdit: () => qEdit.enter(),
    hideHudForPreview: () => { clearTimeout(hudTimer); stageEl?.classList.add('hud-off'); },
    destroy: () => { stopTimeTicker(); jsmpegSession?.destroy(); videoRenderer?.destroy(); }
  };
}
