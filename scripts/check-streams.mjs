// Checks that every Phase 1 radio and TV stream still answers, the way a browser would ask for it.
// Run: npm run check:streams   (needs internet; exit 1 when any stream is down)
// For HLS it opens the playlist, then the first variant and one segment, and times the segment:
// a segment that takes longer than it plays will stutter in the car.
import { PHASE1_MUSIC_TRACKS, PHASE1_TV_CHANNELS } from '../public/js/apps/phase1-data.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT_MS = 20000;

async function get(url, { bytes = false } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (bytes) return res;
  return res.text();
}

const firstUri = (text) => text.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));

async function checkHls(url) {
  let text = await get(url);
  let base = url;
  if (text.includes('#EXT-X-STREAM-INF')) {
    base = new URL(firstUri(text), url).href;
    text = await get(base);
  }
  const dur = Number((text.match(/#EXTINF:([\d.]+)/) || [])[1] || 0);
  const seg = new URL(firstUri(text), base).href;
  const t0 = Date.now();
  const res = await get(seg, { bytes: true });
  await res.arrayBuffer();
  const secs = (Date.now() - t0) / 1000;
  const slow = dur > 0 && secs > dur;
  return `${slow ? 'SLOW' : 'OK  '} segment ${dur}s loaded in ${secs.toFixed(1)}s`;
}

async function checkAudio(url) {
  const res = await get(url, { bytes: true });
  const reader = res.body.getReader();
  await reader.read();
  await reader.cancel();
  return 'OK  ';
}

const jobs = [
  ...PHASE1_MUSIC_TRACKS.filter((t) => t.url && !/youtube\.com/.test(t.url)).map((t) => ['radio', t.name, t.url, checkAudio]),
  ...PHASE1_TV_CHANNELS.map((c) => [`tv ${c.num}`, c.name, c.url, checkHls])
];

const results = await Promise.all(jobs.map(async ([kind, name, url, fn]) => {
  try {
    if (!url) throw new Error('no source');
    return { kind, name, ok: true, msg: await fn(url) };
  } catch (err) {
    return { kind, name, ok: false, msg: `DOWN ${err.name === 'TimeoutError' ? 'timeout' : err.message}` };
  }
}));

for (const r of results) console.log(`${r.msg.padEnd(40)} ${r.kind.padEnd(6)} ${r.name}`);
const down = results.filter((r) => !r.ok);
console.log(`\n${results.length - down.length}/${results.length} streams answer${down.length ? ` · down: ${down.map((r) => r.name).join(', ')}` : ''}`);
process.exit(down.length ? 1 : 0);
