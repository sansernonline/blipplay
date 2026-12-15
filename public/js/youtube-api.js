// YouTube Data API v3 search helpers.
// Pure functions (no DOM, no fetch) so the browser and the serverless endpoint share them,
// and Node tests can run them directly.

const SEARCH_TYPES = ['video', 'channel'];
const MAX_RESULTS = 24;
const MAX_QUERY_LENGTH = 120;
const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const PAGE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const REGION_RE = /^[A-Z]{2}$/;

/**
 * Check raw search input (from the UI or a query string) and return clean values.
 * Video searches only return clips the owner allows to embed, so they play inside Drive Cast.
 */
export function validateSearchInput(raw = {}) {
  const q = String(raw.q ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  const type = SEARCH_TYPES.includes(raw.type) ? raw.type : 'video';
  const channelId = raw.channelId ? String(raw.channelId) : '';
  const pageToken = raw.pageToken ? String(raw.pageToken) : '';
  const regionCode = raw.regionCode ? String(raw.regionCode).toUpperCase() : '';

  if (channelId && !CHANNEL_ID_RE.test(channelId)) {
    return { ok: false, error: 'รหัสช่อง YouTube ไม่ถูกต้อง' };
  }
  if (!q && !channelId) {
    return { ok: false, error: 'พิมพ์คำค้นหาก่อน' };
  }
  if (pageToken && !PAGE_TOKEN_RE.test(pageToken)) {
    return { ok: false, error: 'pageToken ไม่ถูกต้อง' };
  }
  if (regionCode && !REGION_RE.test(regionCode)) {
    return { ok: false, error: 'regionCode ไม่ถูกต้อง' };
  }

  return {
    ok: true,
    value: {
      q,
      // Listing a channel's clips is always a video search
      type: channelId ? 'video' : type,
      channelId,
      pageToken,
      regionCode
    }
  };
}

/** Build the search.list query string (without the API key). */
export function buildSearchParams(input) {
  const params = new URLSearchParams({
    part: 'snippet',
    type: input.type,
    maxResults: String(MAX_RESULTS),
    safeSearch: 'moderate'
  });
  if (input.q) params.set('q', input.q);
  if (input.pageToken) params.set('pageToken', input.pageToken);
  if (input.regionCode) params.set('regionCode', input.regionCode);

  if (input.type === 'video') {
    params.set('videoEmbeddable', 'true');
    params.set('videoSyndicated', 'true');
  }
  if (input.channelId) {
    params.set('channelId', input.channelId);
    if (!input.q) params.set('order', 'date');
  }
  return params;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#039;': "'" };

/** The API returns titles with HTML entities (e.g. &#39;); turn them back into plain text. */
export function decodeEntities(text) {
  return String(text || '')
    .replace(/&(amp|lt|gt|quot|#0?39);/g, (m) => ENTITIES[m] || m)
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)));
}

/** Turn a search.list response into the small shape the UI renders. */
export function normalizeSearchResponse(json) {
  const items = [];
  for (const raw of json?.items || []) {
    const kind = raw?.id?.kind;
    const snippet = raw?.snippet || {};
    const thumbs = snippet.thumbnails || {};
    const thumb = (thumbs.medium || thumbs.high || thumbs.default || {}).url || '';

    if (kind === 'youtube#video' && raw.id.videoId) {
      items.push({
        kind: 'video',
        id: raw.id.videoId,
        title: decodeEntities(snippet.title),
        channelId: snippet.channelId || '',
        channelTitle: decodeEntities(snippet.channelTitle),
        thumb,
        isLive: snippet.liveBroadcastContent === 'live',
        publishedAt: snippet.publishedAt || ''
      });
    } else if (kind === 'youtube#channel' && raw.id.channelId) {
      items.push({
        kind: 'channel',
        id: raw.id.channelId,
        title: decodeEntities(snippet.title || snippet.channelTitle),
        description: decodeEntities(snippet.description),
        thumb
      });
    }
  }
  return { items, nextPageToken: json?.nextPageToken || null };
}

/** Explain a failed API call in plain Thai, with what to do next. */
export function describeApiError(status, json) {
  const reason = json?.error?.errors?.[0]?.reason || json?.error?.status || '';
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return 'โควตา YouTube API วันนี้หมดแล้ว (ค้นหาได้ราว 100 ครั้งต่อวัน) ลองใหม่พรุ่งนี้';
  }
  const isKeyMessage = status === 400 && /key/i.test(json?.error?.message || '');
  if (reason === 'keyInvalid' || reason === 'API_KEY_INVALID' || isKeyMessage) {
    return 'API Key ไม่ถูกต้อง ตรวจคีย์ในหน้าตั้งค่า';
  }
  if (reason === 'ipRefererBlocked' || reason === 'refererNotAllowedMapDenied' || reason === 'forbidden') {
    return 'API Key นี้ไม่อนุญาตให้ใช้จากโดเมนนี้ เพิ่มโดเมนเว็บใน HTTP referrers ของคีย์';
  }
  if (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED') {
    return 'ยังไม่ได้เปิด YouTube Data API v3 ในโปรเจกต์ Google Cloud ของคีย์นี้';
  }
  return json?.error?.message || `ค้นหาไม่สำเร็จ (HTTP ${status})`;
}

// ---------- General YouTube Data API requests (videos, channels, playlist items) ----------

export const YT_API_BASE = 'https://www.googleapis.com/youtube/v3/';
const MAX_LIST_RESULTS = '24';

// Only these resources and parameters may pass through the server endpoint
const ALLOWED_PARAMS = {
  search: ['part', 'q', 'type', 'maxResults', 'safeSearch', 'pageToken', 'regionCode', 'videoEmbeddable', 'videoSyndicated', 'channelId', 'order'],
  videos: ['part', 'chart', 'regionCode', 'maxResults', 'pageToken', 'id'],
  channels: ['part', 'id', 'forHandle'],
  playlistItems: ['part', 'playlistId', 'maxResults', 'pageToken']
};
const SAFE_VALUE_RE = /^[A-Za-z0-9_\-@.,]{1,64}$/;
// channels.list takes up to 50 ids in one call (1 quota unit): UC + 22 characters each
const CHANNEL_ID_LIST_RE = /^UC[A-Za-z0-9_-]{22}(,UC[A-Za-z0-9_-]{22}){0,49}$/;

/** Check a proxied request: known resource, known parameters, safe values. Used by the server. */
export function validateApiRequest(query = {}) {
  const resource = String(query.resource || '');
  const allowed = ALLOWED_PARAMS[resource];
  if (!allowed) return { ok: false, error: 'resource ไม่รองรับ' };
  const params = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(query)) {
    if (key === 'resource') continue;
    if (!allowed.includes(key)) return { ok: false, error: `ไม่รองรับพารามิเตอร์ ${key}` };
    const value = String(rawValue);
    const isValid = key === 'q'
      ? value.trim().length > 0 && value.length <= MAX_QUERY_LENGTH
      : (resource === 'videos' && key === 'id'
        ? /^[A-Za-z0-9_\-,]{1,320}$/.test(value)
        : (resource === 'channels' && key === 'id'
          ? CHANNEL_ID_LIST_RE.test(value)
          : SAFE_VALUE_RE.test(value)));
    if (!isValid) return { ok: false, error: `ค่า ${key} ไม่ถูกต้อง` };
    if (key === 'maxResults' && Number(value) > 50) return { ok: false, error: 'maxResults เกิน 50' };
    params.set(key, value);
  }
  if (!params.get('part')) return { ok: false, error: 'ต้องระบุ part' };
  return { ok: true, resource, params };
}

export function buildPopularParams({ regionCode = '', pageToken = '' } = {}) {
  const params = new URLSearchParams({ part: 'snippet,contentDetails,statistics,status', chart: 'mostPopular', maxResults: MAX_LIST_RESULTS });
  if (REGION_RE.test(regionCode)) params.set('regionCode', regionCode);
  if (pageToken) params.set('pageToken', pageToken);
  return params;
}

export function buildVideoDetailsParams(ids = []) {
  const clean = (Array.isArray(ids) ? ids : String(ids).split(','))
    .map((id) => String(id || '').trim())
    .filter((id) => /^[A-Za-z0-9_-]{6,20}$/.test(id))
    .slice(0, 24);
  return new URLSearchParams({
    part: 'snippet,contentDetails,statistics,status',
    id: clean.join(',')
  });
}

export function buildChannelParams({ id = '', handle = '' }) {
  const params = new URLSearchParams({ part: 'snippet,contentDetails,statistics' });
  if (id) params.set('id', id);
  else params.set('forHandle', handle);
  return params;
}

/** Channel pictures for up to 50 channel ids in one call (owner 2026-12-15: real channel logos). */
export function buildChannelLogosParams(ids = []) {
  const clean = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => CHANNEL_ID_RE.test(String(id))))].slice(0, 50);
  return new URLSearchParams({ part: 'snippet', id: clean.join(',') });
}

/** channels.list -> { channelId: small picture URL } */
export function normalizeChannelLogos(json) {
  const out = {};
  for (const raw of json?.items || []) {
    const url = raw?.snippet?.thumbnails?.default?.url || raw?.snippet?.thumbnails?.medium?.url || '';
    if (raw?.id && /^https:\/\//.test(url)) out[raw.id] = url;
  }
  return out;
}

export function buildUploadsParams({ playlistId, pageToken = '' }) {
  const params = new URLSearchParams({ part: 'snippet,contentDetails,status', playlistId, maxResults: MAX_LIST_RESULTS });
  if (pageToken) params.set('pageToken', pageToken);
  return params;
}

/** ISO 8601 duration (PT1H2M3S) -> "1:02:03"; live streams (P0D) -> "" */
export function formatIsoDuration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return '';
  const hours = Number(m[1] || 0) * 24 + Number(m[2] || 0);
  const minutes = Number(m[3] || 0);
  const seconds = Number(m[4] || 0);
  if (!hours && !minutes && !seconds) return '';
  const ss = String(seconds).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

function bestThumb(snippet) {
  const t = snippet?.thumbnails || {};
  return (t.medium || t.high || t.default || {}).url || '';
}

/** videos.list (e.g. most popular) -> embeddable clips only */
export function normalizeVideoList(json) {
  const items = [];
  for (const raw of json?.items || []) {
    if (!raw?.id || raw.status?.embeddable === false) continue;
    const snippet = raw.snippet || {};
    items.push({
      kind: 'video',
      id: raw.id,
      title: decodeEntities(snippet.title),
      channelId: snippet.channelId || '',
      channelTitle: decodeEntities(snippet.channelTitle),
      thumb: bestThumb(snippet),
      isLive: snippet.liveBroadcastContent === 'live',
      duration: formatIsoDuration(raw.contentDetails?.duration),
      viewCount: Number(raw.statistics?.viewCount ?? NaN),
      publishedAt: snippet.publishedAt || ''
    });
  }
  return { items, nextPageToken: json?.nextPageToken || null };
}

export function normalizeChannel(json) {
  const raw = json?.items?.[0];
  if (!raw) return null;
  const snippet = raw.snippet || {};
  return {
    id: raw.id,
    title: decodeEntities(snippet.title),
    description: decodeEntities(snippet.description),
    thumb: bestThumb(snippet),
    uploadsPlaylistId: raw.contentDetails?.relatedPlaylists?.uploads || '',
    subscriberCount: raw.statistics?.hiddenSubscriberCount ? null : Number(raw.statistics?.subscriberCount ?? NaN)
  };
}

/** playlistItems.list (a channel's uploads) -> public clips only */
export function normalizePlaylistItems(json) {
  const items = [];
  for (const raw of json?.items || []) {
    const snippet = raw.snippet || {};
    const videoId = raw.contentDetails?.videoId || snippet.resourceId?.videoId;
    const privacy = raw.status?.privacyStatus;
    if (!videoId || (privacy && privacy !== 'public' && privacy !== 'unlisted')) continue;
    items.push({
      kind: 'video',
      id: videoId,
      title: decodeEntities(snippet.title),
      channelId: snippet.videoOwnerChannelId || snippet.channelId || '',
      channelTitle: decodeEntities(snippet.videoOwnerChannelTitle || snippet.channelTitle),
      thumb: bestThumb(snippet),
      isLive: false,
      duration: '',
      publishedAt: raw.contentDetails?.videoPublishedAt || snippet.publishedAt || ''
    });
  }
  return { items, nextPageToken: json?.nextPageToken || null };
}

/** A YouTube channel link -> { id } or { handle }; anything else -> null */
export function parseChannelInput(raw) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '').toLowerCase();
  if (host !== 'youtube.com') return null;
  const [first, second] = url.pathname.split('/').filter(Boolean);
  if (first?.startsWith('@') && /^@[A-Za-z0-9_.\-]{3,30}$/.test(first)) return { handle: first };
  if (first === 'channel' && CHANNEL_ID_RE.test(second || '')) return { id: second };
  return null;
}

/** "1234567" -> "1.2 ล้าน"; used for subscriber counts */
export function formatCount(n) {
  if (!Number.isFinite(n)) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} ล้าน`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} พัน`;
  return String(n);
}

/** 245120 -> "245K ครั้ง" (th) or "245K views" (en) */
export function formatViewCount(n, lang = 'th') {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return '';
  let compact = String(Math.round(num));
  if (num >= 1e6) compact = `${(num / 1e6).toFixed(num >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  else if (num >= 1e3) compact = `${(num / 1e3).toFixed(num >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`;
  return lang === 'en' ? `${compact} views` : `${compact} ครั้ง`;
}

/** ISO timestamp -> "2 วันที่แล้ว" (th) or "2 days ago" (en) */
export function formatRelativeDate(iso, lang = 'th', now = new Date()) {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));
  const min = Math.floor(diffSec / 60);
  const hr = Math.floor(min / 60);
  const day = Math.floor(hr / 24);
  const week = Math.floor(day / 7);
  const month = Math.floor(day / 30);
  const year = Math.floor(day / 365);

  if (lang === 'en') {
    if (year >= 1) return `${year} ${year === 1 ? 'year' : 'years'} ago`;
    if (month >= 1) return `${month} ${month === 1 ? 'month' : 'months'} ago`;
    if (week >= 1) return `${week} ${week === 1 ? 'week' : 'weeks'} ago`;
    if (day >= 1) return `${day} ${day === 1 ? 'day' : 'days'} ago`;
    if (hr >= 1) return `${hr} hr ago`;
    return `${Math.max(1, min)} min ago`;
  }
  if (year >= 1) return `${year} ปีที่แล้ว`;
  if (month >= 1) return `${month} เดือนที่แล้ว`;
  if (week >= 1) return `${week} สัปดาห์ที่แล้ว`;
  if (day >= 1) return `${day} วันที่แล้ว`;
  if (hr >= 1) return `${hr} ชม. ที่แล้ว`;
  return `${Math.max(1, min)} นาทีที่แล้ว`;
}

// ---------- Signed-in user's own data (needs a Google sign-in token) ----------

export function buildSubscriptionsParams({ pageToken = '' } = {}) {
  const params = new URLSearchParams({ part: 'snippet', mine: 'true', maxResults: '50', order: 'alphabetical' });
  if (pageToken) params.set('pageToken', pageToken);
  return params;
}

export function buildMyPlaylistsParams({ pageToken = '' } = {}) {
  const params = new URLSearchParams({ part: 'snippet,contentDetails', mine: 'true', maxResults: '50' });
  if (pageToken) params.set('pageToken', pageToken);
  return params;
}

export function buildLikedParams({ pageToken = '' } = {}) {
  const params = new URLSearchParams({ part: 'snippet,contentDetails,status', myRating: 'like', maxResults: MAX_LIST_RESULTS });
  if (pageToken) params.set('pageToken', pageToken);
  return params;
}

/** subscriptions.list -> channels the user follows */
export function normalizeSubscriptions(json) {
  const items = [];
  for (const raw of json?.items || []) {
    const snippet = raw.snippet || {};
    const channelId = snippet.resourceId?.channelId;
    if (!channelId) continue;
    items.push({ kind: 'channel', id: channelId, title: decodeEntities(snippet.title), description: decodeEntities(snippet.description), thumb: bestThumb(snippet) });
  }
  return { items, nextPageToken: json?.nextPageToken || null };
}

/** playlists.list -> the user's playlists */
export function normalizePlaylists(json) {
  const items = [];
  for (const raw of json?.items || []) {
    if (!raw?.id) continue;
    const snippet = raw.snippet || {};
    items.push({ kind: 'playlist', id: raw.id, title: decodeEntities(snippet.title), thumb: bestThumb(snippet), count: Number(raw.contentDetails?.itemCount ?? NaN) });
  }
  return { items, nextPageToken: json?.nextPageToken || null };
}
