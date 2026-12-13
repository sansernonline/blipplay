// Unified BlipPlay Player Engine:
// 1) YouTube embed <iframe> + official IFrame API wired to BlipPlay Car HUD (play/pause/seek/speed/volume/queue)
// 2) HLS (.m3u8) via hls.js with auto-reconnect + automatic CORS proxy fallback for Thai Free TV CDNs
// 3) Direct HTML5 <video> (MP4/WebM) with MediaSession steering wheel hooks
// 4) Generic / Twitch <iframe> with smart X-Frame-Options fallback notice

import { resolveMediaSource, isMixedContentRisk } from '../url-parser.js';

const YT_IFRAME_API = 'https://www.youtube.com/iframe_api';
const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;
const YT_NOT_EMBEDDABLE_ERRORS = [101, 150];
const SPEED_STEPS = [1, 1.25, 1.5, 2];
let ytApiPromise = null;

/** Load YouTube's IFrame API once. If it fails, clips still play; only HUD sync & auto-next degrade. */
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = YT_IFRAME_API;
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API failed to load'));
      };
      document.head.appendChild(script);
    });
  }
  return ytApiPromise;
}

export class DrivePlayer {
  constructor(els, callbacks = {}) {
    this.els = els; // { viewport, iframeHost, videoEl, hudEl, stateEl, bannerEl }
    this.callbacks = callbacks;
    this.hls = null;
    this.isLive = false;
    this.activeEngine = null; // 'youtube' | 'video' | 'iframe'
    this.ytPlayer = null;
    this.ytReady = false;
    this.ytToken = 0;
    this.ytPlaying = false;
    this.ytMuted = false;
    this.playbackRate = 1;
    this.volume = 100;
    this.hlsProxyFallbackTried = false;
    this.hlsRetries = 0;
    this.tickTimer = null;
    this.currentItem = null;
    this.currentResolved = null;
    this.settings = {};
    this._bindVideoEvents();
  }

  setSettings(settings) {
    this.settings = settings || {};
  }

  _bindVideoEvents() {
    const v = this.els.videoEl;
    if (!v) return;

    v.addEventListener('click', () => {
      if (this.activeEngine === 'video') this.togglePlay();
    });

    v.addEventListener('error', () => {
      if (!this.currentItem || v.classList.contains('hidden')) return;
      this.callbacks.onError?.('video_element_error', { item: this.currentItem.name, type: this.currentItem.type });
      this.showState('error', {
        title: 'เล่นวิดีโอไม่สำเร็จ',
        detail: 'ลิงก์อาจหมดอายุ ติด CORS หรือเป็น http:// บนหน้า https://',
        externalUrl: this.currentResolved?.externalUrl || this.currentItem.url
      });
    });

    v.addEventListener('loadedmetadata', () => {
      this.hideState();
      this._updateMediaSession();
      const live = this.isLive || v.duration === Infinity;
      this.callbacks.onLiveChange?.(live);
      this._emitProgress();
    });

    v.addEventListener('play', () => this.callbacks.onPlayStateChange?.(true));
    v.addEventListener('pause', () => this.callbacks.onPlayStateChange?.(false));
    v.addEventListener('volumechange', () => {
      this.volume = Math.round((v.volume ?? 1) * 100);
      this.callbacks.onMuteChange?.(v.muted);
      this.callbacks.onVolumeChange?.(this.volume, v.muted);
    });
    v.addEventListener('timeupdate', () => this._emitProgress());
  }

  _startTick() {
    this._stopTick();
    this.tickTimer = setInterval(() => this._emitProgress(), 500);
  }

  _stopTick() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  _emitProgress() {
    if (this.activeEngine === 'video') {
      const v = this.els.videoEl;
      if (!v) return;
      const live = this.isLive || v.duration === Infinity;
      this.callbacks.onTimeUpdate?.({
        current: Number.isFinite(v.currentTime) ? v.currentTime : 0,
        duration: Number.isFinite(v.duration) ? v.duration : 0,
        isLive: live
      });
      return;
    }
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      try {
        const current = Number(this.ytPlayer.getCurrentTime?.() || 0);
        const duration = Number(this.ytPlayer.getDuration?.() || 0);
        const live = duration === 0 && this.ytPlaying;
        this.callbacks.onTimeUpdate?.({ current, duration, isLive: live });
      } catch {
        // ignore transient iframe bridge errors
      }
    }
  }

  teardown() {
    this._stopTick();
    this.ytToken++;
    this.ytPlayer = null;
    this.ytReady = false;
    this.ytPlaying = false;
    this.ytMuted = false;
    this.activeEngine = null;
    this.hlsProxyFallbackTried = false;
    this.hlsRetries = 0;
    this.playbackRate = 1;
    this.callbacks.onSpeedChange?.(1);

    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.els.iframeHost) {
      this.els.iframeHost.innerHTML = '';
      this.els.iframeHost.classList.add('hidden');
    }
    if (this.els.videoEl) {
      this.els.videoEl.pause();
      this.els.videoEl.removeAttribute('src');
      this.els.videoEl.load();
      this.els.videoEl.classList.add('hidden');
    }
    this.els.hudEl?.classList.add('hidden');
    this.els.bannerEl?.classList.add('hidden');
    this.isLive = false;
    this.callbacks.onLiveChange?.(false);
    this.callbacks.onTimeUpdate?.({ current: 0, duration: 0, isLive: false });
  }

  showState(mode, info = {}) {
    const el = this.els.stateEl;
    if (!el) return;
    el.classList.remove('hidden');

    const titleEl = el.querySelector('[data-state-title]');
    const descEl = el.querySelector('[data-state-desc]');
    const openBtn = el.querySelector('[data-state-open]');
    const retryBtn = el.querySelector('[data-state-retry]');

    if (titleEl) titleEl.textContent = info.title || '';
    if (descEl) descEl.textContent = info.detail || '';

    if (openBtn) {
      if (info.externalUrl) {
        openBtn.classList.remove('hidden');
        openBtn.onclick = () => window.open(info.externalUrl, '_blank', 'noopener');
      } else {
        openBtn.classList.add('hidden');
      }
    }
    if (retryBtn) {
      if (mode === 'error' && this.currentItem) {
        retryBtn.classList.remove('hidden');
        retryBtn.onclick = () => this.play(this.currentItem);
      } else {
        retryBtn.classList.add('hidden');
      }
    }
  }

  hideState() {
    this.els.stateEl?.classList.add('hidden');
  }

  async play(item) {
    if (!item) return;

    if (item.openMode === 'newtab') {
      window.open(item.url, '_blank', 'noopener');
      this.callbacks.onToast?.(`เปิด ${item.name} ในแท็บใหม่แล้ว (เว็บนี้บล็อกการฝัง iframe)`);
      return;
    }

    this.teardown();
    this.currentItem = item;

    const resolved = resolveMediaSource(item.url, item.type || 'auto', {
      hostname: window.location.hostname || 'localhost',
      origin: window.location.origin,
      noCookie: this.settings.useNoCookie,
      autoplay: this.settings.autoplay !== false
    });

    if (!resolved.ok) {
      this.showState('error', {
        title: 'ไม่สามารถเปิดลิงก์นี้ได้',
        detail: resolved.error,
        externalUrl: item.url
      });
      return;
    }

    this.currentResolved = resolved;
    this.callbacks.onItemLoaded?.(item, resolved);

    if (
      (resolved.type === 'hls' || resolved.type === 'video' || resolved.type === 'web') &&
      isMixedContentRisk(resolved.playUrl, window.location.protocol) &&
      !this.settings.useCorsProxy &&
      resolved.type !== 'hls'
    ) {
      this.showState('error', {
        title: 'ติด Mixed Content (HTTP บนหน้า HTTPS)',
        detail: 'หน้านี้ทำงานบน HTTPS แต่ลิงก์สตรีมเป็น http:// ให้เปลี่ยนเป็น https:// หรือเปิด Proxy ในตั้งค่า',
        externalUrl: resolved.externalUrl
      });
      return;
    }

    if (resolved.blocksIframe) {
      this.showState('info', {
        title: 'เว็บนี้ต้องเปิดในแท็บใหม่',
        detail: 'เว็บนี้ใช้ DRM หรือบล็อกการฝังใน iframe (เช่น Netflix, Disney+) กดเปิดในแท็บใหม่ได้เลย',
        externalUrl: resolved.externalUrl
      });
      return;
    }

    if (resolved.type === 'youtube') {
      this._playYouTube(item, resolved);
    } else if (resolved.type === 'hls') {
      const forceProxy = isMixedContentRisk(resolved.playUrl, window.location.protocol);
      this._playHls(item, resolved, { forceProxy });
    } else if (resolved.type === 'video' || resolved.type === 'audio') {
      this._playDirectVideo(item, resolved);
    } else {
      this._playGenericIframe(item, resolved);
    }
  }

  _playYouTube(item, resolved) {
    this.hideState();
    this.activeEngine = 'youtube';
    const host = this.els.iframeHost;
    host.classList.remove('hidden');
    // Unified Car HUD is active for YouTube too!
    this.els.hudEl?.classList.remove('hidden');
    this.callbacks.onPlayStateChange?.(this.settings.autoplay !== false);
    this.callbacks.onMuteChange?.(false);

    const iframe = this._createIframe(resolved.playUrl, item.name);
    host.appendChild(iframe);
    this._attachYouTubeApi(iframe, resolved);
    this._updateMediaSession();
  }

  _attachYouTubeApi(iframe, resolved) {
    const token = ++this.ytToken;
    loadYouTubeApi()
      .then((YT) => {
        if (token !== this.ytToken || !iframe.isConnected) return;
        this.ytPlayer = new YT.Player(iframe, {
          events: {
            onReady: (e) => {
              if (token !== this.ytToken) return;
              this.ytReady = true;
              try {
                this.ytMuted = Boolean(e.target.isMuted?.());
                this.volume = Math.round(Number(e.target.getVolume?.() ?? 100));
                this.callbacks.onMuteChange?.(this.ytMuted);
                this.callbacks.onVolumeChange?.(this.volume, this.ytMuted);
              } catch { /* ignore */ }
              this._startTick();
              this._emitProgress();
            },
            onStateChange: (e) => {
              if (token !== this.ytToken) return;
              if (e.data === YT_PLAYING) {
                this.ytPlaying = true;
                this.callbacks.onPlayStateChange?.(true);
                this._emitProgress();
              } else if (e.data === YT_PAUSED) {
                this.ytPlaying = false;
                this.callbacks.onPlayStateChange?.(false);
              } else if (e.data === YT_ENDED) {
                this.ytPlaying = false;
                this.callbacks.onPlayStateChange?.(false);
                this.callbacks.onEnded?.();
              }
            },
            onError: (e) => {
              this.callbacks.onError?.(`yt_error_${e.data}`, { code: e.data, item: this.currentItem?.name || '' });
              if (!YT_NOT_EMBEDDABLE_ERRORS.includes(e.data)) return;
              this.showState('error', {
                title: 'เจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube',
                detail: 'คลิปนี้เล่นได้เฉพาะบนเว็บ YouTube กดเปิดในแท็บใหม่ หรือเลือกคลิปอื่น',
                externalUrl: resolved.externalUrl
              });
            }
          }
        });
      })
      .catch(() => {
        this._showBanner('ถ้าคลิปขึ้น "Video unavailable" กดเปิดใน YouTube ได้', resolved.externalUrl);
      });
  }

  _applyProxyUrl(url) {
    const tpl = this.settings.proxyTemplate || '/api/proxy?url={url}';
    return tpl.replace('{url}', encodeURIComponent(url));
  }

  _applyProxyIfEnabled(url, forceProxy = false) {
    if (!this.settings.useCorsProxy && !forceProxy) return url;
    return this._applyProxyUrl(url);
  }

  _playHls(item, resolved, { forceProxy = false } = {}) {
    const v = this.els.videoEl;
    this.activeEngine = 'video';
    v.classList.remove('hidden');
    this.els.hudEl?.classList.remove('hidden');
    this.hideState();

    const useProxyNow = Boolean(forceProxy || this.settings.useCorsProxy);
    if (useProxyNow) this.hlsProxyFallbackTried = true;
    const streamUrl = this._applyProxyIfEnabled(resolved.playUrl, forceProxy);

    if (window.Hls && window.Hls.isSupported()) {
      if (this.hls) {
        this.hls.destroy();
        this.hls = null;
      }
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 60
      });
      this.hls = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(v);

      hls.on(window.Hls.Events.LEVEL_LOADED, (_ev, data) => {
        const isLive = Boolean(data.details?.live);
        if (isLive !== this.isLive) {
          this.isLive = isLive;
          this.callbacks.onLiveChange?.(isLive);
        }
      });

      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        this.hlsRetries = 0;
        if (this.settings.autoplay !== false) {
          this._safePlayVideo(v);
        }
      });

      hls.on(window.Hls.Events.ERROR, (_ev, data) => {
        if (!data.fatal) return;

        // Smart automatic CORS proxy fallback for Thai Free TV streams!
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && !this.hlsProxyFallbackTried) {
          this.hlsProxyFallbackTried = true;
          this.callbacks.onToast?.('กำลังเชื่อมสัญญาณทีวีผ่าน BlipPlay Proxy...');
          this._playHls(item, resolved, { forceProxy: true });
          return;
        }

        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && this.hlsRetries < 2) {
          this.hlsRetries++;
          this.callbacks.onToast?.(`สัญญาณทีวีสะดุด กำลังต่อใหม่ (${this.hlsRetries}/2)...`);
          hls.startLoad();
          return;
        }

        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && this.hlsRetries < 2) {
          this.hlsRetries++;
          hls.recoverMediaError();
          return;
        }

        this.callbacks.onError?.('hls_fatal_error', { type: data.type, details: data.details, item: item.name });
        this.showState('error', {
          title: 'เปิดช่องทีวีนี้ไม่สำเร็จ',
          detail: 'ลิงก์สตรีมของช่องนี้อาจเปลี่ยนหรือออฟไลน์ชั่วคราว ลองกด "อัปเดตฟรีทีวีไทย" หรือเลือกช่องอื่น',
          externalUrl: resolved.externalUrl
        });
      });
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = streamUrl;
      if (this.settings.autoplay !== false) this._safePlayVideo(v);
    } else {
      this.showState('error', {
        title: 'เบราว์เซอร์ไม่รองรับ HLS',
        detail: 'ไม่พบไลบรารี hls.js และเบราว์เซอร์ไม่รองรับ .m3u8 โดยตรง',
        externalUrl: resolved.externalUrl
      });
    }

    this._updateMediaSession();
  }

  _playDirectVideo(item, resolved) {
    const v = this.els.videoEl;
    this.activeEngine = 'video';
    v.classList.remove('hidden');
    this.els.hudEl?.classList.remove('hidden');
    this.hideState();

    v.src = this._applyProxyIfEnabled(resolved.playUrl);
    if (this.settings.autoplay !== false) {
      this._safePlayVideo(v);
    }
    this._updateMediaSession();
  }

  _playGenericIframe(item, resolved) {
    this.hideState();
    this.activeEngine = 'iframe';
    const host = this.els.iframeHost;
    host.classList.remove('hidden');
    const iframe = this._createIframe(resolved.playUrl, item.name);
    host.appendChild(iframe);

    this._showBanner(
      'หากหน้าเว็บว่างเปล่า เว็บต้นทางอาจบล็อกการฝัง iframe',
      resolved.externalUrl
    );
  }

  _showBanner(text, externalUrl) {
    const banner = this.els.bannerEl;
    if (!banner) return;
    banner.classList.remove('hidden');
    const msgEl = banner.querySelector('[data-banner-text]');
    const openBtn = banner.querySelector('[data-banner-open]');
    const closeBtn = banner.querySelector('[data-banner-close]');
    if (msgEl) msgEl.textContent = text;
    if (openBtn) openBtn.onclick = () => window.open(externalUrl, '_blank', 'noopener');
    if (closeBtn) closeBtn.onclick = () => banner.classList.add('hidden');
  }

  _createIframe(src, title) {
    const iframe = document.createElement('iframe');
    iframe.className = 'stage-iframe';
    iframe.src = src;
    iframe.title = title || 'Embedded App';
    iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture; gyroscope; accelerometer; geolocation';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    return iframe;
  }

  async _safePlayVideo(videoEl) {
    try {
      await videoEl.play();
    } catch {
      videoEl.muted = true;
      try {
        await videoEl.play();
        this.callbacks.onToast?.('เริ่มเล่นแบบปิดเสียงชั่วคราว (แตะปุ่มเสียงเพื่อเปิด)');
      } catch {
        // User can tap Play manually
      }
    }
  }

  _updateMediaSession() {
    if (!('mediaSession' in navigator) || !this.currentItem) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: this.currentItem.name,
      artist: this.currentItem.group || 'BlipPlay',
      album: 'BlipPlay — In-Car Hub'
    });
    navigator.mediaSession.setActionHandler('play', () => this.playCurrent());
    navigator.mediaSession.setActionHandler('pause', () => this.pauseCurrent());
    navigator.mediaSession.setActionHandler('seekbackward', () => this.seekBy(-10));
    navigator.mediaSession.setActionHandler('seekforward', () => this.seekBy(10));
    navigator.mediaSession.setActionHandler('previoustrack', () => this.callbacks.onPrev?.());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.callbacks.onNext?.());
  }

  // ---------- Unified HUD Controls (YouTube + HLS + MP4) ----------
  playCurrent() {
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.playVideo?.();
    } else if (this.activeEngine === 'video' && this.els.videoEl) {
      this.els.videoEl.play().catch(() => {});
    }
  }

  pauseCurrent() {
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.pauseVideo?.();
    } else if (this.activeEngine === 'video' && this.els.videoEl) {
      this.els.videoEl.pause();
    }
  }

  togglePlay() {
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      if (this.ytPlaying) this.ytPlayer.pauseVideo?.();
      else this.ytPlayer.playVideo?.();
      return;
    }
    const v = this.els.videoEl;
    if (!v || v.classList.contains('hidden')) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  toggleMute() {
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      const muted = Boolean(this.ytPlayer.isMuted?.());
      if (muted) this.ytPlayer.unMute?.();
      else this.ytPlayer.mute?.();
      this.ytMuted = !muted;
      this.callbacks.onMuteChange?.(this.ytMuted);
      this.callbacks.onVolumeChange?.(this.volume, this.ytMuted);
      return this.ytMuted;
    }
    const v = this.els.videoEl;
    if (!v || v.classList.contains('hidden')) return false;
    v.muted = !v.muted;
    return v.muted;
  }

  setVolume(level) {
    const clamped = Math.max(0, Math.min(100, Number(level) || 0));
    this.volume = clamped;
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.setVolume?.(clamped);
      if (clamped > 0 && this.ytMuted) {
        this.ytPlayer.unMute?.();
        this.ytMuted = false;
      }
      this.callbacks.onMuteChange?.(clamped === 0);
      this.callbacks.onVolumeChange?.(clamped, clamped === 0);
      return;
    }
    const v = this.els.videoEl;
    if (!v || v.classList.contains('hidden')) return;
    v.volume = clamped / 100;
    v.muted = clamped === 0;
  }

  cycleSpeed() {
    const idx = SPEED_STEPS.indexOf(this.playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    this.playbackRate = next;
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.setPlaybackRate?.(next);
    } else if (this.activeEngine === 'video' && this.els.videoEl) {
      this.els.videoEl.playbackRate = next;
    }
    this.callbacks.onSpeedChange?.(next);
    return next;
  }

  seekBy(seconds) {
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      const cur = Number(this.ytPlayer.getCurrentTime?.() || 0);
      this.ytPlayer.seekTo?.(Math.max(0, cur + seconds), true);
      this._emitProgress();
      return;
    }
    const v = this.els.videoEl;
    if (!v || v.classList.contains('hidden')) return;
    v.currentTime = Math.max(0, v.currentTime + seconds);
    this._emitProgress();
  }

  seekToRatio(ratio) {
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (this.activeEngine === 'youtube' && this.ytReady && this.ytPlayer) {
      const dur = Number(this.ytPlayer.getDuration?.() || 0);
      if (dur > 0) {
        this.ytPlayer.seekTo?.(dur * r, true);
        this._emitProgress();
      }
      return;
    }
    const v = this.els.videoEl;
    if (!v || v.classList.contains('hidden') || !Number.isFinite(v.duration) || v.duration <= 0) return;
    v.currentTime = v.duration * r;
    this._emitProgress();
  }

  reload() {
    const iframe = this.els.iframeHost?.querySelector('iframe');
    if (iframe) iframe.src = iframe.src;
  }
}
