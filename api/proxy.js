// CORS Proxy for .m3u / .m3u8 IPTV streams with SSRF protection (DNS lookup + manual redirects).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createLogger } from '../src/lib/logger.js';

const log = createLogger('proxy');
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

function isPrivateIp(ip) {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '');
  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

async function resolveSafeUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;

  if (isIP(host)) {
    return isPrivateIp(host) ? null : u;
  }
  try {
    const records = await lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) return null;
    return u;
  } catch {
    return null;
  }
}

function rewriteM3u8(body, baseUrl) {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, rel) => {
          try {
            const abs = new URL(rel, baseUrl).toString();
            return `URI="/api/proxy?url=${encodeURIComponent(abs)}"`;
          } catch {
            return _m;
          }
        });
      }
      try {
        const abs = new URL(trimmed, baseUrl).toString();
        return `/api/proxy?url=${encodeURIComponent(abs)}`;
      } catch {
        return line;
      }
    })
    .join('\n');
}

async function fetchWithSafeRedirects(startUrl) {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const upstream = await fetch(current.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BlipPlay/2.0)' }
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      const loc = upstream.headers.get('location');
      if (!loc) return { upstream, finalUrl: current };
      const next = await resolveSafeUrl(new URL(loc, current).toString());
      if (!next) throw new Error('Redirect target blocked');
      current = next;
      continue;
    }
    return { upstream, finalUrl: current };
  }
  throw new Error('Too many redirects');
}

export default async function handler(req, res) {
  const target = await resolveSafeUrl(req.query?.url);
  if (!target) {
    res.status(400).json({ error: 'Invalid or disallowed target URL' });
    return;
  }

  try {
    const { upstream, finalUrl } = await fetchWithSafeRedirects(target);
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');

    const isPlaylist =
      contentType.includes('mpegurl') ||
      finalUrl.pathname.toLowerCase().endsWith('.m3u8') ||
      finalUrl.pathname.toLowerCase().endsWith('.m3u');

    if (isPlaylist) {
      const text = await upstream.text();
      res.status(upstream.status).send(rewriteM3u8(text, finalUrl.toString()));
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BODY_BYTES) {
      res.status(413).json({ error: 'Upstream media segment too large' });
      return;
    }
    res.status(upstream.status).send(buf);
  } catch (err) {
    log.warn('Proxy upstream fetch failed', { host: target.hostname, error: err.message });
    res.status(502).json({ error: `Upstream fetch failed: ${err.message}` });
  }
}
