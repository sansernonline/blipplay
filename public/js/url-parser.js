// URL parsing, stream-type auto-detection, and M3U playlist parsing.
// Kept pure (no DOM access) so it can be unit-tested directly in Node.

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

// Sites that use DRM (Widevine) or refuse to load in an <iframe>: always open in a new tab.
export const NEW_TAB_HOSTS = [
  'netflix.com',
  'disneyplus.com',
  'hotstar.com',
  'primevideo.com',
  'max.com',
  'viu.com',
  'google.com',
  // Video sites from search results that refuse to load inside an <iframe>
  'facebook.com',
  'fb.watch',
  'tiktok.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'bilibili.com'
];

/**
 * Video sites whose watch page cannot be framed but which offer an embed player.
 * Returns the embed URL, or '' when the link is not one of them.
 */
function toEmbeddablePlayerUrl(url) {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const vimeoId = host === 'vimeo.com' && url.pathname.match(/^\/(\d+)/)?.[1];
  if (vimeoId) return `https://player.vimeo.com/video/${vimeoId}`;
  const dailymotionId = host === 'dailymotion.com' && url.pathname.match(/^\/video\/([a-zA-Z0-9]+)/)?.[1];
  if (dailymotionId) return `https://www.dailymotion.com/embed/video/${dailymotionId}`;
  return '';
}

/** True when the URL's host (or a subdomain of it) is in NEW_TAB_HOSTS. */
function isNewTabOnlyHost(hostname) {
  const host = (hostname || '').toLowerCase().replace(/^www\./, '');
  return NEW_TAB_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

/** True for an IPTV playlist file (.m3u) — a list of channels, not one stream. */
export function isM3uPlaylistUrl(raw) {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.pathname.toLowerCase().endsWith('.m3u');
  } catch {
    return false;
  }
}

/**
 * Extract YouTube video ID and/or playlist ID from any YouTube URL or raw ID.
 * Supports: watch?v=, youtu.be/, /live/, /shorts/, /embed/, /playlist?list=
 */
export function parseYouTubeInput(raw) {
  const input = (raw || '').trim();
  if (!input) return null;

  if (YT_ID_RE.test(input)) {
    return { videoId: input, playlistId: null };
  }

  let url;
  try {
    url = new URL(input.startsWith('http') ? input : `https://${input}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const isYouTube =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be';

  if (!isYouTube) return null;

  const playlistId = url.searchParams.get('list');
  let videoId = url.searchParams.get('v');

  if (!videoId && host === 'youtu.be') {
    const seg = url.pathname.split('/').filter(Boolean)[0];
    if (seg && YT_ID_RE.test(seg)) videoId = seg;
  }

  if (!videoId) {
    const parts = url.pathname.split('/').filter(Boolean);
    const markerIndex = parts.findIndex((p) =>
      ['embed', 'shorts', 'live', 'v'].includes(p)
    );
    if (markerIndex !== -1 && parts[markerIndex + 1]) {
      const candidate = parts[markerIndex + 1];
      if (YT_ID_RE.test(candidate)) videoId = candidate;
    }
  }

  if (!videoId && !playlistId) return null;
  return { videoId: videoId || null, playlistId: playlistId || null };
}

/**
 * Build a YouTube embed URL. enablejsapi + origin let Drive Cast hear when a clip ends
 * (to play the next one). Error 153 comes from a missing referrer, which the
 * Referrer-Policy header on this site already fixes.
 */
export function buildYouTubeEmbedUrl(yt, options = {}) {
  const {
    noCookie = false,
    autoplay = true,
    muted = false,
    origin = ''
  } = options;

  const domain = noCookie
    ? 'https://www.youtube-nocookie.com'
    : 'https://www.youtube.com';

  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    mute: muted ? '1' : '0',
    playsinline: '1',
    rel: '0'
  });
  if (/^https?:\/\//.test(origin)) {
    params.set('enablejsapi', '1');
    params.set('origin', origin);
  }

  if (yt.videoId) {
    if (yt.playlistId) params.set('list', yt.playlistId);
    return `${domain}/embed/${yt.videoId}?${params.toString()}`;
  }

  if (yt.playlistId) {
    params.set('listType', 'playlist');
    params.set('list', yt.playlistId);
    return `${domain}/embed/videoseries?${params.toString()}`;
  }

  return null;
}

/**
 * Check if input is a YouTube web page (home, search, channel) that blocks iframes.
 */
export function isYouTubeNonEmbeddablePage(raw) {
  const input = (raw || '').trim();
  if (!input || YT_ID_RE.test(input)) return false;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return false;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const isYtHost = ['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host);
  return isYtHost && !parseYouTubeInput(input);
}

/**
 * Determine whether omnibox input is a search query or a URL/media link.
 */
export function isLikelyUrlOrMedia(raw) {
  const input = (raw || '').trim();
  if (!input) return false;
  if (YT_ID_RE.test(input)) return true;
  if (/^https?:\/\//i.test(input)) return true;
  // Contains no spaces and looks like domain.tld or localhost(:port)
  if (!/\s/.test(input) && (/^localhost(:\d+)?(\/|$)/i.test(input) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(input))) {
    return true;
  }
  return false;
}

/**
 * Extract Twitch channel or VOD from URL.
 */
export function parseTwitchInput(raw) {
  let url;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'twitch.tv' && host !== 'player.twitch.tv') return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'videos' && parts[1]) {
    return { kind: 'video', id: parts[1] };
  }
  if (parts[0] && !['directory', 'downloads', 'jobs'].includes(parts[0])) {
    return { kind: 'channel', id: parts[0] };
  }
  const qChan = url.searchParams.get('channel');
  if (qChan) return { kind: 'channel', id: qChan };
  const qVid = url.searchParams.get('video');
  if (qVid) return { kind: 'video', id: qVid };

  return null;
}

/**
 * Detect media type & resolve playable target from any pasted URL.
 */
export function resolveMediaSource(rawUrl, forcedType = 'auto', runtime = {}) {
  const input = (rawUrl || '').trim();
  const hostname = runtime.hostname || 'localhost';
  const origin = runtime.origin || '';
  const noCookie = Boolean(runtime.noCookie);
  const autoplay = runtime.autoplay !== false;

  if (!input) {
    return { ok: false, error: 'กรุณากรอก URL หรือ Video ID' };
  }

  // 1. YouTube detection
  if (forcedType === 'youtube' || forcedType === 'auto') {
    const yt = parseYouTubeInput(input);
    if (yt) {
      return {
        ok: true,
        type: 'youtube',
        videoId: yt.videoId,
        playlistId: yt.playlistId,
        playUrl: buildYouTubeEmbedUrl(yt, { noCookie, autoplay, origin: runtime.origin }),
        externalUrl: yt.videoId
          ? `https://www.youtube.com/watch?v=${yt.videoId}${yt.playlistId ? `&list=${yt.playlistId}` : ''}`
          : `https://www.youtube.com/playlist?list=${yt.playlistId}`
      };
    }
    if (isYouTubeNonEmbeddablePage(input)) {
      const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
      return {
        ok: true,
        type: 'web',
        blocksIframe: true,
        playUrl: normalized,
        externalUrl: normalized
      };
    }
    if (forcedType === 'youtube') {
      return { ok: false, error: 'ลิงก์หรือรหัส YouTube ไม่ถูกต้อง' };
    }
  }

  // Normalize URL for other types
  let normalizedUrl = input;
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

  let parsed;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'รองรับเฉพาะลิงก์ http:// หรือ https:// เท่านั้น' };
  }

  const lowerPath = parsed.pathname.toLowerCase();

  // DRM / iframe-blocking sites (Netflix, Disney+ ...) -> new tab only
  if (forcedType === 'auto' || forcedType === 'web') {
    if (isNewTabOnlyHost(parsed.hostname)) {
      return {
        ok: true,
        type: 'web',
        blocksIframe: true,
        playUrl: parsed.toString(),
        externalUrl: parsed.toString()
      };
    }
  }

  // 2. HLS (.m3u8)
  if (forcedType === 'hls' || (forcedType === 'auto' && lowerPath.includes('.m3u8'))) {
    return {
      ok: true,
      type: 'hls',
      playUrl: parsed.toString(),
      externalUrl: parsed.toString()
    };
  }

  // 3. Direct HTML5 video
  const isDirectVideoExt = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(lowerPath);
  if (forcedType === 'video' || (forcedType === 'auto' && isDirectVideoExt)) {
    return {
      ok: true,
      type: 'video',
      playUrl: parsed.toString(),
      externalUrl: parsed.toString()
    };
  }

  // 3b. Direct HTML5 audio / internet radio stream
  const isDirectAudioExt = /\.(mp3|aac|m4a|wav|flac|opus)$/i.test(lowerPath);
  if (forcedType === 'audio' || (forcedType === 'auto' && isDirectAudioExt)) {
    return {
      ok: true,
      type: 'audio',
      playUrl: parsed.toString(),
      externalUrl: parsed.toString()
    };
  }

  // 4. Twitch
  if (forcedType === 'twitch' || forcedType === 'auto') {
    const tw = parseTwitchInput(parsed.toString());
    if (tw) {
      const p = new URLSearchParams({
        parent: hostname,
        autoplay: autoplay ? 'true' : 'false'
      });
      if (tw.kind === 'channel') p.set('channel', tw.id);
      else p.set('video', tw.id);

      return {
        ok: true,
        type: 'twitch',
        playUrl: `https://player.twitch.tv/?${p.toString()}`,
        externalUrl: parsed.toString()
      };
    }
  }

  // 5. Vimeo / Dailymotion pages -> their embed players
  if (forcedType === 'auto' || forcedType === 'web') {
    const embedUrl = toEmbeddablePlayerUrl(parsed);
    if (embedUrl) {
      return { ok: true, type: 'web', playUrl: embedUrl, externalUrl: parsed.toString() };
    }
  }

  // 6. Generic Web App / Iframe
  return {
    ok: true,
    type: forcedType === 'auto' ? 'web' : forcedType,
    playUrl: parsed.toString(),
    externalUrl: parsed.toString()
  };
}

/**
 * Parse M3U / M3U8 IPTV playlist text into playable HLS items.
 */
export function parseM3uPlaylist(text) {
  const lines = (text || '').split(/\r?\n/);
  const channels = [];
  let pendingMeta = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.indexOf(',');
      const title = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : 'IPTV Channel';
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const logoMatch = line.match(/tvg-logo="(https:\/\/[^"]+)"/i);
      pendingMeta = {
        title: title || 'IPTV Channel',
        group: groupMatch ? groupMatch[1] : 'IPTV',
        logo: logoMatch ? logoMatch[1] : ''
      };
    } else if (!line.startsWith('#')) {
      if (/^https?:\/\//i.test(line)) {
        const meta = pendingMeta || { title: guessNameFromUrl(line), group: 'IPTV' };
        channels.push({
          title: meta.title,
          group: meta.group,
          logo: meta.logo || '',
          url: line,
          type: line.toLowerCase().includes('.mp4') ? 'video' : 'hls'
        });
      }
      pendingMeta = null;
    }
  }

  return channels;
}

function guessNameFromUrl(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).pop();
    return seg || u.hostname;
  } catch {
    return 'Stream';
  }
}

export function isMixedContentRisk(targetUrl, pageProtocol) {
  return pageProtocol === 'https:' && /^http:\/\//i.test(targetUrl || '');
}
