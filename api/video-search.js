// Serverless video search (all sites, like Google Videos) through Brave Search.
// The key stays on the server: env BRAVE_SEARCH_API_KEY.
import { BRAVE_VIDEO_SEARCH_URL, validateVideoInput, buildVideoParams, normalizeVideoResponse } from '../public/js/video-search-api.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
// simple: in-memory cache per process (each Brave request uses paid credit)
const cache = new Map();

function explainUpstreamError(status) {
  if (status === 429) return 'ค้นวิดีโอถี่เกินไป หรือเครดิต Brave Search หมดแล้ว ลองใหม่อีกครั้ง';
  if (status === 401 || status === 403) return 'คีย์ Brave Search บนเซิร์ฟเวอร์ใช้ไม่ได้';
  return `ค้นวิดีโอไม่สำเร็จ (HTTP ${status})`;
}

export default async function handler(req, res) {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'Server has no BRAVE_SEARCH_API_KEY' });
    return;
  }
  const checked = validateVideoInput(req.query || {});
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }

  const params = buildVideoParams(checked.value);
  const cacheKey = params.toString();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.savedAt < CACHE_TTL_MS) {
    res.status(200).json(hit.body);
    return;
  }

  try {
    const upstream = await fetch(`${BRAVE_VIDEO_SEARCH_URL}?${params}`, {
      headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey }
    });
    if (!upstream.ok) {
      res.status(502).json({ error: explainUpstreamError(upstream.status) });
      return;
    }
    const body = normalizeVideoResponse(await upstream.json(), checked.value.page);
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { body, savedAt: Date.now() });
    res.status(200).json(body);
  } catch (err) {
    res.status(502).json({ error: `Brave Search unreachable: ${err.message}` });
  }
}
