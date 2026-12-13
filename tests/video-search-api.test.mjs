import assert from 'node:assert/strict';
import { validateVideoInput, buildVideoParams, normalizeVideoResponse, VIDEO_RESULTS_PER_PAGE } from '../public/js/video-search-api.js';
import handler from '../api/video-search.js';

assert.equal(validateVideoInput({ q: ' ' }).ok, false);
assert.equal(validateVideoInput({ q: 'x', page: '10' }).ok, false);
const input = validateVideoInput({ q: 'ข่าว', page: '2', country: 'th' }).value;
const params = buildVideoParams(input);
assert.equal(params.get('offset'), '2');
assert.equal(params.get('country'), 'TH');
assert.equal(params.get('count'), String(VIDEO_RESULTS_PER_PAGE));

const sample = {
  type: 'videos',
  results: [
    { type: 'video_result', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', title: 'Big <strong>Buck</strong> Bunny', description: 'Open movie &amp; more', age: '2 years ago', thumbnail: { src: 'https://imgs.search.brave.com/a.jpg' }, video: { duration: '10:34', creator: 'Blender' } },
    { type: 'video_result', url: 'https://vimeo.com/1', title: 'No thumb', video: {} },
    { type: 'video_result', url: 'javascript:alert(1)', title: 'bad' }
  ]
};
const page = normalizeVideoResponse(sample, 0);
assert.equal(page.results.length, 2);
assert.equal(page.results[0].title, 'Big Buck Bunny');
assert.equal(page.results[0].description, 'Open movie & more');
assert.equal(page.results[0].duration, '10:34');
assert.equal(page.results[0].host, 'youtube.com');
assert.equal(page.results[1].thumb, '');
assert.equal(page.nextPage, null, 'short page means no more pages');

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; };
  return res;
}
delete process.env.BRAVE_SEARCH_API_KEY;
let res = fakeRes();
await handler({ query: { q: 'x' } }, res);
assert.equal(res.statusCode, 503);

process.env.BRAVE_SEARCH_API_KEY = 'brave-test';
let seenHeaders = null;
globalThis.fetch = async (url, opts) => { seenHeaders = opts.headers; return { ok: true, status: 200, json: async () => sample }; };
res = fakeRes();
await handler({ query: { q: 'bunny' } }, res);
assert.equal(res.statusCode, 200);
assert.equal(seenHeaders['X-Subscription-Token'], 'brave-test');
assert.equal(res.body.results.length, 2);

globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
res = fakeRes();
await handler({ query: { q: 'other' } }, res);
assert.equal(res.statusCode, 502);
assert.match(res.body.error, /เครดิต/);
console.log('video-search-api: all checks passed');
