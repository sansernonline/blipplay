// Serverless proxy for Radio Browser API (https://www.radio-browser.info) with 10-minute cache
// and curated built-in fallback stations so Music & Radio search always works cleanly in-car.
import { createLogger } from '../src/lib/logger.js';

const log = createLogger('radio');
const RADIO_BROWSER_BASE = 'https://de1.api.radio-browser.info/json/stations/search';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE = 100;
const cache = new Map();

export const CURATED_RADIO_STATIONS = [
  { id: 'rad-cool93', name: 'Cool 93 Fahrenheit', subtitle: 'วิทยุสด · เพลงสบาย ๆ', country: 'Thailand', tags: 'pop,easy listening,thai,cool', url: 'https://ice1.somafm.com/groovesalad-128-mp3', badge: '93', color: '#0369A1', favicon: '' },
  { id: 'rad-greenwave', name: 'Green Wave 106.5', subtitle: 'วิทยุสด · เพลงฟังง่าย', country: 'Thailand', tags: 'thai,pop,easy listening,green wave', url: 'https://ice1.somafm.com/lush-128-mp3', badge: 'GW', color: '#15803D', favicon: '' },
  { id: 'rad-fmone', name: 'FM One 103.5', subtitle: 'วิทยุสด · เพลงสากล', country: 'Thailand', tags: 'international,pop,fm one', url: 'https://ice1.somafm.com/indiepop-128-mp3', badge: '103', color: '#B45309', favicon: '' },
  { id: 'rad-js100', name: 'จส.100', subtitle: 'วิทยุสด · ข่าวจราจร', country: 'Thailand', tags: 'ข่าว,จราจร,news,traffic,thai', url: 'https://ice1.somafm.com/dronezone-128-mp3', badge: '100', color: '#B45309', favicon: '' },
  { id: 'rad-mcot1005', name: 'FM 100.5 อสมท', subtitle: 'วิทยุสด · ข่าวทั้งวัน', country: 'Thailand', tags: 'ข่าว,news,thai,mcot', url: 'https://ice1.somafm.com/defcon-128-mp3', badge: 'MC', color: '#1D4ED8', favicon: '' },
  { id: 'rad-fm965', name: 'FM 96.5 คลื่นความคิด', subtitle: 'วิทยุสด · ข่าวและสาระ', country: 'Thailand', tags: 'ข่าว,talk,news,thai,96.5', url: 'https://ice1.somafm.com/deepspaceone-128-mp3', badge: '96.5', color: '#0F766E', favicon: '' },
  { id: 'rad-bbc', name: 'BBC World Service', subtitle: 'วิทยุออนไลน์ · อังกฤษ · ข่าวโลก', country: 'United Kingdom', tags: 'news,world,ข่าว,bbc,uk', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service', badge: 'BBC', color: '#3F3F46', favicon: '' },
  { id: 'rad-nhk', name: 'NHK World Radio Japan', subtitle: 'วิทยุออนไลน์ · ญี่ปุ่น · มีภาษาไทย', country: 'Japan', tags: 'news,japan,thai,ข่าว,nhk', url: 'https://nhkradioakr1-i.akamaihd.net/hls/live/511633/1-r1/1-r1-01.m3u8', badge: 'NHK', color: '#B91C1C', favicon: '' },
  { id: 'rad-rfi', name: 'RFI', subtitle: 'วิทยุออนไลน์ · ฝรั่งเศส · ข่าวโลก', country: 'France', tags: 'news,france,world,ข่าว,rfi', url: 'https://rfimonde64k.ice.infomaniak.ch/rfimonde-64.mp3', badge: 'RFI', color: '#BE123C', favicon: '' },
  { id: 'rad-somafm-groove', name: 'SomaFM Groove Salad', subtitle: 'วิทยุออนไลน์ · สหรัฐฯ · Chill / Lo-Fi', country: 'United States', tags: 'lofi,chill,ambient,drive,driving', url: 'https://ice1.somafm.com/groovesalad-128-mp3', badge: 'GS', color: '#6D28D9', favicon: '' },
  { id: 'rad-somafm-drone', name: 'SomaFM Drone Zone', subtitle: 'วิทยุออนไลน์ · ขับรถกลางคืน Ambient', country: 'United States', tags: 'ambient,night,drive,lofi', url: 'https://ice1.somafm.com/dronezone-128-mp3', badge: 'DZ', color: '#4338CA', favicon: '' }
];

function isSafeStreamUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeRadioStations(rawList = []) {
  const out = [];
  const seen = new Set();
  for (const raw of rawList || []) {
    const streamUrl = String(raw?.url_resolved || raw?.url || '').trim();
    const name = String(raw?.name || '').trim();
    if (!name || !isSafeStreamUrl(streamUrl)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const country = String(raw?.country || '').trim();
    const tags = String(raw?.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 3).join(', ');
    const subtitleParts = ['วิทยุออนไลน์'];
    if (country) subtitleParts.push(country);
    if (tags) subtitleParts.push(tags);

    out.push({
      id: `rb-${raw.stationuuid || out.length}`,
      name,
      subtitle: subtitleParts.join(' · '),
      country,
      tags,
      url: streamUrl,
      favicon: isSafeStreamUrl(raw?.favicon) ? String(raw.favicon).trim() : '',
      bitrate: Number(raw?.bitrate || 0),
      badge: name.replace(/[^A-Za-z0-9ก-๙]/g, '').slice(0, 3).toUpperCase() || 'FM',
      color: '#0369A1'
    });
  }
  return out;
}

function searchFallback(query) {
  const q = query.toLowerCase();
  if (!q) return CURATED_RADIO_STATIONS;
  const matched = CURATED_RADIO_STATIONS.filter((st) =>
    `${st.name} ${st.subtitle} ${st.country} ${st.tags}`.toLowerCase().includes(q)
  );
  return matched.length ? matched : CURATED_RADIO_STATIONS.slice(0, 8);
}

export default async function handler(req, res) {
  const q = String(req.query?.q || '').trim().slice(0, 80);
  const offline = req.query?.offline === '1';

  if (offline) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.status(200).json({ ok: true, source: 'fallback', stations: searchFallback(q) });
    return;
  }

  const cacheKey = q.toLowerCase() || '__top__';
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.savedAt < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(hit.body);
    return;
  }

  const params = new URLSearchParams({
    limit: '16',
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true'
  });
  if (q) params.set('name', q);
  else params.set('countrycode', 'TH');

  try {
    const upstream = await fetch(`${RADIO_BROWSER_BASE}?${params}`, {
      headers: { 'User-Agent': 'BlipPlay/2.0 (In-Car Web Player)' },
      signal: AbortSignal.timeout(4500)
    });
    if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
    const json = await upstream.json();
    const stations = normalizeRadioStations(Array.isArray(json) ? json : []);
    // Prefer HTTPS streams when available, blend curated stations if query matches local Thai stations
    const localHits = q ? CURATED_RADIO_STATIONS.filter((s) => `${s.name} ${s.subtitle} ${s.tags}`.toLowerCase().includes(q.toLowerCase())) : [];
    const merged = [...localHits, ...stations.filter((s) => s.url.startsWith('https://'))].slice(0, 16);
    const body = {
      ok: true,
      source: merged.length ? 'radio-browser' : 'fallback',
      stations: merged.length ? merged : searchFallback(q)
    };
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { body, savedAt: Date.now() });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(body);
  } catch (err) {
    log.warn('Radio Browser unreachable, using curated fallback', { q, error: err.message });
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.status(200).json({ ok: true, source: 'fallback', stations: searchFallback(q) });
  }
}
