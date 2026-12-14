import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDataDir = mkdtempSync(join(tmpdir(), 'blipplay-phase1-'));
process.env.DATA_DIR = tempDataDir;
process.env.LOG_SILENT = '1';
process.env.YOUTUBE_API_KEY = 'AIzaFakePhase1Key';
delete process.env.ENFORCE_SEARCH_QUOTA;

const {
  buildPopularParams,
  buildVideoDetailsParams,
  formatRelativeDate,
  formatViewCount,
  normalizeVideoList,
  validateApiRequest
} = await import('../public/js/youtube-api.js');
const { normalizeRadioStations } = await import('../api/radio.js');
const { createAppServer } = await import('../server.js');

// 1. YouTube Data API helpers: statistics + batch id validation + formatting
{
  const pop = buildPopularParams({ regionCode: 'TH' });
  assert.match(pop.get('part'), /statistics/, 'mostPopular should request statistics for viewCount');

  const details = buildVideoDetailsParams(['abc12345678', 'xyz98765432']);
  assert.equal(details.get('id'), 'abc12345678,xyz98765432');
  assert.match(details.get('part'), /statistics/);

  const longIds = Array.from({ length: 12 }, (_, i) => `vid000000${String(i).padStart(2, '0')}`).join(',');
  const checked = validateApiRequest({
    resource: 'videos',
    part: 'snippet,contentDetails,statistics,status',
    id: longIds
  });
  assert.equal(checked.ok, true, 'videos.list should accept comma-separated batch video IDs > 64 chars');

  const normalized = normalizeVideoList({
    items: [
      {
        id: 'vid1',
        snippet: {
          title: 'Tesla Model Y Review',
          channelId: 'UC1234567890123456789012',
          channelTitle: 'Spin9',
          publishedAt: '2026-12-12T10:00:00Z',
          thumbnails: { medium: { url: 'https://i.ytimg.com/vi/vid1/mqdefault.jpg' } }
        },
        contentDetails: { duration: 'PT17M28S' },
        statistics: { viewCount: '245120' },
        status: { embeddable: true }
      }
    ]
  });
  assert.equal(normalized.items.length, 1);
  assert.equal(normalized.items[0].viewCount, 245120);
  assert.equal(normalized.items[0].publishedAt, '2026-12-12T10:00:00Z');
  assert.equal(normalized.items[0].duration, '17:28');

  assert.equal(formatViewCount(245120, 'th'), '245K ครั้ง');
  assert.equal(formatViewCount(245120, 'en'), '245K views');
  assert.equal(formatViewCount(1250000, 'th'), '1.3M ครั้ง');
  assert.equal(formatViewCount(1250000, 'en'), '1.3M views');

  const now = new Date('2026-12-14T10:00:00Z');
  assert.equal(formatRelativeDate('2026-12-12T10:00:00Z', 'th', now), '2 วันที่แล้ว');
  assert.equal(formatRelativeDate('2026-12-12T10:00:00Z', 'en', now), '2 days ago');
  assert.equal(formatRelativeDate('2026-12-14T04:00:00Z', 'th', now), '6 ชม. ที่แล้ว');
  assert.equal(formatRelativeDate('2026-12-14T04:00:00Z', 'en', now), '6 hr ago');
}

// 2. Radio Browser normalization filters unsafe/empty URLs and extracts clean metadata
{
  const cleaned = normalizeRadioStations([
    {
      stationuuid: 'st-1',
      name: '  Cool Fahrenheit 93  ',
      url_resolved: 'https://stream.example.com/cool93.mp3',
      country: 'Thailand',
      tags: 'pop,easy listening',
      favicon: 'https://img.example.com/cool.png',
      bitrate: 128
    },
    {
      stationuuid: 'st-bad',
      name: 'Broken JS Scheme',
      url_resolved: 'javascript:alert(1)'
    }
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].name, 'Cool Fahrenheit 93');
  assert.equal(cleaned[0].url, 'https://stream.example.com/cool93.mp3');
  assert.equal(cleaned[0].country, 'Thailand');
}

// 3. HTTP Integration: Phase 1 config, no per-user YouTube quota block, /api/radio fallback
const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // Config exposes phase=1 and enforceSearchQuota=false
  {
    const res = await fetch(`${baseUrl}/api/config`);
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.phase, 1);
    assert.equal(json.termsVersion, '1.0');
    assert.equal(json.enforceSearchQuota, false);
  }

  // Phase 1 has no phone system: pairing, sessions, sync and the /pair page answer 404, config says so
  {
    const cfg = await (await fetch(`${baseUrl}/api/config`)).json();
    assert.equal(cfg.phoneEnabled, false);
    for (const [method, path] of [['POST', '/api/auth/qr/start'], ['POST', '/api/auth/qr/approve'], ['POST', '/api/auth/qr/poll'],
      ['GET', '/api/auth/me'], ['POST', '/api/auth/logout'], ['POST', '/api/account/delete'], ['GET', '/api/sync/state'],
      ['GET', '/pair'], ['GET', '/pair.html'], ['GET', '/pair/'], ['GET', '/Pair.html'], ['GET', '/%70air.html'],
      ['GET', '/js/os/qr-sync.js'], ['GET', '/JS/os/QR-sync.js'], ['GET', '/js/os/%71r-sync.js'], ['GET', '/api/auth/%6De'], ['GET', '/%E0%A4%A']]) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(res.status, 404, `${method} ${path} must be off in phase 1`);
    }
    assert.equal((await fetch(`${baseUrl}/`)).status, 200, 'car screen still served');
  }

  // /api/radio returns stations cleanly (mocking offline upstream via query flag or timeout fallback)
  {
    const res = await fetch(`${baseUrl}/api/radio?q=cool&offline=1`);
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.ok(Array.isArray(json.stations) && json.stations.length >= 1);
  }

  // /api/tickets accepts Phase 1 categories (play_error, av_error, tv_error, search_error, feature)
  {
    const res = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'av_error',
        message: 'Audio delayed on Channel 3 HD',
        contact: 'driver@example.com'
      })
    });
    const json = await res.json();
    assert.equal(res.status, 201);
    assert.equal(json.ok, true);
    assert.match(json.ticketCode, /^BP-\d{6}-[A-Z0-9]{4}$/);
  }
} finally {
  server.close();
  rmSync(tempDataDir, { recursive: true, force: true });
}

console.log('phase1 tests passed');
