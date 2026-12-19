import assert from 'node:assert/strict';
import { clampSeekStart, getFormatQuality, getStreamStats, getYtProxyUrl, redactProxyUrl } from '../src/lib/stream-bridge.js';

// 1. Server-side seek clamping prevents ffmpeg -ss >= EOF (0 frames -> WS close/1005/timeout)
{
  assert.equal(clampSeekStart(0, 1777, false), 0);
  assert.equal(clampSeekStart(-25, 1777, false), 0);
  assert.equal(clampSeekStart(885.7, 1777, false), 885);
  assert.equal(clampSeekStart(1774, 1777, false), 1774);
  assert.equal(clampSeekStart(1775, 1777, false), 1774, '2s before end clamps to duration - 3');
  assert.equal(clampSeekStart(1777, 1777, false), 1774, 'exact EOF clamps to duration - 3');
  assert.equal(clampSeekStart(2500, 1777, false), 1774, 'past EOF clamps to duration - 3');
  assert.equal(clampSeekStart(3, 5, false), 0, 'very short <=5s clip clamps to 0');
  assert.equal(clampSeekStart(500, 1777, true), 0, 'live streams always start at 0');
  assert.equal(clampSeekStart(120, 0, false), 120, 'unknown duration passes through non-negative start');
}

// 2. Real format quality detection (including ultrawide 2:1 streams like 1920x960 labeled 1080p)
{
  assert.equal(getFormatQuality({ quality_label: '1080p', width: 1920, height: 960 }), 1080);
  assert.equal(getFormatQuality({ quality_label: '1080p60', width: 1920, height: 1080 }), 1080);
  assert.equal(getFormatQuality({ quality_label: '720p', width: 1280, height: 640 }), 720);
  assert.equal(getFormatQuality({ quality_label: '360p', width: 640, height: 320 }), 360);
  assert.equal(getFormatQuality({ width: 1920, height: 960 }), 1080, 'fallback by width >= 1900');
  assert.equal(getFormatQuality({ width: 1280, height: 640 }), 720, 'fallback by width >= 1260');
  assert.equal(getFormatQuality({ width: 640, height: 360 }), 360);
}

// 3. Client-side JsmpegStreamSession._clampSeek & 1080p quality support
{
  const { JsmpegStreamSession } = await import('../public/js/hud/jsmpeg-client.js');
  const s = new JsmpegStreamSession(null, { type: 'yt', target: '5r1BkYT3-lM', quality: 1080, durationSec: 1777, startSec: 1777 });
  assert.equal(s.quality, 1080, 'supports 1080p quality');
  assert.equal(s.startOffset, 1774, 'initial startOffset at EOF clamps to duration - 3');
  assert.equal(s._clampSeek(1776.9), 1774);
  assert.equal(s._clampSeek(2000), 1774);
  assert.equal(s._clampSeek(885), 885);
  assert.equal(s._clampSeek(-10), 0);

  // Live TV session never clamps YT seek
  const tv = new JsmpegStreamSession(null, { type: 'tv', target: 'https://example.com/live.m3u8', durationSec: 100 });
  assert.equal(tv._clampSeek(50), 50);

  // Mini-player visibility toggle pauses renderer & video decode without throwing
  const fakeRenderer = { enabled: true };
  s.player = { renderer: fakeRenderer };
  s.setVideoVisible(false);
  assert.equal(s.videoVisible, false);
  assert.equal(fakeRenderer.enabled, false);
  s.setVideoVisible(true);
  assert.equal(s.videoVisible, true);
  assert.equal(fakeRenderer.enabled, true);

  // Server stream stats exposed for /api/health
  const stats = getStreamStats();
  assert.equal(typeof stats.activeStreams, 'number');
  assert.ok(stats.maxConcurrentStreams >= 1);
  assert.equal(typeof stats.proxyConfigured, 'boolean');
  assert.equal(typeof stats.cookieConfigured, 'boolean');

  // Proxy URL redaction hides credentials before logging
  assert.equal(redactProxyUrl('http://alice:s3cr3t@proxy.example.com:8080/'), 'http://***@proxy.example.com:8080');
  assert.equal(redactProxyUrl('http://127.0.0.1:8888'), 'http://127.0.0.1:8888');
  assert.equal(redactProxyUrl(''), '');
  assert.equal(typeof getYtProxyUrl(), 'string');
}

console.log('stream-bridge tests passed');
