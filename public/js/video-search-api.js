// Video search across the web (like Google's Videos tab) through Brave Search's video endpoint.
// Shared by the server endpoint and tests. Google's own search API is closed to new customers.

export const BRAVE_VIDEO_SEARCH_URL = 'https://api.search.brave.com/res/v1/videos/search';
export const VIDEO_RESULTS_PER_PAGE = 20;
const MAX_QUERY_LENGTH = 200;
const MAX_PAGE = 9; // Brave allows offset 0-9
const FAVICON_SERVICE = 'https://www.google.com/s2/favicons?sz=64&domain=';

export function validateVideoInput(raw = {}) {
  const q = String(raw.q ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) return { ok: false, error: 'พิมพ์คำค้นหาก่อน' };
  const page = Number.parseInt(raw.page ?? '0', 10);
  if (!Number.isInteger(page) || page < 0 || page > MAX_PAGE) return { ok: false, error: 'หน้าผลค้นหาไม่ถูกต้อง' };
  const country = /^[A-Za-z]{2}$/.test(raw.country || '') ? raw.country.toUpperCase() : '';
  return { ok: true, value: { q, page, country } };
}

export function buildVideoParams({ q, page, country }) {
  const params = new URLSearchParams({ q, count: String(VIDEO_RESULTS_PER_PAGE), offset: String(page), safesearch: 'moderate' });
  if (country) params.set('country', country);
  return params;
}

function plainText(text) {
  return String(text || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function httpsOrEmpty(value) {
  return typeof value === 'string' && value.startsWith('https://') ? value : '';
}

/**
 * Turn a Brave video response into the shape the result list renders.
 * Brave documents thumbnail / meta_url as objects but not every sub-field, so each is optional.
 */
export function normalizeVideoResponse(json, page = 0) {
  const results = [];
  for (const raw of json?.results || []) {
    let url;
    try {
      url = new URL(raw.url);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    const video = raw.video || {};
    const host = url.hostname.replace(/^www\./, '');
    results.push({
      title: plainText(raw.title) || host,
      url: url.toString(),
      host,
      description: plainText(raw.description),
      thumb: httpsOrEmpty(raw.thumbnail?.src) || httpsOrEmpty(raw.thumbnail?.original),
      favicon: httpsOrEmpty(raw.meta_url?.favicon) || FAVICON_SERVICE + encodeURIComponent(url.hostname),
      duration: typeof video.duration === 'string' ? video.duration : '',
      creator: plainText(video.creator || video.author?.name || video.publisher || ''),
      age: plainText(raw.age || '')
    });
  }
  // Brave does not say whether more pages exist; a full page means there may be more
  const isFullPage = (json?.results || []).length >= VIDEO_RESULTS_PER_PAGE;
  return { results, nextPage: isFullPage && page < MAX_PAGE ? page + 1 : null };
}
