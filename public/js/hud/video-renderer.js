// Adaptive Video Renderer for BlipPlay / Stax OS
// Supports 3 rendering tiers with automatic fallback:
//   1. 'webgl'          - GPU Texture Mapping via WebGL + u_brightness shader
//   2. 'bitmaprenderer' - ImageBitmapRenderingContext (single-copy graphics memory)
//   3. '2d-rvfc'        - Canvas 2D driven by requestVideoFrameCallback
//
// All tiers use video.requestVideoFrameCallback() when available so frames are
// uploaded/drawn only when a new video frame arrives (avoids redundant 60Hz draws).

const VERT_SRC = `
  attribute vec2 a_pos;
  attribute vec2 a_tex;
  varying vec2 v_tex;
  void main() {
    gl_Position = vec4(a_pos, 0.0, 1.0);
    v_tex = a_tex;
  }
`;

const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_brightness;
  varying vec2 v_tex;
  void main() {
    vec4 color = texture2D(u_tex, v_tex);
    gl_FragColor = vec4(color.rgb * u_brightness, color.a);
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(msg);
  }
  return shader;
}

export class AdaptiveVideoRenderer {
  /**
   * @param {HTMLVideoElement} video
   * @param {HTMLCanvasElement} canvas
   * @param {object} [opts]
   * @param {'auto'|'webgl'|'bitmaprenderer'|'2d-rvfc'} [opts.mode='auto']
   * @param {number} [opts.brightness=1]
   * @param {(tier: string) => void} [opts.onTierChange]
   */
  constructor(video, canvas, opts = {}) {
    this.video = video;
    this.canvas = canvas;
    this.preferredMode = opts.mode || 'auto';
    this.brightness = typeof opts.brightness === 'number' ? opts.brightness : 1.0;
    this.onTierChange = typeof opts.onTierChange === 'function' ? opts.onTierChange : null;

    this.activeTier = null;
    this.running = false;
    this.cbId = null;
    this.useRvfc = false;
    this.destroyed = false;

    // Context handles
    this.gl = null;
    this.glProgram = null;
    this.glTexture = null;
    this.glBuffer = null;
    this.glBrightnessLoc = null;
    this.glTextureReady = false;

    this.bitmapCtx = null;
    this.ctx2d = null;
    this.bitmapBusy = false;

    // Bound handlers for context loss / restore
    this._onContextLost = (e) => {
      e.preventDefault();
      this.stop();
    };
    this._onContextRestored = () => {
      if (this.destroyed) return;
      this.initContext(this.preferredMode);
      if (!this.video.paused && !this.video.ended) this.start();
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored);

    this.initContext(this.preferredMode);
  }

  /** Detect and initialize the best available rendering context. */
  initContext(mode = 'auto') {
    this.preferredMode = mode;
    this._cleanupGl();
    this.bitmapCtx = null;
    this.ctx2d = null;
    this.glTextureReady = false;

    const order =
      mode === 'webgl' ? ['webgl', 'bitmaprenderer', '2d-rvfc']
      : mode === 'bitmaprenderer' ? ['bitmaprenderer', '2d-rvfc']
      : mode === '2d-rvfc' ? ['2d-rvfc']
      : ['webgl', 'bitmaprenderer', '2d-rvfc'];

    for (const tier of order) {
      if (tier === 'webgl' && this._tryInitWebGL()) {
        this.activeTier = 'webgl';
        break;
      }
      if (tier === 'bitmaprenderer' && this._tryInitBitmap()) {
        this.activeTier = 'bitmaprenderer';
        break;
      }
      if (tier === '2d-rvfc' && this._tryInit2D()) {
        this.activeTier = '2d-rvfc';
        break;
      }
    }

    if (this.onTierChange) this.onTierChange(this.activeTier || 'none');
    return this.activeTier;
  }

  _tryInitWebGL() {
    try {
      const attrs = { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
      const gl = this.canvas.getContext('webgl2', attrs) || this.canvas.getContext('webgl', attrs);
      if (!gl) return false;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return false;
      }

      gl.useProgram(prog);

      // Fullscreen quad: (x, y, u, v) with flipped V so video renders upright
      const verts = new Float32Array([
        -1, -1, 0, 1,
         1, -1, 1, 1,
        -1,  1, 0, 0,
         1,  1, 1, 0
      ]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      const texLoc = gl.getAttribLocation(prog, 'a_tex');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(texLoc);
      gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const brightnessLoc = gl.getUniformLocation(prog, 'u_brightness');
      gl.uniform1f(brightnessLoc, this.brightness);

      this.gl = gl;
      this.glProgram = prog;
      this.glBuffer = buf;
      this.glTexture = tex;
      this.glBrightnessLoc = brightnessLoc;
      return true;
    } catch {
      this._cleanupGl();
      return false;
    }
  }

  _tryInitBitmap() {
    try {
      if (typeof createImageBitmap !== 'function') return false;
      const ctx = this.canvas.getContext('bitmaprenderer');
      if (!ctx) return false;
      this.bitmapCtx = ctx;
      return true;
    } catch {
      return false;
    }
  }

  _tryInit2D() {
    try {
      const ctx = this.canvas.getContext('2d', { alpha: false });
      if (!ctx) return false;
      this.ctx2d = ctx;
      return true;
    } catch {
      return false;
    }
  }

  setBrightness(value) {
    const v = Math.max(0.1, Math.min(1.5, Number(value) || 1.0));
    this.brightness = v;
    if (this.gl && this.glBrightnessLoc) {
      this.gl.useProgram(this.glProgram);
      this.gl.uniform1f(this.glBrightnessLoc, v);
      if (this.glTextureReady) this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  getActiveTier() {
    return this.activeTier;
  }

  start() {
    if (this.destroyed || this.running) return;
    this.running = true;
    this._scheduleNext();
  }

  stop() {
    this.running = false;
    if (this.cbId !== null) {
      if (this.useRvfc && typeof this.video.cancelVideoFrameCallback === 'function') {
        try { this.video.cancelVideoFrameCallback(this.cbId); } catch { /* ignore */ }
      } else {
        cancelAnimationFrame(this.cbId);
      }
      this.cbId = null;
    }
  }

  _scheduleNext() {
    if (!this.running || this.destroyed) return;
    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.useRvfc = true;
      this.cbId = this.video.requestVideoFrameCallback(this._onFrame);
    } else {
      this.useRvfc = false;
      this.cbId = requestAnimationFrame(this._onFrame);
    }
  }

  _syncCanvasSize() {
    const vw = this.video.videoWidth || 0;
    const vh = this.video.videoHeight || 0;
    if (!vw || !vh) return false;
    if (this.canvas.width !== vw || this.canvas.height !== vh) {
      this.canvas.width = vw;
      this.canvas.height = vh;
      this.glTextureReady = false;
      if (this.gl) this.gl.viewport(0, 0, vw, vh);
    }
    return true;
  }

  _fallbackToNative() {
    this.stop();
    if (this.onTierChange) this.onTierChange('fallback-native');
  }

  _onFrame = () => {
    if (!this.running || this.destroyed) return;

    if (this.video.readyState >= this.video.HAVE_CURRENT_DATA && this._syncCanvasSize()) {
      try {
        if (this.activeTier === 'webgl' && this.gl) {
          const gl = this.gl;
          gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
          // Use texImage2D every frame for better compatibility on car head-unit GPUs
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.video);
          this.glTextureReady = true;
          gl.uniform1f(this.glBrightnessLoc, this.brightness);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          const err = gl.getError();
          if (err !== gl.NO_ERROR) {
            throw new Error(`WebGL error ${err}`);
          }
        } else if (this.activeTier === 'bitmaprenderer' && this.bitmapCtx && !this.bitmapBusy) {
          this.bitmapBusy = true;
          createImageBitmap(this.video)
            .then((bitmap) => {
              if (!this.destroyed && this.bitmapCtx) {
                this.bitmapCtx.transferFromImageBitmap(bitmap);
              }
              bitmap.close();
            })
            .catch(() => {
              // CORS-tainted or unsupported video frame in ImageBitmap: fall back to native video
              if (!this.destroyed) this._fallbackToNative();
            })
            .finally(() => {
              this.bitmapBusy = false;
            });
        } else if (this.activeTier === '2d-rvfc' && this.ctx2d) {
          this.ctx2d.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
        }
      } catch {
        // Likely a CORS-tainted video frame or GPU upload failure: fall back gracefully
        this._fallbackToNative();
        return;
      }
    }

    this._scheduleNext();
  };

  _cleanupGl() {
    if (!this.gl) return;
    try {
      if (this.glTexture) this.gl.deleteTexture(this.glTexture);
      if (this.glBuffer) this.gl.deleteBuffer(this.glBuffer);
      if (this.glProgram) this.gl.deleteProgram(this.glProgram);
    } catch { /* ignore */ }
    this.gl = null;
    this.glTexture = null;
    this.glBuffer = null;
    this.glProgram = null;
    this.glBrightnessLoc = null;
    this.glTextureReady = false;
  }

  destroy() {
    this.destroyed = true;
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    this._cleanupGl();
    this.bitmapCtx = null;
    this.ctx2d = null;
  }
}
