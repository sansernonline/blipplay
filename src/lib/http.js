// Small HTTP helpers shared across API routes (cookies, client IP, rate limiter).
import { getSessionByToken, sha256 } from './store.js';

export const SESSION_COOKIE = 'blipplay_sid';

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function getRequestSession(req) {
  const cookies = parseCookies(req);
  return getSessionByToken(cookies[SESSION_COOKIE]);
}

export function buildSessionCookie(token, req, { clear = false } = {}) {
  const proto = req.headers?.['x-forwarded-proto'] || '';
  const isHttps = proto.includes('https') || (process.env.APP_BASE_URL || '').startsWith('https://');
  const parts = [
    `${SESSION_COOKIE}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${clear ? 0 : 90 * 24 * 60 * 60}`
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function getClientIpHash(req) {
  const forwarded = req.headers?.['x-forwarded-for'] || '';
  const ip = (forwarded.split(',')[0] || req.socket?.remoteAddress || 'local').trim();
  return sha256(ip).slice(0, 16);
}

// simple: in-memory sliding-window rate limiter per process
const rateBuckets = new Map();

export function checkRateLimit(bucketKey, { max, windowMs }) {
  const now = Date.now();
  const hits = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= max) {
    rateBuckets.set(bucketKey, hits);
    return { allowed: false, retryAfterSec: Math.ceil((windowMs - (now - hits[0])) / 1000) };
  }
  hits.push(now);
  rateBuckets.set(bucketKey, hits);
  if (rateBuckets.size > 2000) rateBuckets.clear();
  return { allowed: true, remaining: max - hits.length };
}
