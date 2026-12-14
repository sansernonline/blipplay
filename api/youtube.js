// Serverless proxy for the YouTube Data API: keeps the key on the server (env YOUTUBE_API_KEY).
// Adds 30-minute shared cache for popular videos, 10-minute cache for searches, and daily quota guard.
import { YT_API_BASE, validateApiRequest, describeApiError } from '../public/js/youtube-api.js';
import { createLogger } from '../src/lib/logger.js';
import { checkAndConsumeSearchQuota } from '../src/lib/store.js';
import { getClientIpHash, getRequestSession } from '../src/lib/http.js';
import { FREE_DAILY_SEARCHES, PRO_DAILY_SEARCHES } from './config.js';

const log = createLogger('youtube');
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const POPULAR_CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
// simple: in-memory cache per process to save quota (a search costs 100 of 10,000 daily units)
const cache = new Map();

export default async function handler(req, res) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'Server has no YOUTUBE_API_KEY' });
    return;
  }

  const checked = validateApiRequest(req.query || {});
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }

  const isPopular = checked.resource === 'videos' && checked.params.get('chart') === 'mostPopular';
  const ttlMs = isPopular ? POPULAR_CACHE_TTL_MS : SEARCH_CACHE_TTL_MS;
  const cacheKey = `${checked.resource}?${checked.params}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.savedAt < ttlMs) {
    res.setHeader('Cache-Control', `public, max-age=${Math.floor(ttlMs / 1000)}`);
    res.status(200).json(hit.body);
    return;
  }

  // Phase 1 (free-only): per-user daily quota is disabled by default; shared response cache protects upstream quota.
  // Enable in Phase 2+ by setting ENFORCE_SEARCH_QUOTA=1 in environment.
  if (checked.resource === 'search' && req.headers && process.env.ENFORCE_SEARCH_QUOTA === '1') {
    const session = getRequestSession(req);
    const isPro = session && ['pro_trial', 'pro_monthly', 'pro_yearly', 'founding'].includes(session.plan);
    const subjectKey = session ? `user:${session.accountId}` : `ip:${getClientIpHash(req)}`;
    const quota = checkAndConsumeSearchQuota(subjectKey, isPro ? PRO_DAILY_SEARCHES : FREE_DAILY_SEARCHES);
    res.setHeader('X-Quota-Remaining', String(quota.remaining));
    if (!quota.allowed) {
      log.warn('Daily search quota reached', { subject: subjectKey, limit: quota.limit });
      res.status(429).json({
        error: `ครบโควตาค้นหา ${quota.limit} ครั้งต่อวันแล้ว อัปเกรดเป็น Pro (100 ครั้ง/วัน) หรือใส่ YouTube API Key ของคุณในหน้าตั้งค่าได้ฟรี`,
        code: 'QUOTA_EXCEEDED',
        quota
      });
      return;
    }
  }

  checked.params.set('key', apiKey);
  try {
    const upstream = await fetch(`${YT_API_BASE}${checked.resource}?${checked.params}`, {
      signal: AbortSignal.timeout(8000)
    });
    const json = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const reason = json?.error?.errors?.[0]?.reason || json?.error?.status || '';
      const isSharedQuota = reason === 'quotaExceeded' || reason === 'dailyLimitExceeded';
      log.warn('YouTube upstream error', { resource: checked.resource, status: upstream.status, reason });
      res.status(upstream.status === 403 ? 403 : 502).json({
        error: isSharedQuota
          ? 'โควตาค้นหา YouTube ส่วนกลางของวันนี้เต็มแล้ว ลองใหม่พรุ่งนี้ หรือใส่ YouTube API Key ของคุณในหน้าตั้งค่า'
          : describeApiError(upstream.status, json),
        code: isSharedQuota ? 'SHARED_QUOTA_EXCEEDED' : 'YOUTUBE_UPSTREAM_ERROR'
      });
      return;
    }
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { body: json, savedAt: Date.now() });
    res.setHeader('Cache-Control', `public, max-age=${Math.floor(ttlMs / 1000)}`);
    res.status(200).json(json);
  } catch (err) {
    log.error('YouTube API unreachable', err);
    res.status(502).json({ error: `YouTube API unreachable: ${err.message}` });
  }
}
