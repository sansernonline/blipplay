// JSMpeg Stream Bridge for Driving Mode (bypasses <video> blocking on car browsers)
// - YouTube resolver: youtubei.js (Innertube API natively in Node.js — ~0.3-1s)
// - Codec policy: forces H.264 (avc1) video + AAC (mp4a) audio to avoid slow CPU AV1 decoding
// - Progressive Temp File Buffer: downloads once via Node fetch() into /tmp/blipplay-stream-cache
//   and feeds ffmpeg simultaneously, enabling ~0.2-0.5s local-disk seeks & pause/resume
// - Queue Pre-warming: POST /api/stream/prewarm caches the next clip in background
// - Video + Audio (muxed single stream for lip-sync): ffmpeg -> MPEG1-TS (mpeg1video + mp2) over WebSocket (/ws/video)
// - Legacy audio-only endpoint (/api/stream/audio) kept for compatibility
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync } from 'node:fs';
import { open, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { ProxyAgent, fetch as undiciFetch } from 'undici';
import { createLogger } from './logger.js';

const log = createLogger('stream-bridge');

const CACHE_DIR = join(tmpdir(), 'blipplay-stream-cache');
const IS_RENDER = Boolean(process.env.RENDER);
const YT_META_TTL_MS = 25 * 60 * 1000;
const MAX_META_CACHE_ENTRIES = 100;
const CLIENT_BACKOFF_MS = 10 * 60 * 1000;
const MAX_CACHE_BYTES = (Number(process.env.STREAM_CACHE_MAX_MB) || (IS_RENDER ? 60 : 120)) * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = (Number(process.env.STREAM_CACHE_MAX_VIDEO_MB) || (IS_RENDER ? 55 : 85)) * 1024 * 1024;
const MAX_CACHE_ENTRIES = IS_RENDER ? 4 : 6;
const TEMP_CACHE_IDLE_TTL_MS = (Number(process.env.STREAM_CACHE_IDLE_MIN) || 5) * 60 * 1000;
const MAX_CONCURRENT_STREAMS = Math.max(1, Number(process.env.MAX_CONCURRENT_STREAMS) || (IS_RENDER ? 3 : 6));
const FFMPEG_THREADS = process.env.FFMPEG_THREADS !== undefined && process.env.FFMPEG_THREADS !== ''
  ? String(Math.max(0, Number(process.env.FFMPEG_THREADS) || 0))
  : (IS_RENDER ? '2' : '0');

const FETCH_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CLIENT_UA = {
  IOS: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
  ANDROID: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14)',
  ANDROID_VR: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1)',
  MWEB: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  TV: FETCH_USER_AGENT,
  TV_EMBEDDED: FETCH_USER_AGENT,
  WEB_EMBEDDED: FETCH_USER_AGENT,
  WEB: FETCH_USER_AGENT
};

const QUALITY_PRESETS = {
  360:  { height: 360,  width: 640,  bitrate: '900k',  fps: '30' },
  480:  { height: 480,  width: 854,  bitrate: '1200k', fps: '30' },
  720:  { height: 720,  width: 1280, bitrate: '2000k', fps: '30' },
  1080: { height: 1080, width: 1920, bitrate: '3200k', fps: '30' }
};

function pickMpeg1Fps(sourceFps) {
  const f = Number(sourceFps) || 0;
  if (f >= 23 && f <= 24.5) return '24';
  if (f > 24.5 && f <= 26) return '25';
  return '30';
}

function bitrateForWidth(width, fallbackBitrate) {
  if (width <= 640) return '900k';
  if (width <= 854) return '1200k';
  if (width <= 1280) return '2000k';
  return fallbackBitrate || '3200k';
}

const ytMetaCache = new Map();     // `${videoId}::${height}` -> resolved info (LRU-capped at MAX_META_CACHE_ENTRIES)
const ytMetaInflight = new Map();  // `${videoId}::${height}` -> Promise
const tempFileCache = new Map();   // fileKey -> TempFileEntry
const clientBackoffUntil = new Map(); // clientName -> epoch ms (skip repeatedly failing clients first)
const activeStreams = new Map();   // ws -> { clientId, startedAt, close }

function setMetaCache(key, value) {
  if (ytMetaCache.has(key)) ytMetaCache.delete(key);
  ytMetaCache.set(key, value);
  while (ytMetaCache.size > MAX_META_CACHE_ENTRIES) {
    const oldestKey = ytMetaCache.keys().next().value;
    ytMetaCache.delete(oldestKey);
  }
}

export function getYtProxyUrl() {
  return String(process.env.YT_PROXY_URL || '').trim();
}

export function redactProxyUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.username || u.password) {
      u.username = '***';
      u.password = '';
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    return '***';
  }
}

let cachedProxyUrl = '';
let cachedProxyAgent = null;

function getYtProxyAgent() {
  const proxyUrl = getYtProxyUrl();
  if (!proxyUrl) return null;
  if (cachedProxyAgent && cachedProxyUrl === proxyUrl) return cachedProxyAgent;
  cachedProxyUrl = proxyUrl;
  cachedProxyAgent = new ProxyAgent({ uri: proxyUrl });
  log.info('Configured YouTube outbound proxy', { proxy: redactProxyUrl(proxyUrl) });
  return cachedProxyAgent;
}

async function ytFetch(input, init = {}) {
  const dispatcher = getYtProxyAgent();
  if (!dispatcher) return fetch(input, init);
  return undiciFetch(input, { ...init, dispatcher });
}

export function getStreamStats() {
  let cacheBytes = 0;
  for (const e of tempFileCache.values()) cacheBytes += e.bytesWritten || 0;
  return {
    activeStreams: activeStreams.size,
    maxConcurrentStreams: MAX_CONCURRENT_STREAMS,
    ffmpegThreads: FFMPEG_THREADS,
    proxyConfigured: Boolean(getYtProxyUrl()),
    cookieConfigured: Boolean(process.env.YT_COOKIE),
    metaCacheEntries: ytMetaCache.size,
    tempCacheEntries: tempFileCache.size,
    tempCacheMB: Number((cacheBytes / 1048576).toFixed(1))
  };
}

// Sweep idle temp cache files every 60s so Render tmpfs/disk stays lean
const idleSweepTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, e] of tempFileCache.entries()) {
    if (e.activeReaders === 0 && e.status !== 'downloading' && (now - e.lastAccess) > TEMP_CACHE_IDLE_TTL_MS) {
      tempFileCache.delete(k);
      unlink(e.filePath).catch(() => {});
    }
  }
  for (const [k, v] of ytMetaCache.entries()) {
    if (v.expiresAt <= now) ytMetaCache.delete(k);
  }
}, 60 * 1000);
if (typeof idleSweepTimer.unref === 'function') idleSweepTimer.unref();

let innertubePromise = null;
let ffmpegCheckPromise = null;
let ffmpegBurstPromise = null;
let activePrewarmKey = null;
let lastWorkingClient = null;

try {
  mkdirSync(CACHE_DIR, { recursive: true });
} catch { /* ignore */ }

export function clampSeekStart(startSec, durationSec = 0, isLive = false) {
  const s = Math.max(0, Math.floor(Number(startSec) || 0));
  if (isLive) return 0;
  const dur = Number(durationSec) || 0;
  if (dur <= 0) return s;
  if (dur <= 5) return 0;
  return Math.min(s, Math.floor(dur - 3));
}

function getQualityPreset(qParam) {
  const q = Number(qParam);
  if (q === 360) return QUALITY_PRESETS[360];
  if (q === 720) return QUALITY_PRESETS[720];
  if (q === 1080) return QUALITY_PRESETS[1080];
  return QUALITY_PRESETS[480];
}

export function getFormatQuality(fmt) {
  const lbl = String(fmt?.quality_label || '');
  const m = lbl.match(/(\d{3,4})p/i);
  if (m) return Number(m[1]);
  const w = Number(fmt?.width) || 0;
  const h = Number(fmt?.height) || 0;
  if (w >= 1900) return 1080;
  if (w >= 1260) return 720;
  if (w >= 840) return 480;
  return h;
}

function extractVideoId(target) {
  if (!target) return '';
  const trimmed = String(target).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (u.hostname.includes('youtu.be')) {
      const seg = u.pathname.replace(/^\/+/, '').slice(0, 11);
      if (/^[A-Za-z0-9_-]{11}$/.test(seg)) return seg;
    }
  } catch { /* ignore */ }
  return trimmed;
}

function safeKill(proc) {
  if (!proc || proc.killed) return;
  try { proc.kill('SIGTERM'); } catch { /* ignore */ }
  setTimeout(() => {
    try { if (!proc.killed) proc.kill('SIGKILL'); } catch { /* ignore */ }
  }, 1500);
}

function cleanFetchHeaders(userAgent = FETCH_USER_AGENT) {
  // Deliberately omit Accept-Encoding so streams arrive uncompressed for ffmpeg
  const headers = {
    'User-Agent': userAgent || FETCH_USER_AGENT,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9'
  };
  if (process.env.YT_COOKIE) headers.Cookie = process.env.YT_COOKIE;
  return headers;
}

function checkFfmpegAvailable() {
  if (!ffmpegCheckPromise) {
    ffmpegCheckPromise = new Promise((resolve) => {
      const p = spawn('ffmpeg', ['-version']);
      p.on('error', () => resolve(false));
      p.on('close', (code) => resolve(code === 0));
    });
  }
  return ffmpegCheckPromise;
}

function checkFfmpegBurstSupport() {
  if (!ffmpegBurstPromise) {
    ffmpegBurstPromise = new Promise((resolve) => {
      let out = '';
      const p = spawn('ffmpeg', ['-h', 'full']);
      p.stdout.on('data', (d) => { out += d.toString(); });
      p.stderr.on('data', (d) => { out += d.toString(); });
      p.on('error', () => resolve(false));
      p.on('close', () => resolve(out.includes('readrate_initial_burst')));
    });
  }
  return ffmpegBurstPromise;
}

async function getInnertube() {
  if (!innertubePromise) {
    innertubePromise = (async () => {
      let yti;
      try {
        yti = await import('youtubei.js');
      } catch {
        throw new Error('ยังไม่ได้ติดตั้ง youtubei.js (กรุณารัน npm install)');
      }
      try {
        if (yti.Log?.setLevel) yti.Log.setLevel(yti.Log.Level?.NONE ?? 0);
      } catch { /* ignore */ }

      // Required by youtubei.js v15+ to decipher YouTube signature_cipher & n-parameter
      if (yti.Platform?.shim) {
        yti.Platform.shim.eval = async (data, env) => {
          if (typeof data === 'string') {
            return new Function(data)();
          }
          const properties = [];
          if (env?.n) {
            properties.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
          }
          if (env?.sig) {
            properties.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
          }
          const code = `${data.output}\nreturn { ${properties.join(', ')} }`;
          return new Function(code)();
        };
      }

      const { Innertube } = yti;
      const proxyAgent = getYtProxyAgent();
      return Innertube.create({
        retrieve_player: true,
        generate_session_locally: true,
        ...(proxyAgent ? { fetch: (input, init) => ytFetch(input, init) } : {}),
        ...(process.env.YT_COOKIE ? { cookie: process.env.YT_COOKIE } : {}),
        ...(process.env.YT_PO_TOKEN ? { po_token: process.env.YT_PO_TOKEN } : {}),
        ...(process.env.YT_VISITOR_DATA ? { visitor_data: process.env.YT_VISITOR_DATA } : {})
      });
    })().catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

function isH264(fmt) {
  return /avc1/i.test(String(fmt?.mime_type || ''));
}

function isAv1(fmt) {
  return /av01/i.test(String(fmt?.mime_type || ''));
}

function isVideoFormat(fmt) {
  return Boolean(fmt?.has_video || /^video\//i.test(String(fmt?.mime_type || '')));
}

function isAudioOnlyFormat(fmt) {
  const mime = String(fmt?.mime_type || '');
  return Boolean((fmt?.has_audio && !fmt?.has_video) || /^audio\//i.test(mime));
}

function pickBestVideoFormat(formats, maxHeight) {
  const videos = formats.filter(isVideoFormat);
  if (!videos.length) return null;

  const withinHeight = videos.filter((f) => {
    const q = getFormatQuality(f);
    return q > 0 && q <= maxHeight;
  });
  const pool = withinHeight.length
    ? withinHeight
    : [...videos].sort((a, b) => (getFormatQuality(a) || 9999) - (getFormatQuality(b) || 9999)).slice(0, 4);

  const score = (f) => {
    const q = getFormatQuality(f);
    const fps = Number(f.fps) || 30;
    const br = Number(f.bitrate) || 0;
    const h264Bonus = isH264(f) ? 100_000_000 : (!isAv1(f) ? 10_000_000 : 0);
    const fpsPenalty = fps > 35 ? -50_000 : 0; // prefer <=30fps for faster CPU transcode
    // Quality tier dominates over codec so 1080p/720p is picked first, then H.264 wins within that tier
    return q * 1_000_000_000 + h264Bonus + fpsPenalty + Math.min(br, 10_000_000) / 1000;
  };

  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

function pickBestAudioFormat(adaptiveFormats, muxedFormats) {
  const audios = adaptiveFormats.filter(isAudioOnlyFormat);
  if (audios.length) {
    const score = (f) => {
      const mime = String(f.mime_type || '');
      const br = Number(f.bitrate) || 0;
      const mp4Bonus = /audio\/mp4|mp4a/i.test(mime) ? 10_000_000 : 0;
      // Sweet spot around 128-160 kbps for fast download & clean MP3 transcode
      const brScore = br <= 180000 ? br : 180000 - (br - 180000) * 0.1;
      return mp4Bonus + brScore;
    };
    return [...audios].sort((a, b) => score(b) - score(a))[0];
  }
  return muxedFormats.find((f) => f?.has_audio) || null;
}

async function decipherFormatUrl(fmt, player, clientLabel = 'WEB') {
  if (!fmt) return { url: null, err: 'no format' };
  let lastErr = null;
  if (typeof fmt.decipher === 'function' && player) {
    try {
      const url = await fmt.decipher(player);
      if (url) return { url, err: null };
    } catch (err) {
      lastErr = err?.message || String(err);
      log.warn('Format decipher failed', { client: clientLabel, itag: fmt.itag, err: lastErr });
    }
  }
  if (fmt.url) return { url: fmt.url, err: null };
  return { url: null, err: lastErr || 'format has no url/decipherable cipher' };
}

/**
 * Probe a candidate stream URL with an unbounded GET (cancelling the body right after headers)
 * so YouTube clients that allow 2-byte probes (e.g., IOS without PO token) but return HTTP 403
 * on full streams are rejected immediately before caching or piping to ffmpeg.
 */
async function probeStreamUrl(url, userAgent) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 6000);
  try {
    const headers = cleanFetchHeaders(userAgent);
    const resp = await ytFetch(url, { headers, signal: ac.signal });
    const status = resp.status;
    try { await resp.body?.cancel(); } catch { /* ignore */ }
    ac.abort();
    return { ok: resp.ok, status };
  } catch (err) {
    return { ok: false, status: err?.name === 'AbortError' ? 'timeout' : (err?.message || 'fetch_error') };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveYtFormats(target, height, { forceRefresh = false } = {}) {
  const videoId = extractVideoId(target);
  if (!videoId) throw new Error('ไม่พบรหัสวิดีโอ YouTube');

  const key = `${videoId}::${height}`;
  if (!forceRefresh) {
    const cached = ytMetaCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached;
    if (ytMetaInflight.has(key)) return ytMetaInflight.get(key);
  }

  const p = (async () => {
    const yt = await getInnertube();
    const player = yt.session?.player;

    // Try clients in order of real HD DASH reliability.
    // Every candidate URL is verified with a full-stream header probe (no Range) so PO-token gated
    // URLs (e.g. IOS 403 on full GET) are skipped cleanly; any lower-res match (e.g. MWEB 360p muxed)
    // is kept as lowResBackup while checking remaining clients for real 720p/1080p DASH.
    const baseClients = ['ANDROID_VR', 'TV', 'TV_EMBEDDED', 'IOS', 'MWEB', 'WEB', 'WEB_EMBEDDED', 'ANDROID'];
    const orderedBase = lastWorkingClient
      ? [lastWorkingClient, ...baseClients.filter((c) => c !== lastWorkingClient)]
      : baseClients;
    const nowMs = Date.now();
    // Try healthy clients first, and keep backed-off clients as a tail fallback so we never waste CPU re-probing broken ones on every clip
    const healthyClients = orderedBase.filter((c) => (clientBackoffUntil.get(c) || 0) <= nowMs);
    const backedOffClients = orderedBase.filter((c) => (clientBackoffUntil.get(c) || 0) > nowMs);
    const clients = [...healthyClients, ...backedOffClients];

    let hlsBackup = null;
    let lowResBackup = null;
    const errors = [];

    for (const clientName of clients) {
      // If we already found a working stream (e.g. MWEB 360p) and only backed-off clients remain, stop early!
      if (lowResBackup && (clientBackoffUntil.get(clientName) || 0) > nowMs) break;
      try {
        const info = await yt.getBasicInfo(videoId, { client: clientName });
        const status = info?.playability_status?.status;
        const sd = info?.streaming_data;
        if (!sd) {
          const reason = info?.playability_status?.reason || status || 'no streaming_data';
          errors.push(`${clientName}: ${reason}`);
          if (/LOGIN_REQUIRED|bot/i.test(String(reason))) {
            clientBackoffUntil.set(clientName, Date.now() + CLIENT_BACKOFF_MS);
          }
          continue;
        }

        const durationSec = Number(info.basic_info?.duration) || 0;
        const isLive = Boolean(info.basic_info?.is_live || (info.basic_info?.is_live_content && !durationSec));
        const userAgent = CLIENT_UA[clientName] || FETCH_USER_AGENT;

        // Probe HLS manifest if present (IOS HLS often works with HTTP 200 even when adaptive 403s)
        if (sd.hls_manifest_url && !hlsBackup) {
          const hlsProbe = await probeStreamUrl(sd.hls_manifest_url, userAgent, { isManifest: true });
          if (hlsProbe.ok) {
            hlsBackup = {
              videoId,
              height,
              clientName,
              userAgent,
              videoUrl: sd.hls_manifest_url,
              audioUrl: sd.hls_manifest_url,
              videoSize: 0,
              audioSize: 0,
              sharedMuxed: true,
              codec: 'hls',
              durationSec,
              isLive,
              isHls: true,
              expiresAt: Date.now() + YT_META_TTL_MS
            };
          } else {
            errors.push(`${clientName}(hls): HTTP ${hlsProbe.status}`);
          }
        }

        const adaptive = Array.isArray(sd.adaptive_formats) ? sd.adaptive_formats : [];
        const muxed = Array.isArray(sd.formats) ? sd.formats : [];

        // Try best DASH pair first, then muxed progressive fallback on the same client
        const vBest = pickBestVideoFormat([...adaptive, ...muxed], height);
        const aBest = pickBestAudioFormat(adaptive, muxed) || vBest;
        const muxedBest = pickBestVideoFormat(muxed, height);

        const candidates = [];
        if (vBest) candidates.push({ vFmt: vBest, aFmt: aBest, tag: 'dash' });
        if (muxedBest && muxedBest !== vBest) candidates.push({ vFmt: muxedBest, aFmt: muxedBest, tag: 'muxed' });

        let clientHadWorkingCandidate = false;
        for (const cand of candidates) {
          const vDec = await decipherFormatUrl(cand.vFmt, player, clientName);
          if (!vDec.url) {
            errors.push(`${clientName}(${cand.tag}): ${vDec.err}`);
            continue;
          }

          const vProbe = await probeStreamUrl(vDec.url, userAgent);
          if (!vProbe.ok) {
            errors.push(`${clientName}(${cand.tag}-v): HTTP ${vProbe.status}`);
            continue;
          }

          let audioUrl = vDec.url;
          let aSize = Number(cand.vFmt?.content_length) || 0;
          if (cand.aFmt && cand.aFmt !== cand.vFmt) {
            const aDec = await decipherFormatUrl(cand.aFmt, player, clientName);
            if (aDec.url) {
              const aProbe = await probeStreamUrl(aDec.url, userAgent);
              if (aProbe.ok) {
                audioUrl = aDec.url;
                aSize = Number(cand.aFmt?.content_length) || 0;
              } else {
                errors.push(`${clientName}(${cand.tag}-a): HTTP ${aProbe.status}`);
                // Video-only without audio is unusable; try next candidate
                if (!cand.vFmt?.has_audio) continue;
              }
            } else if (!cand.vFmt?.has_audio) {
              continue;
            }
          }

          clientHadWorkingCandidate = true;
          clientBackoffUntil.delete(clientName);
          const mime = String(cand.vFmt?.mime_type || '');
          const codec = /avc1/i.test(mime) ? 'h264' : (/vp9|vp09/i.test(mime) ? 'vp9' : (/av01/i.test(mime) ? 'av1' : 'video'));
          const actualQuality = getFormatQuality(cand.vFmt) || height;
          const sourceWidth = Number(cand.vFmt?.width) || 0;
          const sourceHeight = Number(cand.vFmt?.height) || 0;
          const availableQualities = [...new Set(
            [...adaptive, ...muxed]
              .filter(isVideoFormat)
              .map(getFormatQuality)
              .filter((q) => [360, 480, 720, 1080].includes(q))
          )].sort((a, b) => a - b);

          const entry = {
            videoId,
            height,
            actualQuality,
            sourceWidth,
            sourceHeight,
            sourceFps: Number(cand.vFmt?.fps) || 0,
            availableQualities,
            clientName,
            userAgent,
            videoUrl: vDec.url,
            audioUrl,
            videoSize: Number(cand.vFmt?.content_length) || 0,
            audioSize: aSize,
            sharedMuxed: vDec.url === audioUrl,
            codec,
            durationSec,
            isLive,
            isHls: false,
            expiresAt: Date.now() + YT_META_TTL_MS
          };

          // If this client only gave us a lower resolution (e.g., MWEB 360p muxed when 720p/1080p was requested),
          // save it as a fallback and keep checking other clients for real HD DASH.
          if (actualQuality < height && (!lowResBackup || actualQuality > lowResBackup.actualQuality)) {
            lowResBackup = entry;
            continue;
          }

          lastWorkingClient = clientName;
          setMetaCache(key, entry);
          log.info('Resolved & verified YouTube stream via youtubei.js', {
            videoId,
            client: clientName,
            kind: cand.tag,
            requestedQ: height,
            actualQ: actualQuality,
            sourceRes: sourceWidth && sourceHeight ? `${sourceWidth}x${sourceHeight}` : null,
            codec,
            durationSec,
            isLive,
            videoMB: entry.videoSize ? Number((entry.videoSize / 1048576).toFixed(1)) : null
          });
          return entry;
        }
        if (!clientHadWorkingCandidate) {
          clientBackoffUntil.set(clientName, Date.now() + CLIENT_BACKOFF_MS);
        }
      } catch (err) {
        errors.push(`${clientName}: ${err?.message || err}`);
        clientBackoffUntil.set(clientName, Date.now() + CLIENT_BACKOFF_MS);
      }
    }

    if (lowResBackup) {
      setMetaCache(key, lowResBackup);
      log.info('Resolved YouTube stream via lower-resolution fallback', {
        videoId,
        client: lowResBackup.clientName,
        requestedQ: height,
        actualQ: lowResBackup.actualQuality,
        sourceRes: lowResBackup.sourceWidth && lowResBackup.sourceHeight ? `${lowResBackup.sourceWidth}x${lowResBackup.sourceHeight}` : null
      });
      return lowResBackup;
    }

    if (hlsBackup) {
      setMetaCache(key, hlsBackup);
      log.info('Resolved & verified YouTube HLS fallback via youtubei.js', {
        videoId,
        client: hlsBackup.clientName,
        durationSec: hlsBackup.durationSec
      });
      return hlsBackup;
    }

    const detail = errors.slice(0, 4).join(' | ');
    const allIp403 = errors.length > 0 && errors.every((e) => /youtubei\/v1\/player.*403|status code 403/i.test(e));
    log.warn('All youtubei.js clients failed or returned 403', {
      videoId,
      proxyConfigured: Boolean(getYtProxyUrl()),
      cookieConfigured: Boolean(process.env.YT_COOKIE),
      errors
    });
    if (allIp403) {
      throw new Error('YouTube บล็อก IP เซิร์ฟเวอร์คลาวด์ (HTTP 403) — แตะ "สลับเป็นโหมดอัตโนมัติ" เพื่อดูต่อ หรือตั้งค่า YT_PROXY_URL / YT_COOKIE บนเซิร์ฟเวอร์');
    }
    throw new Error(`ไม่สามารถดึงสตรีม YouTube ได้ (${detail || 'HTTP 403 ทุก client'})`);
  })().finally(() => {
    ytMetaInflight.delete(key);
  });

  ytMetaInflight.set(key, p);
  return p;
}

// ==============================================================================
// Progressive Temp File Buffer (/tmp/blipplay-stream-cache)
// ==============================================================================
async function evictTempCacheIfNeeded(incomingBytes = 0) {
  let total = incomingBytes;
  for (const e of tempFileCache.values()) {
    total += e.bytesWritten || e.totalBytes || 0;
  }
  if (tempFileCache.size < MAX_CACHE_ENTRIES && total <= MAX_CACHE_BYTES) return;

  const candidates = [...tempFileCache.values()]
    .filter((e) => e.activeReaders === 0 && e.status !== 'downloading')
    .sort((a, b) => a.lastAccess - b.lastAccess);

  for (const victim of candidates) {
    if (tempFileCache.size < MAX_CACHE_ENTRIES && total <= MAX_CACHE_BYTES) break;
    tempFileCache.delete(victim.key);
    total -= victim.bytesWritten || victim.totalBytes || 0;
    await unlink(victim.filePath).catch(() => {});
  }
}

async function ensureTempFile(fileKey, url, expectedBytes = 0, userAgent = FETCH_USER_AGENT) {
  if (expectedBytes > MAX_SINGLE_FILE_BYTES) return null;

  const existing = tempFileCache.get(fileKey);
  if (existing) {
    existing.lastAccess = Date.now();
    if (existing.status === 'ready' && existsSync(existing.filePath)) return existing;
    if (existing.status === 'downloading') return existing;
    tempFileCache.delete(fileKey);
  }

  await evictTempCacheIfNeeded(expectedBytes);
  mkdirSync(CACHE_DIR, { recursive: true });

  const safeKey = fileKey.replace(/[^A-Za-z0-9_-]/g, '_');
  // simple: unique timestamp suffix avoids Windows EPERM/EBUSY lock collisions after cache eviction
  const filePath = join(CACHE_DIR, `${safeKey}_${Date.now().toString(36)}.bin`);
  const ac = new AbortController();

  // Verify HTTP response headers BEFORE creating the background pump
  const resp = await ytFetch(url, { headers: cleanFetchHeaders(userAgent), signal: ac.signal });
  if (!resp.ok || !resp.body) {
    ac.abort();
    throw new Error(`YouTube stream HTTP ${resp.status}`);
  }

  const contentLen = Number(resp.headers.get('content-length')) || expectedBytes || 0;
  if (contentLen > MAX_SINGLE_FILE_BYTES) {
    ac.abort();
    return null;
  }

  const emitter = new EventEmitter();
  emitter.setMaxListeners(20);

  const entry = {
    key: fileKey,
    filePath,
    status: 'downloading',
    bytesWritten: 0,
    totalBytes: contentLen,
    lastAccess: Date.now(),
    activeReaders: 0,
    emitter,
    abortController: ac,
    error: null,
    donePromise: null
  };

  let fh = await open(filePath, 'w');
  tempFileCache.set(fileKey, entry);

  entry.donePromise = (async () => {
    try {
      let offset = 0;
      const reader = resp.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        if (offset + buf.length > MAX_SINGLE_FILE_BYTES) {
          ac.abort();
          throw new Error('Stream exceeds local temp cache limit');
        }
        await fh.write(buf, 0, buf.length, offset);
        offset += buf.length;
        entry.bytesWritten = offset;
        entry.lastAccess = Date.now();
        emitter.emit('progress');
      }
      await fh.close();
      fh = null;
      if (contentLen > 0 && offset < contentLen * 0.95) {
        throw new Error(`Incomplete temp download (${offset}/${contentLen} bytes)`);
      }
      entry.status = 'ready';
      entry.totalBytes = offset;
      emitter.emit('progress');
      return filePath;
    } catch (err) {
      if (fh) await fh.close().catch(() => {});
      entry.status = 'error';
      entry.error = err;
      tempFileCache.delete(fileKey);
      await unlink(filePath).catch(() => {});
      emitter.emit('progress');
      throw err;
    }
  })();

  // Prevent unhandled rejection when caller isn't awaiting donePromise directly
  entry.donePromise.catch(() => {});
  return entry;
}

async function pipeProgressiveFileToStdin(entry, stdin, isAborted) {
  entry.activeReaders += 1;
  entry.lastAccess = Date.now();
  let fh = null;
  try {
    fh = await open(entry.filePath, 'r');
    const buf = Buffer.allocUnsafe(65536);
    let pos = 0;

    while (!isAborted()) {
      const avail = entry.bytesWritten - pos;
      if (avail > 0) {
        const toRead = Math.min(buf.length, avail);
        const { bytesRead } = await fh.read(buf, 0, toRead, pos);
        if (bytesRead > 0) {
          pos += bytesRead;
          entry.lastAccess = Date.now();
          if (stdin.destroyed || stdin.writableEnded) break;
          const ok = stdin.write(Buffer.from(buf.subarray(0, bytesRead)));
          if (!ok && !isAborted()) {
            await new Promise((resolve) => {
              const onDone = () => {
                stdin.off('drain', onDone);
                stdin.off('close', onDone);
                stdin.off('error', onDone);
                resolve();
              };
              stdin.once('drain', onDone);
              stdin.once('close', onDone);
              stdin.once('error', onDone);
            });
          }
          continue;
        }
      }
      if (entry.status === 'ready') break;
      if (entry.status === 'error') throw entry.error || new Error('Temp buffer download failed');

      await new Promise((resolve) => {
        const timer = setTimeout(onProg, 500);
        function onProg() {
          clearTimeout(timer);
          entry.emitter.off('progress', onProg);
          resolve();
        }
        entry.emitter.once('progress', onProg);
      });
    }
  } finally {
    entry.activeReaders = Math.max(0, entry.activeReaders - 1);
    if (fh) await fh.close().catch(() => {});
    try { if (!stdin.destroyed && !stdin.writableEnded) stdin.end(); } catch { /* ignore */ }
  }
}

async function pipeFetchToStdin(url, stdin, isAborted, userAgent = FETCH_USER_AGENT) {
  const ac = new AbortController();
  try {
    const resp = await ytFetch(url, { headers: cleanFetchHeaders(userAgent), signal: ac.signal });
    if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
    const reader = resp.body.getReader();
    while (!isAborted()) {
      const { done, value } = await reader.read();
      if (done) break;
      if (stdin.destroyed || stdin.writableEnded) break;
      const ok = stdin.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      if (!ok && !isAborted()) {
        await new Promise((resolve) => {
          const onDone = () => {
            stdin.off('drain', onDone);
            stdin.off('close', onDone);
            stdin.off('error', onDone);
            resolve();
          };
          stdin.once('drain', onDone);
          stdin.once('close', onDone);
          stdin.once('error', onDone);
        });
      }
    }
  } finally {
    ac.abort();
    try { if (!stdin.destroyed && !stdin.writableEnded) stdin.end(); } catch { /* ignore */ }
  }
}

async function prepareYouTubeBuffer(videoId, height) {
  const hasFfmpeg = await checkFfmpegAvailable();
  if (!hasFfmpeg) {
    throw new Error('ไม่พบ ffmpeg บนเซิร์ฟเวอร์ (กรุณาติดตั้ง ffmpeg)');
  }

  let resolved = await resolveYtFormats(videoId, height);
  let videoEntry = null;
  let audioEntry = null;

  if (!resolved.isLive && !resolved.isHls) {
    const vKey = `${resolved.videoId}_${height}_v`;
    const aKey = resolved.sharedMuxed ? vKey : `${resolved.videoId}_a`;

    try {
      videoEntry = await ensureTempFile(vKey, resolved.videoUrl, resolved.videoSize, resolved.userAgent);
      audioEntry = resolved.sharedMuxed
        ? videoEntry
        : await ensureTempFile(aKey, resolved.audioUrl, resolved.audioSize, resolved.userAgent);
    } catch (err) {
      // If cached URL expired (403/410), refresh Innertube metadata once and retry
      log.warn('Stream URL fetch failed, refreshing youtubei.js metadata once', { videoId, err: err.message });
      resolved = await resolveYtFormats(videoId, height, { forceRefresh: true });
      videoEntry = await ensureTempFile(vKey, resolved.videoUrl, resolved.videoSize, resolved.userAgent);
      audioEntry = resolved.sharedMuxed
        ? videoEntry
        : await ensureTempFile(aKey, resolved.audioUrl, resolved.audioSize, resolved.userAgent);
    }
  }

  return { resolved, videoEntry, audioEntry };
}

async function spawnFfmpegForTrack({ type, target, height, kind, startSec, rate = 1, requestedWidth = 0, includeAudio = true, preset = QUALITY_PRESETS[480], outputArgs = null }) {
  const buildMuxedArgs = (resolved) => {
    if (outputArgs) return { args: outputArgs, encodeWidth: requestedWidth || preset.width, encodeFps: preset.fps };
    // Never waste CPU/JSMpeg WASM decoding upscaling a low-res source (e.g. 640px -> 1920px); WebGL scales on GPU for free!
    const maxW = requestedWidth || preset.width;
    const srcW = Number(resolved?.sourceWidth) || 0;
    const encodeWidth = srcW > 0 ? Math.max(320, Math.min(maxW, srcW)) : maxW;
    // Keep even width for YUV420P
    const safeWidth = encodeWidth - (encodeWidth % 2);
    const encodeFps = type === 'yt' ? pickMpeg1Fps(resolved?.sourceFps) : preset.fps;
    const bitrate = bitrateForWidth(safeWidth, preset.bitrate);

    const vfParts = [];
    if (type === 'yt') {
      vfParts.push(rate !== 1 ? `setpts=(PTS-STARTPTS)/${rate}` : 'setpts=PTS-STARTPTS');
    }
    vfParts.push(`scale=${safeWidth}:-2`);

    const afParts = ['aresample=async=1:first_pts=0'];
    if (type === 'yt' && rate !== 1) {
      afParts.push(`atempo=${rate}`);
    }

    return {
      encodeWidth: safeWidth,
      encodeFps,
      args: [
        '-threads', FFMPEG_THREADS,
        '-f', 'mpegts',
        '-flush_packets', '1',
        '-codec:v', 'mpeg1video',
        '-vf', vfParts.join(','),
        '-r', encodeFps,
        '-b:v', bitrate,
        '-maxrate', bitrate,
        '-bufsize', bitrate,
        '-g', encodeFps,
        '-bf', '0',
        ...(includeAudio
          ? ['-af', afParts.join(','), '-codec:a', 'mp2', '-ar', '44100', '-ac', '2', '-b:a', '128k']
          : ['-an']),
        '-muxdelay', '0',
        '-muxpreload', '0',
        '-max_interleave_delta', '0',
        'pipe:1'
      ]
    };
  };

  if (type === 'tv') {
    if (!/^https?:\/\//i.test(target)) throw new Error('ลิงก์ช่องทีวีไม่ถูกต้อง');
    const built = buildMuxedArgs(null);
    const ff = spawn('ffmpeg', [
      '-loglevel', 'warning',
      '-probesize', '262144',
      '-analyzeduration', '1000000',
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      '-i', target,
      ...built.args
    ]);
    return { ff, mode: 'tv', encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, stopReader: () => {} };
  }

  if (type !== 'yt') throw new Error(`ไม่รองรับประเภทสตรีม: ${type}`);

  const { resolved, videoEntry, audioEntry } = await prepareYouTubeBuffer(target, height);
  const built = buildMuxedArgs(resolved);
  const finalOutputArgs = built.args;
  const effectiveStartSec = clampSeekStart(startSec, resolved.durationSec, resolved.isLive);
  // Single input-level pacer (avoids dual realtime+arealtime filtergraph stalls and adds a tiny burst to prevent WebAudio underruns)
  const useBurst = kind === 'muxed' || kind === 'video' ? await checkFfmpegBurstSupport() : false;
  const paceArgs = (!resolved.isLive && (kind === 'muxed' || kind === 'video'))
    ? ['-readrate', String(rate || 1), ...(useBurst ? ['-readrate_initial_burst', '0.5'] : [])]
    : [];

  // Muxed video+audio in a single ffmpeg process (eliminates A/V keyframe & clock drift)
  if (kind === 'muxed' && !resolved.sharedMuxed) {
    // Wait briefly if both DASH tracks are nearly finished downloading
    for (const e of [videoEntry, audioEntry]) {
      if (e && e.status === 'downloading' && effectiveStartSec > 0) {
        await Promise.race([
          e.donePromise.catch(() => {}),
          new Promise((r) => setTimeout(r, 2500))
        ]);
      }
    }
    const vReady = videoEntry && videoEntry.status === 'ready' && existsSync(videoEntry.filePath);
    const aReady = audioEntry && audioEntry.status === 'ready' && existsSync(audioEntry.filePath);
    const seekArgs = effectiveStartSec > 0 ? ['-ss', String(effectiveStartSec)] : [];
    const ytProxyUrl = getYtProxyUrl();
    const httpArgs = [
      ...(ytProxyUrl ? ['-http_proxy', ytProxyUrl] : []),
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      '-user_agent', resolved.userAgent || FETCH_USER_AGENT
    ];
    const qArgs = ['-thread_queue_size', '512'];
    const vInput = vReady ? [...qArgs, ...paceArgs, ...seekArgs, '-i', videoEntry.filePath] : [...qArgs, ...paceArgs, ...httpArgs, ...seekArgs, '-i', resolved.videoUrl];
    const aInput = aReady ? [...qArgs, ...seekArgs, '-i', audioEntry.filePath] : [...qArgs, ...httpArgs, ...seekArgs, '-i', resolved.audioUrl];
    if (vReady) videoEntry.lastAccess = Date.now();
    if (aReady) audioEntry.lastAccess = Date.now();
    const ff = spawn('ffmpeg', [
      '-loglevel', 'warning',
      '-probesize', '262144',
      '-analyzeduration', '1000000',
      ...vInput,
      ...aInput,
      '-map', '0:v:0',
      '-map', '1:a:0',
      ...finalOutputArgs
    ]);
    return { ff, mode: (vReady && aReady) ? 'dash-temp-ready' : 'dash-direct', startSec: effectiveStartSec, encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, entry: vReady ? videoEntry : null, stopReader: () => {} };
  }

  const entry = kind === 'audio' ? audioEntry : videoEntry;
  const directUrl = kind === 'audio' ? resolved.audioUrl : resolved.videoUrl;

  // If seeking while file is nearly finished downloading, wait up to 3.5s for local-disk instant seek
  if (entry && entry.status === 'downloading' && effectiveStartSec > 0) {
    await Promise.race([
      entry.donePromise.catch(() => {}),
      new Promise((r) => setTimeout(r, 3500))
    ]);
  }

  // Case 1: Fully buffered on local disk -> INSTANT seek & zero network!
  if (entry && entry.status === 'ready' && existsSync(entry.filePath)) {
    entry.lastAccess = Date.now();
    const ff = spawn('ffmpeg', [
      '-loglevel', 'warning',
      '-probesize', '262144',
      '-analyzeduration', '500000',
      ...paceArgs,
      ...(effectiveStartSec > 0 ? ['-ss', String(effectiveStartSec)] : []),
      '-i', entry.filePath,
      ...finalOutputArgs
    ]);
    return { ff, mode: 'temp-ready', startSec: effectiveStartSec, encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, entry, stopReader: () => {} };
  }

  // Case 2: Downloading progressively into temp file & effectiveStartSec === 0 -> pipe growing file directly
  if (entry && entry.status === 'downloading' && effectiveStartSec === 0) {
    let aborted = false;
    const ff = spawn('ffmpeg', [
      '-loglevel', 'warning',
      '-probesize', '262144',
      '-analyzeduration', '500000',
      ...paceArgs,
      '-i', 'pipe:0',
      ...finalOutputArgs
    ]);
    ff.stdin.on('error', () => {});
    pipeProgressiveFileToStdin(entry, ff.stdin, () => aborted).catch((err) => {
      if (!aborted) log.warn(`Progressive ${kind} reader stopped`, { err: err.message });
    });
    return { ff, mode: 'temp-progressive', startSec: 0, encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, entry, stopReader: () => { aborted = true; } };
  }

  // Case 3: Direct HTTP Range seek (clean headers without Accept-Encoding) or Live/Large stream
  if (effectiveStartSec > 0 || resolved.isLive || resolved.isHls) {
    const ytProxyUrl = getYtProxyUrl();
    const ff = spawn('ffmpeg', [
      '-loglevel', 'warning',
      '-probesize', '262144',
      '-analyzeduration', '1000000',
      ...paceArgs,
      ...(ytProxyUrl ? ['-http_proxy', ytProxyUrl] : []),
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      '-user_agent', resolved.userAgent || FETCH_USER_AGENT,
      ...(effectiveStartSec > 0 ? ['-ss', String(effectiveStartSec)] : []),
      '-i', directUrl,
      ...finalOutputArgs
    ]);
    return { ff, mode: 'direct-http', startSec: effectiveStartSec, encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, entry: null, stopReader: () => {} };
  }

  // Case 4: Oversized non-cached VOD at startSec === 0 -> stream via Node fetch() pipe
  let aborted = false;
  const ff = spawn('ffmpeg', [
    '-loglevel', 'warning',
    '-probesize', '262144',
    '-analyzeduration', '500000',
    ...paceArgs,
    '-i', 'pipe:0',
    ...finalOutputArgs
  ]);
  ff.stdin.on('error', () => {});
  pipeFetchToStdin(directUrl, ff.stdin, () => aborted, resolved.userAgent).catch((err) => {
    if (!aborted) log.warn(`Fetch pipe ${kind} stopped`, { err: err.message });
  });
  return { ff, mode: 'fetch-pipe', startSec: 0, encodeWidth: built.encodeWidth, encodeFps: built.encodeFps, entry: null, stopReader: () => { aborted = true; } };
}

// ==============================================================================
// HTTP & WebSocket Handlers
// ==============================================================================
export async function handleStreamPrepare(req, res, url) {
  const type = url.searchParams.get('type') || 'yt';
  const target = url.searchParams.get('id') || url.searchParams.get('url') || '';
  const preset = getQualityPreset(url.searchParams.get('q'));

  if (!target) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify({ ok: false, error: 'Missing id or url' }));
    return;
  }

  try {
    const hasFfmpeg = await checkFfmpegAvailable();
    if (!hasFfmpeg) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ ok: false, error: 'ไม่พบ ffmpeg บนเซิร์ฟเวอร์ (กรุณาติดตั้ง ffmpeg)' }));
      return;
    }

    if (type === 'tv') {
      if (!/^https?:\/\//i.test(target)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
          .end(JSON.stringify({ ok: false, error: 'ลิงก์ช่องทีวีไม่ถูกต้อง' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ ok: true, type: 'tv', quality: preset.height }));
      return;
    }

    const { resolved, videoEntry, audioEntry } = await prepareYouTubeBuffer(target, preset.height);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({
      ok: true,
      id: resolved.videoId,
      quality: preset.height,
      actualQuality: resolved.actualQuality || preset.height,
      sourceWidth: resolved.sourceWidth || 0,
      sourceHeight: resolved.sourceHeight || 0,
      availableQualities: Array.isArray(resolved.availableQualities) ? resolved.availableQualities : [],
      codec: resolved.codec,
      durationSec: resolved.durationSec,
      isLive: resolved.isLive,
      cachedVideo: videoEntry?.status === 'ready',
      cachedAudio: audioEntry?.status === 'ready'
    }));
  } catch (err) {
    log.error('Stream prepare failed', { type, target, error: err.message });
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify({ ok: false, error: err.message || 'ไม่สามารถเตรียมสตรีมได้' }));
  }
}

export async function handleStreamPrewarm(req, res) {
  if (process.env.STREAM_PREWARM === '0') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify({ ok: true, skipped: true, reason: 'prewarm_disabled' }));
    return;
  }
  const body = req.body || {};
  const videoId = extractVideoId(body.id || '');
  const preset = getQualityPreset(body.q);
  if (!videoId) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify({ ok: false, error: 'Missing id' }));
    return;
  }

  const key = `${videoId}::${preset.height}`;
  res.writeHead(202, { 'Content-Type': 'application/json; charset=utf-8' })
    .end(JSON.stringify({ ok: true, queued: true, id: videoId, quality: preset.height }));

  if (activePrewarmKey === key) return;
  activePrewarmKey = key;

  prepareYouTubeBuffer(videoId, preset.height)
    .then(({ resolved }) => {
      log.info('Pre-warmed next queue clip', { videoId: resolved.videoId, quality: preset.height, codec: resolved.codec });
    })
    .catch((err) => {
      log.warn('Queue pre-warm skipped', { videoId, error: err.message });
    })
    .finally(() => {
      if (activePrewarmKey === key) activePrewarmKey = null;
    });
}

export async function handleAudioStream(req, res, url) {
  const type = url.searchParams.get('type') || 'tv';
  const target = url.searchParams.get('url') || url.searchParams.get('id') || '';
  const preset = getQualityPreset(url.searchParams.get('q'));
  const rawRate = Number(url.searchParams.get('rate')) || 1;
  const rate = type === 'yt' ? Math.min(2, Math.max(0.75, rawRate)) : 1;
  const startSec = type === 'yt' ? Math.max(0, Math.floor(Number(url.searchParams.get('start')) || 0)) : 0;

  if (!target) {
    res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Missing url or id' }));
    return;
  }

  let ff = null;
  let stopReader = () => {};
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    stopReader();
    safeKill(ff);
  };
  req.on('close', cleanup);

  const outputArgs = [
    '-vn',
    ...(rate !== 1 ? ['-filter:a', `atempo=${rate}`] : []),
    '-f', 'mp3',
    '-codec:a', 'libmp3lame',
    '-ar', '44100',
    '-b:a', '128k',
    'pipe:1'
  ];

  try {
    const started = await spawnFfmpegForTrack({
      type,
      target,
      height: preset.height,
      kind: 'audio',
      startSec,
      outputArgs
    });
    if (cleaned) {
      started.stopReader();
      safeKill(started.ff);
      return;
    }
    ff = started.ff;
    stopReader = started.stopReader;

    ff.stdout.on('data', (chunk) => {
      if (cleaned) return;
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-cache, no-store',
          'Connection': 'keep-alive',
          'Access-Control-Allow-Origin': '*'
        });
      }
      res.write(chunk);
    });

    ff.stderr.on('data', (d) => {
      const msg = d.toString().trim();
      if (msg) log.warn('ffmpeg audio stderr', { msg });
    });

    ff.on('error', (err) => {
      log.error('ffmpeg audio error', err);
      cleanup();
      if (!res.headersSent) res.writeHead(500).end();
      else if (!res.writableEnded) res.end();
    });

    ff.on('close', (code, signal) => {
      log.info('ffmpeg audio exited', { code, signal, mode: started.mode });
      cleanup();
      if (!res.writableEnded) res.end();
    });
  } catch (err) {
    log.error('Audio stream start failed', { error: err.message });
    cleanup();
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ error: err.message }));
    }
  }
}

export function attachVideoWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws/video' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws/video', 'http://localhost');
    const type = url.searchParams.get('type') || 'tv';
    const target = url.searchParams.get('url') || url.searchParams.get('id') || '';
    const preset = getQualityPreset(url.searchParams.get('q'));
    const requestedW = Number(url.searchParams.get('w'));
    const width = requestedW > 0 ? Math.min(1920, Math.max(320, requestedW)) : preset.width;
    const rawRate = Number(url.searchParams.get('rate')) || 1;
    const rate = type === 'yt' ? Math.min(2, Math.max(0.75, rawRate)) : 1;
    const startSec = type === 'yt' ? Math.max(0, Math.floor(Number(url.searchParams.get('start')) || 0)) : 0;
    const clientId = (url.searchParams.get('cid') || '').slice(0, 32);

    let ff = null;
    let stopReader = () => {};
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      activeStreams.delete(ws);
      stopReader();
      safeKill(ff);
    };

    // Replace any existing stream owned by the same browser session immediately (avoids zombie ffmpeg on rapid seek/tab reload)
    if (clientId) {
      for (const [otherWs, meta] of activeStreams.entries()) {
        if (meta.clientId === clientId && otherWs !== ws) {
          try { meta.close(); } catch { /* ignore */ }
        }
      }
    }

    // Protect server RAM/CPU (especially Render Free 512MB) from too many simultaneous ffmpeg instances
    if (activeStreams.size >= MAX_CONCURRENT_STREAMS) {
      log.warn('Rejected video stream: concurrent cap reached', { active: activeStreams.size, max: MAX_CONCURRENT_STREAMS });
      ws.close(1013, 'เซิร์ฟเวอร์กำลังประมวลผลสตรีมเต็มพิกัด กรุณาลองใหม่สักครู่');
      return;
    }

    activeStreams.set(ws, {
      clientId,
      startedAt: Date.now(),
      close: () => {
        cleanup();
        try { if (ws.readyState === 1) ws.close(1000, 'Replaced by new stream'); } catch { /* ignore */ }
      }
    });

    ws.on('close', (code, reasonBuf) => {
      const reason = reasonBuf ? reasonBuf.toString('utf8') : '';
      if (code && code !== 1000 && code !== 1005) {
        log.info('Video WebSocket closed', { code, reason });
      }
      cleanup();
    });
    ws.on('error', cleanup);

    if (!target) {
      ws.close(1008, 'Missing url or id');
      return;
    }

    const includeAudio = url.searchParams.get('audio') !== '0';

    try {
      const started = await spawnFfmpegForTrack({
        type,
        target,
        height: preset.height,
        kind: includeAudio ? 'muxed' : 'video',
        startSec,
        rate,
        requestedWidth: width,
        includeAudio,
        preset
      });
      if (closed) {
        started.stopReader();
        safeKill(started.ff);
        return;
      }
      ff = started.ff;
      stopReader = started.stopReader;
      const effectiveStart = started.startSec ?? startSec;
      log.info('Started JSMpeg video stream', {
        type,
        quality: preset.height,
        width: started.encodeWidth || width,
        fps: started.encodeFps || preset.fps,
        rate,
        startSec: effectiveStart,
        mode: started.mode
      });

      let sentChunks = 0;
      ff.stdout.on('data', (chunk) => {
        if (closed) return;
        sentChunks += 1;
        if (ws.readyState === 1) ws.send(chunk, { binary: true });
      });

      ff.stderr.on('data', (d) => {
        const msg = d.toString().trim();
        if (msg) log.warn('ffmpeg video stderr', { msg });
      });

      ff.on('close', (code, signal) => {
        log.info('ffmpeg video exited', { code, signal, mode: started.mode, sentChunks });
        const wasOpen = !closed && ws.readyState === 1;
        // If a cached temp file produced zero frames on seek, drop the stale/truncated cache entry
        if (sentChunks === 0 && started.mode === 'temp-ready' && started.entry) {
          tempFileCache.delete(started.entry.key);
          unlink(started.entry.filePath).catch(() => {});
        }
        cleanup();
        if (wasOpen) {
          if (code && code !== 0 && sentChunks === 0) {
            ws.close(1011, `Transcoder exited (code ${code})`);
          } else {
            ws.close(1000, 'Stream ended');
          }
        }
      });

      ff.on('error', (err) => {
        log.error('ffmpeg video error', err);
        cleanup();
        if (ws.readyState === 1) ws.close(1011, 'Transcoder error');
      });
    } catch (err) {
      log.error('Video stream start failed', { error: err.message });
      cleanup();
      if (ws.readyState === 1) ws.close(1011, String(err.message || 'Stream failed').slice(0, 120));
    }
  });

  return wss;
}

export async function cleanTempCacheDir() {
  for (const e of tempFileCache.values()) {
    try { e.abortController?.abort(); } catch { /* ignore */ }
  }
  tempFileCache.clear();
  try {
    if (!existsSync(CACHE_DIR)) return;
    const files = await readdir(CACHE_DIR);
    await Promise.all(files.map((f) => rm(join(CACHE_DIR, f), { force: true }).catch(() => {})));
  } catch { /* ignore */ }
}
