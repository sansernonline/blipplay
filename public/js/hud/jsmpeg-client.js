// Client helper for JSMpeg Driving Mode (single muxed WebSocket MPEG1-TS: mpeg1video + mp2 WebAudio)
// Muxing video + audio in one MPEG-TS stream eliminates A/V keyframe & clock drift across seeks and rate changes.
// Calls /api/stream/prepare first to warm the server's youtubei.js + H.264 temp buffer
// and surface exact server errors immediately.
// Replaces the <canvas> node before each new JSMpeg.Player instance because JSMpeg's
// WebGLRenderer.destroy() calls WEBGL_lose_context.loseContext(), permanently killing
// WebGL on any reused <canvas> element.
const JSMPEG_CDN = 'https://cdn.jsdelivr.net/npm/@cycjimmy/jsmpeg-player@6/dist/jsmpeg-player.umd.min.js';
let jsmpegLoadPromise = null;
const SESSION_CLIENT_ID = `bp_${Math.random().toString(36).slice(2, 10)}`;

function loadJsmpeg() {
  if (window.JSMpeg?.Player) return Promise.resolve(window.JSMpeg);
  if (!jsmpegLoadPromise) {
    jsmpegLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = JSMPEG_CDN;
      s.async = true;
      s.onload = () => resolve(window.JSMpeg);
      s.onerror = () => {
        jsmpegLoadPromise = null;
        reject(new Error('โหลดไลบรารี JSMpeg ไม่สำเร็จ (ตรวจสอบอินเทอร์เน็ต)'));
      };
      document.head.appendChild(s);
    });
  }
  return jsmpegLoadPromise;
}

function normalizeQuality(q) {
  const n = Number(q);
  if (n === 360 || n === 720 || n === 1080) return n;
  return 480;
}

export class JsmpegStreamSession {
  constructor(canvas, { type, target, quality = 480, rate = 1, startSec = 0, durationSec = 0, volume = 1, muted = false, onError, onLoading, onReady, onEnded, onFreeze, onStateChange, onMeta, onCanvasReplaced } = {}) {
    this.canvas = canvas;
    this.type = type;
    this.target = target;
    this.quality = normalizeQuality(quality);
    this.rate = Math.min(2, Math.max(0.75, Number(rate) || 1));
    this.durationSec = Math.max(0, Number(durationSec) || 0);
    this.startOffset = this._clampSeek(startSec);
    this.onError = onError;
    this.onLoading = onLoading;
    this.onReady = onReady;
    this.onEnded = onEnded;
    this.onFreeze = onFreeze;
    this.onStateChange = onStateChange;
    this.onMeta = onMeta;
    this.onCanvasReplaced = onCanvasReplaced;
    this.player = null;
    this.audioEl = null;
    this.destroyed = false;
    this.paused = false;
    this.volume = volume;
    this.muted = muted;
    this.hasSignaledReady = false;
    this.endedSignaled = false;
    this.hasRenderedAnyFrame = false;
    this.decodedFrames = 0;
    this.audioStarted = false;
    this.fallbackTimer = null;
    this.seekTimer = null;
    this.prepareAbort = null;
    this.pendingSeek = false;
    this.retriedEmptyClose = false;
    this.videoVisible = true;
    this.lastFreezeUrl = null;
    this.runId = 0;
  }

  _clampSeek(sec) {
    const raw = Math.max(0, Number(sec) || 0);
    if (this.type !== 'yt' || this.durationSec <= 0) return raw;
    if (this.durationSec <= 5) return 0;
    return Math.min(raw, Math.floor(this.durationSec - 3));
  }

  _signalEnded() {
    if (this.destroyed || this.endedSignaled) return;
    this.endedSignaled = true;
    this._stopStreams();
    this.paused = true;
    this.onStateChange?.(false);
    this.onEnded?.();
  }

  _captureFreezeFrame() {
    if (this.hasRenderedAnyFrame && this.canvas && this.canvas.width && this.canvas.height) {
      try {
        // Repaint the last decoded Y/Cb/Cr GPU textures into the current WebGL drawing buffer
        // so preserveDrawingBuffer stays false (zero per-frame GPU stall) while pause/seek still captures the exact frame.
        const r = this.player?.renderer;
        if (r?.gl && r.program && r.enabled && !r.contextLost) {
          r.gl.useProgram(r.program);
          r.gl.drawArrays(r.gl.TRIANGLE_STRIP, 0, 4);
        }
        const url = this.canvas.toDataURL('image/jpeg', 0.86);
        if (url && url.length > 200) {
          this.lastFreezeUrl = url;
          return url;
        }
      } catch { /* ignore */ }
    }
    return this.lastFreezeUrl || null;
  }

  /**
   * Swap in a fresh <canvas> clone with the same id/class/style so WebGL starts clean
   * (JSMpeg.WebGLRenderer.destroy() permanently loses the WebGL context on the old canvas).
   */
  _resetCanvas() {
    const oldCanvas = this.canvas;
    if (!oldCanvas || !oldCanvas.parentNode) return oldCanvas;
    const fresh = document.createElement('canvas');
    if (oldCanvas.id) fresh.id = oldCanvas.id;
    fresh.className = oldCanvas.className;
    if (oldCanvas.getAttribute('style')) {
      fresh.setAttribute('style', oldCanvas.getAttribute('style'));
    }
    oldCanvas.parentNode.replaceChild(fresh, oldCanvas);
    this.canvas = fresh;
    this.onCanvasReplaced?.(fresh);
    return fresh;
  }

  _onFrameDecoded(myRun) {
    if (this.destroyed || this.paused || myRun !== this.runId) return;
    this.decodedFrames += 1;
    this.hasRenderedAnyFrame = true;
    // Wait until 2 frames are decoded + 1 animation frame so WebGL has definitely painted
    // before uncovering the canvas (prevents white/blank flash).
    if (this.decodedFrames < 2 || this.hasSignaledReady) return;
    this.hasSignaledReady = true;
    this.retriedEmptyClose = false;
    clearTimeout(this.fallbackTimer);
    if (this.player) {
      this.player.volume = this.muted ? 0 : Math.max(0, Math.min(1, this.volume));
      try { this.player.audioOut?.unlock?.(); } catch { /* ignore */ }
    }
    this.onStateChange?.(true);
    requestAnimationFrame(() => {
      if (!this.destroyed && myRun === this.runId) this.onReady?.();
    });
  }

  _stopStreams() {
    clearTimeout(this.fallbackTimer);
    try { this.prepareAbort?.abort(); } catch { /* ignore */ }
    this.prepareAbort = null;
    const oldPlayer = this.player;
    this.player = null;
    if (oldPlayer) {
      try { oldPlayer.destroy?.(); } catch { /* ignore */ }
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch { /* ignore */ }
      this.audioEl = null;
    }
    this.audioStarted = false;
  }

  async start({ freezeCurrent = false } = {}) {
    if (this.destroyed || !this.canvas || !this.target) return;
    const myRun = ++this.runId;
    const freezeUrl = freezeCurrent ? this._captureFreezeFrame() : null;
    if (freezeUrl) this.onFreeze?.(freezeUrl);

    this._stopStreams();
    this.paused = false;
    this.pendingSeek = false;
    this.hasSignaledReady = false;
    this.endedSignaled = false;
    this.decodedFrames = 0;
    this.onLoading?.({ isFreeze: Boolean(freezeUrl) });

    try {
      const param = this.type === 'yt' ? `id=${encodeURIComponent(this.target)}` : `url=${encodeURIComponent(this.target)}`;
      const qParam = `&q=${this.quality}`;

      // Run library load + server prepare in parallel for fastest cold start
      const ac = new AbortController();
      this.prepareAbort = ac;
      const [JSMpeg, prepResp] = await Promise.all([
        loadJsmpeg(),
        fetch(`/api/stream/prepare?type=${this.type}&${param}${qParam}`, { signal: ac.signal })
      ]);
      if (this.destroyed || this.paused || myRun !== this.runId) return;

      const prepData = await prepResp.json().catch(() => ({}));
      if (!prepResp.ok || !prepData.ok) {
        throw new Error(prepData.error || `เซิร์ฟเวอร์ตอบกลับ HTTP ${prepResp.status}`);
      }
      if (prepData.durationSec > 0 || prepData.codec || prepData.actualQuality) {
        if (Number(prepData.durationSec) > 0) {
          this.durationSec = Number(prepData.durationSec);
          this.startOffset = this._clampSeek(this.startOffset);
        }
        this.onMeta?.({
          durationSec: Number(prepData.durationSec) || 0,
          codec: prepData.codec || '',
          actualQuality: Number(prepData.actualQuality) || this.quality,
          sourceWidth: Number(prepData.sourceWidth) || 0,
          sourceHeight: Number(prepData.sourceHeight) || 0,
          availableQualities: Array.isArray(prepData.availableQualities) ? prepData.availableQualities : [],
          cached: Boolean(prepData.cachedVideo)
        });
      }

      // Always mount JSMpeg onto a fresh <canvas> to avoid lost WebGL contexts on seek/retry
      const targetCanvas = this._resetCanvas();
      if (this.destroyed || this.paused || myRun !== this.runId) return;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const rateParam = this.type === 'yt' && this.rate !== 1 ? `&rate=${this.rate}` : '';
      const startParam = this.type === 'yt' && this.startOffset > 0 ? `&start=${Math.floor(this.startOffset)}` : '';
      const cidParam = `&cid=${encodeURIComponent(SESSION_CLIENT_ID)}`;
      const wsUrl = `${proto}//${window.location.host}/ws/video?type=${this.type}&${param}${qParam}${rateParam}${startParam}${cidParam}`;

      // Single muxed MPEG-TS stream (video + MP2 audio via WebAudio) keeps lips & sound locked together.
      // Size the JS video ring buffer from the ACTUAL source resolution (e.g. 512KB for 360/480p, not 2MB).
      const effectiveQ = Math.min(this.quality, Number(prepData.actualQuality) || this.quality);
      const bufSize = effectiveQ >= 1080 ? 2 * 1024 * 1024 : (effectiveQ >= 720 ? 1024 * 1024 : 512 * 1024);
      const player = new JSMpeg.Player(wsUrl, {
        canvas: targetCanvas,
        audio: true,
        autoplay: true,
        pauseWhenHidden: false,
        reconnectInterval: 0,
        videoBufferSize: bufSize,
        audioBufferSize: 512 * 1024,
        maxAudioLag: 0.75,
        disableGl: false,
        preserveDrawingBuffer: false,
        onVideoDecode: () => this._onFrameDecoded(myRun)
      });
      player.volume = this.muted ? 0 : Math.max(0, Math.min(1, this.volume));
      if (player.renderer) player.renderer.enabled = this.videoVisible;
      const session = this;
      // Pace video frame decoding to the WebAudio PTS clock instead of JSMpeg's default
      // streaming loop (which decodes bursts at 60Hz and then freezes ~250ms between chunks).
      // When minimized to Mini-player / hidden tab, skip video decode + WebGL rendering to save 50-70% browser CPU.
      player.updateForStreaming = function () {
        if (this.audio) {
          let didDecode = false;
          do {
            if (this.audioOut.enqueuedTime > this.maxAudioLag) {
              this.audioOut.resetEnqueuedTime();
              this.audioOut.enabled = false;
            }
            didDecode = this.audio.decode();
          } while (didDecode);
          this.audioOut.enabled = true;
        }
        if (!this.video || !session.videoVisible) return;
        if (this.audio && this.audio.canPlay && this.video.startTime >= 0) {
          const audioNow = this.audio.currentTime;
          if (this.video.currentTime <= audioNow) {
            this.video.decode();
            // Catch up cleanly if returning from Mini-player or if video lagged behind audio
            let guard = 0;
            while (this.video.currentTime + 0.08 < audioNow && guard < 3) {
              if (!this.video.decode()) break;
              guard += 1;
            }
          }
        } else {
          this.video.decode();
        }
      };
      try { player.audioOut?.unlock?.(); } catch { /* ignore */ }
      this.player = player;

      // Handle stream completion & genuine server errors cleanly.
      // Code 1000 = normal server EOF ('Stream ended'); code 1005 = browser synthesized "No Status Received"
      // (never a real server error — happens on clean EOF/teardown without a close frame).
      const sock = player?.source?.socket;
      if (sock) {
        sock.addEventListener('close', (ev) => {
          if (this.destroyed || this.paused || myRun !== this.runId) return;
          if (this.player !== player) return;
          const isCleanEnd = ev.code === 1000 || ev.code === 1005;
          if (isCleanEnd) {
            clearTimeout(this.fallbackTimer);
            const nearEnd = this.durationSec > 0 && this.startOffset >= this.durationSec - 15;
            if (this.type === 'yt' && (this.hasSignaledReady || ev.code === 1000 || this.decodedFrames > 0 || nearEnd)) {
              this._signalEnded();
            } else if (this.type === 'yt' && !this.retriedEmptyClose) {
              // Premature empty 1005 close mid-video: retry once cleanly instead of stalling
              this.retriedEmptyClose = true;
              this.start({ freezeCurrent: true });
            } else {
              // Clean teardown without frames: stop cleanly and notify state so loader never hangs
              this._stopStreams();
              this.onStateChange?.(false);
            }
            return;
          }
          if (this.hasSignaledReady) return;
          if (ev.code === 1006 && !this.retriedEmptyClose) {
            // Transient TCP/WS drop before first frame (e.g. mobile/car handoff): retry once cleanly
            this.retriedEmptyClose = true;
            this.start({ freezeCurrent: true });
            return;
          }
          this._stopStreams();
          this.onStateChange?.(false);
          this.onError?.(new Error(ev.reason || `การเชื่อมต่อสตรีมถูกตัด (code ${ev.code})`));
        });
      }

      this.fallbackTimer = setTimeout(() => {
        if (!this.destroyed && !this.hasSignaledReady && myRun === this.runId) {
          this._stopStreams();
          this.onStateChange?.(false);
          this.onError?.(new Error('หมดเวลารอเฟรมภาพจากเซิร์ฟเวอร์ (Timeout 20s)'));
        }
      }, 20000);
    } catch (err) {
      if (err?.name === 'AbortError' || this.destroyed || myRun !== this.runId) return;
      this._stopStreams();
      this.onStateChange?.(false);
      this.onError?.(err);
    }
  }

  getTime() {
    if (this.pendingSeek || this.paused) return this.startOffset;
    const elapsed = Number(this.player?.currentTime || 0);
    if (Number.isFinite(elapsed) && elapsed > 0) {
      return this.startOffset + (elapsed * this.rate);
    }
    return this.startOffset;
  }

  isPaused() {
    return this.paused;
  }

  play() {
    if (this.destroyed || !this.paused) return;
    this.paused = false;
    this.start({ freezeCurrent: true });
  }

  pause() {
    if (this.destroyed || this.paused) return;
    this.startOffset = this.getTime();
    this.paused = true;
    this.runId += 1;
    clearTimeout(this.seekTimer);
    const freezeUrl = this._captureFreezeFrame();
    if (freezeUrl) this.onFreeze?.(freezeUrl);
    this._stopStreams();
    this.onStateChange?.(false);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.player) this.player.volume = this.muted ? 0 : this.volume;
    if (this.audioEl) this.audioEl.volume = this.volume;
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.player) this.player.volume = this.muted ? 0 : this.volume;
    if (this.audioEl) this.audioEl.muted = this.muted;
  }

  /** Pause video decode + WebGL rendering when hidden / minimized to Mini-player (keeps audio smooth, saves 50-70% CPU). */
  setVideoVisible(visible) {
    const next = Boolean(visible);
    if (this.videoVisible === next) return;
    this.videoVisible = next;
    if (this.player?.renderer) {
      this.player.renderer.enabled = next;
    }
  }

  seek(sec) {
    if (this.destroyed || this.type !== 'yt') return;
    if (this.endedSignaled) {
      this.endedSignaled = false;
      this.paused = false;
    }
    this.startOffset = this._clampSeek(sec);
    this.pendingSeek = true;
    this.retriedEmptyClose = false;
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => {
      if (this.destroyed) return;
      this.pendingSeek = false;
      if (!this.paused) this.start({ freezeCurrent: true });
    }, 350);
  }

  setRate(r) {
    const next = Math.min(2, Math.max(0.75, Number(r) || 1));
    if (this.rate === next || this.destroyed) return;
    this.startOffset = this.getTime();
    this.rate = next;
    if (this.type !== 'yt') return;
    clearTimeout(this.seekTimer);
    if (!this.paused) this.start({ freezeCurrent: true });
  }

  setQuality(q) {
    const next = normalizeQuality(q);
    if (this.quality === next || this.destroyed) return;
    if (this.type === 'yt') this.startOffset = this.getTime();
    this.quality = next;
    clearTimeout(this.seekTimer);
    if (!this.paused) this.start({ freezeCurrent: true });
  }

  destroy() {
    this.destroyed = true;
    this.runId += 1;
    clearTimeout(this.seekTimer);
    this._stopStreams();
    this.onStateChange?.(false);
  }
}
