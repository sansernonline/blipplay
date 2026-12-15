// Talks to the search services from the browser.
// Fixes v1.5 bug: uses resolveGoogleClientId() so server-provided GOOGLE_CLIENT_ID works in search-client.
import {
  YT_API_BASE,
  validateSearchInput,
  buildSearchParams,
  normalizeSearchResponse,
  buildPopularParams,
  buildVideoDetailsParams,
  buildChannelParams,
  buildUploadsParams,
  buildChannelLogosParams,
  normalizeChannelLogos,
  normalizeVideoList,
  normalizeChannel,
  normalizePlaylistItems,
  buildSubscriptionsParams,
  buildMyPlaylistsParams,
  buildLikedParams,
  normalizeSubscriptions,
  normalizePlaylists,
  describeApiError
} from '../youtube-api.js';
import { recordResponseRequestId, reportClientError, trackUsage } from '../os/telemetry.js';
import { getYoutubeToken, dropYoutubeToken } from '../os/youtube-account.js';

class SearchError extends Error {
  constructor(message, { isNotConfigured = false, isQuotaExceeded = false, needsLink = false } = {}) {
    super(message);
    this.isNotConfigured = isNotConfigured;
    this.isQuotaExceeded = isQuotaExceeded;
    this.needsLink = needsLink;
  }
}

const YT_NOT_CONFIGURED =
  'ยังใช้การค้นหา YouTube ไม่ได้: ยังไม่ได้ตั้งค่า YOUTUBE_API_KEY ในตัวแปรสภาพแวดล้อม (.env) บนเซิร์ฟเวอร์ (Render / Vercel)';

async function fetchOrExplain(url, { isEndpoint = false, notConfiguredMessage = YT_NOT_CONFIGURED } = {}, headers = undefined) {
  try {
    const res = await fetch(url, headers ? { headers } : undefined);
    recordResponseRequestId(res);
    return res;
  } catch {
    if (isEndpoint) throw new SearchError(notConfiguredMessage, { isNotConfigured: true });
    throw new SearchError('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตของรถแล้วลองใหม่');
  }
}

function youtubeEndpoint(settings) {
  const endpoint = settings.ytEndpoint || '/api/youtube';
  return endpoint.endsWith('/api/youtube-search') ? endpoint.replace(/-search$/, '') : endpoint;
}

/** One YouTube Data API call; returns Google's raw JSON. */
async function youtubeApi(resource, params, settings) {
  const apiKey = (settings.ytApiKey || '').trim();
  if (apiKey) {
    const direct = new URLSearchParams(params);
    direct.set('key', apiKey);
    const res = await fetchOrExplain(`${YT_API_BASE}${resource}?${direct}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new SearchError(describeApiError(res.status, json));
    return json;
  }

  const url = new URL(youtubeEndpoint(settings), window.location.href);
  url.searchParams.set('resource', resource);
  for (const [key, value] of new URLSearchParams(params)) url.searchParams.set(key, value);
  const res = await fetchOrExplain(url.toString(), { isEndpoint: true });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const json = isJson ? await res.json().catch(() => ({})) : {};
  if (res.status === 404 || res.status === 503 || !isJson) {
    throw new SearchError(YT_NOT_CONFIGURED, { isNotConfigured: true });
  }
  if (res.status === 429) {
    trackUsage('quota_hit', 'youtube', { resource });
    throw new SearchError(json.error || 'ครบโควตาค้นหาวันนี้แล้ว', { isQuotaExceeded: true });
  }
  if (!res.ok) {
    reportClientError('youtube_api_error', 'youtube', { resource, status: res.status, message: json.error || '' });
    throw new SearchError(json.error || `YouTube ตอบกลับผิดพลาด (HTTP ${res.status})`);
  }
  return json;
}

export async function searchYouTube(rawInput, settings) {
  const checked = validateSearchInput({ ...rawInput, regionCode: settings.ytRegion });
  if (!checked.ok) throw new SearchError(checked.error);
  trackUsage('search_run', 'youtube', { type: checked.value.type });
  const result = normalizeSearchResponse(await youtubeApi('search', buildSearchParams(checked.value), settings));
  // Enrich search results with real duration + viewCount via 1-unit videos.list batch call
  const videoIds = result.items.filter((i) => i.kind === 'video').map((i) => i.id);
  if (videoIds.length) {
    try {
      const details = await getVideoDetails(videoIds, settings);
      const byId = new Map(details.items.map((v) => [v.id, v]));
      for (const item of result.items) {
        const d = byId.get(item.id);
        if (d) {
          item.duration = d.duration || item.duration || '';
          item.viewCount = Number.isFinite(d.viewCount) ? d.viewCount : item.viewCount;
          item.publishedAt = d.publishedAt || item.publishedAt;
        }
      }
    } catch {
      // Best-effort enrichment: never break search if details call fails
    }
  }
  return result;
}

export async function getVideoDetails(ids, settings) {
  const params = buildVideoDetailsParams(ids);
  if (!params.get('id')) return { items: [], nextPageToken: null };
  return normalizeVideoList(await youtubeApi('videos', params, settings));
}

export async function searchRadio(query = '') {
  const url = new URL('/api/radio', window.location.href);
  if (query.trim()) url.searchParams.set('q', query.trim());
  const res = await fetch(url.toString());
  recordResponseRequestId(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getPopularVideos({ pageToken = '' } = {}, settings) {
  return normalizeVideoList(await youtubeApi('videos', buildPopularParams({ regionCode: settings.ytRegion, pageToken }), settings));
}

export async function getChannel({ id = '', handle = '' }, settings) {
  const channel = normalizeChannel(await youtubeApi('channels', buildChannelParams({ id, handle }), settings));
  if (!channel) throw new SearchError('ไม่พบช่อง YouTube นี้');
  return channel;
}

/** { channelId: picture URL } for the channels of the clips on screen (1 quota unit per 50 ids). */
export async function getChannelLogos(ids, settings) {
  const params = buildChannelLogosParams(ids);
  if (!params.get('id')) return {};
  return normalizeChannelLogos(await youtubeApi('channels', params, settings));
}

export async function getChannelUploads({ playlistId, pageToken = '' }, settings) {
  return normalizePlaylistItems(await youtubeApi('playlistItems', buildUploadsParams({ playlistId, pageToken }), settings));
}

/** A call on the linked account's own data (Google's servers directly, with its access token). */
async function youtubeMineApi(resource, params) {
  const token = getYoutubeToken();
  const relink = 'ต้องเชื่อมบัญชี YouTube อีกครั้ง (สิทธิ์ที่ได้จาก Google อยู่ได้ราว 1 ชั่วโมง)';
  if (!token) throw new SearchError(relink, { needsLink: true });
  const res = await fetchOrExplain(`${YT_API_BASE}${resource}?${new URLSearchParams(params)}`, {}, { Authorization: `Bearer ${token}` });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) {
    dropYoutubeToken();
    throw new SearchError(relink, { needsLink: true });
  }
  if (!res.ok) throw new SearchError(describeApiError(res.status, json));
  return json;
}

/** Name and picture of the linked account's channel, to show who is linked. */
export async function getMyChannel() {
  const json = await youtubeMineApi('channels', new URLSearchParams({ part: 'snippet', mine: 'true' }));
  const sn = json.items?.[0]?.snippet;
  return { title: sn?.title || 'บัญชี YouTube', thumb: sn?.thumbnails?.default?.url || '' };
}

export async function getMySubscriptions({ pageToken = '' } = {}, settings) {
  return normalizeSubscriptions(await youtubeMineApi('subscriptions', buildSubscriptionsParams({ pageToken }), settings));
}

export async function getMyPlaylists({ pageToken = '' } = {}, settings) {
  return normalizePlaylists(await youtubeMineApi('playlists', buildMyPlaylistsParams({ pageToken }), settings));
}

export async function getMyPlaylistItems({ playlistId, pageToken = '' }, settings) {
  return normalizePlaylistItems(await youtubeMineApi('playlistItems', buildUploadsParams({ playlistId, pageToken }), settings));
}

export async function getMyLikedVideos({ pageToken = '' } = {}, settings) {
  return normalizeVideoList(await youtubeMineApi('videos', buildLikedParams({ pageToken }), settings));
}

/** Videos from all sites (Google Videos style) through the site's server (Brave Search). */
export async function searchVideos({ q, page = 0 }, settings) {
  const url = new URL(settings.videoEndpoint || '/api/video-search', window.location.href);
  url.searchParams.set('q', q);
  url.searchParams.set('page', String(page));
  if (settings.ytRegion) url.searchParams.set('country', settings.ytRegion);
  const notConfigured = 'ยังค้นวิดีโอจากทุกเว็บไม่ได้: ต้องตั้งค่า BRAVE_SEARCH_API_KEY บนเซิร์ฟเวอร์';
  const res = await fetchOrExplain(url.toString(), { isEndpoint: true, notConfiguredMessage: notConfigured });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const json = isJson ? await res.json().catch(() => ({})) : {};
  if (res.status === 404 || res.status === 503 || !isJson) throw new SearchError(notConfigured, { isNotConfigured: true });
  if (!res.ok) throw new SearchError(json.error || `ค้นวิดีโอไม่สำเร็จ (HTTP ${res.status})`);
  return json;
}
