import assert from 'node:assert/strict';
import {
  validateSearchInput,
  buildSearchParams,
  normalizeSearchResponse,
  describeApiError,
  decodeEntities,
  validateApiRequest,
  buildPopularParams,
  buildChannelParams,
  normalizeVideoList,
  normalizeChannel,
  normalizePlaylistItems,
  formatIsoDuration,
  parseChannelInput,
  formatCount
} from '../public/js/youtube-api.js';
import handler from '../api/youtube.js';

// Input checks
assert.equal(validateSearchInput({ q: '  ' }).ok, false);
assert.equal(validateSearchInput({ q: 'x', channelId: 'not-a-channel' }).ok, false);
assert.equal(validateSearchInput({ q: 'x', pageToken: 'bad token!' }).ok, false);
assert.deepEqual(validateSearchInput({ q: ' ข่าว ', type: 'channel' }).value.type, 'channel');
assert.equal(validateSearchInput({ q: 'x', type: 'playlist' }).value.type, 'video');

// Video search only returns embeddable clips
const videoParams = buildSearchParams(validateSearchInput({ q: 'lofi', regionCode: 'th' }).value);
assert.equal(videoParams.get('videoEmbeddable'), 'true');
assert.equal(videoParams.get('type'), 'video');
assert.equal(videoParams.get('regionCode'), 'TH');

// Channel search has no video-only filters
const channelParams = buildSearchParams(validateSearchInput({ q: 'news', type: 'channel' }).value);
assert.equal(channelParams.get('type'), 'channel');
assert.equal(channelParams.has('videoEmbeddable'), false);

// Listing one channel's clips: newest first, still embeddable only
const channelId = 'UC' + 'a'.repeat(22);
const listParams = buildSearchParams(validateSearchInput({ channelId }).value);
assert.equal(listParams.get('channelId'), channelId);
assert.equal(listParams.get('order'), 'date');
assert.equal(listParams.get('videoEmbeddable'), 'true');

// Response shape
const sample = {
  nextPageToken: 'CBgQAA',
  items: [
    {
      id: { kind: 'youtube#video', videoId: 'aqz-KE-bpKQ' },
      snippet: {
        title: 'Rock &amp; Roll &#39;Live&#39;',
        channelId,
        channelTitle: 'Blender',
        liveBroadcastContent: 'live',
        thumbnails: { medium: { url: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/mqdefault.jpg' } }
      }
    },
    {
      id: { kind: 'youtube#channel', channelId },
      snippet: { title: 'Thai PBS', description: 'ข่าว', thumbnails: { default: { url: 'https://yt3.ggpht.com/x' } } }
    },
    { id: { kind: 'youtube#playlist', playlistId: 'PL1' }, snippet: {} }
  ]
};
const normalized = normalizeSearchResponse(sample);
assert.equal(normalized.items.length, 2);
assert.equal(normalized.items[0].title, "Rock & Roll 'Live'");
assert.equal(normalized.items[0].isLive, true);
assert.equal(normalized.items[1].kind, 'channel');
assert.equal(normalized.nextPageToken, 'CBgQAA');
assert.equal(decodeEntities('A&#8217;B'), 'A’B');

// Error messages
assert.match(describeApiError(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }), /โควตา/);
assert.match(describeApiError(400, { error: { errors: [{ reason: 'keyInvalid' }] } }), /API Key/);

// Popular / channel / uploads helpers
assert.equal(formatIsoDuration('PT1H2M3S'), '1:02:03');
assert.equal(formatIsoDuration('PT4M5S'), '4:05');
assert.equal(formatIsoDuration('P0D'), '');
assert.equal(buildPopularParams({ regionCode: 'TH' }).get('chart'), 'mostPopular');
assert.equal(buildChannelParams({ handle: '@ThaiPBS' }).get('forHandle'), '@ThaiPBS');
assert.deepEqual(parseChannelInput('https://www.youtube.com/@ThaiPBS/videos'), { handle: '@ThaiPBS' });
assert.deepEqual(parseChannelInput('youtube.com/channel/' + channelId), { id: channelId });
assert.equal(parseChannelInput('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), null);
assert.equal(parseChannelInput('https://example.com/@x'), null);
assert.equal(formatCount(1234567), '1.2 ล้าน');

const popular = normalizeVideoList({ items: [
  { id: 'aaaaaaaaaaa', snippet: { title: 'A', channelId, channelTitle: 'C' }, contentDetails: { duration: 'PT3M2S' }, status: { embeddable: true } },
  { id: 'bbbbbbbbbbb', snippet: { title: 'B' }, status: { embeddable: false } }
] });
assert.equal(popular.items.length, 1, 'non-embeddable popular clips are dropped');
assert.equal(popular.items[0].duration, '3:02');

const channel = normalizeChannel({ items: [{ id: channelId, snippet: { title: 'Thai PBS', thumbnails: { default: { url: 'https://yt3.ggpht.com/a' } } }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'a'.repeat(22) } }, statistics: { subscriberCount: '2500000' } }] });
assert.equal(channel.uploadsPlaylistId, 'UU' + 'a'.repeat(22));
assert.equal(channel.subscriberCount, 2500000);
assert.equal(normalizeChannel({ items: [] }), null);

const uploads = normalizePlaylistItems({ items: [
  { snippet: { title: 'Clip', videoOwnerChannelTitle: 'Thai PBS', videoOwnerChannelId: channelId }, contentDetails: { videoId: 'ccccccccccc' }, status: { privacyStatus: 'public' } },
  { snippet: { title: 'Private video' }, contentDetails: { videoId: 'ddddddddddd' }, status: { privacyStatus: 'private' } }
] });
assert.equal(uploads.items.length, 1);
assert.equal(uploads.items[0].id, 'ccccccccccc');

// What the server lets through
assert.equal(validateApiRequest({ resource: 'commentThreads', part: 'snippet' }).ok, false);
assert.equal(validateApiRequest({ resource: 'videos', part: 'snippet', key: 'steal' }).ok, false);
assert.equal(validateApiRequest({ resource: 'videos', part: 'snippet', chart: 'most<Popular>' }).ok, false);
assert.equal(validateApiRequest({ resource: 'videos', chart: 'mostPopular' }).ok, false, 'part is required');
assert.equal(validateApiRequest({ resource: 'search', part: 'snippet', q: 'ข่าว เช้านี้' }).ok, true);
assert.equal(validateApiRequest({ resource: 'search', part: 'snippet', maxResults: '500' }).ok, false);

// Serverless endpoint (fake res + stubbed fetch)
function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; };
  return res;
}

delete process.env.YOUTUBE_API_KEY;
let res = fakeRes();
await handler({ query: { resource: 'search', part: 'snippet', q: 'x' } }, res);
assert.equal(res.statusCode, 503);

process.env.YOUTUBE_API_KEY = 'test-key';
let upstreamCalls = 0;
let lastUpstreamUrl = '';
globalThis.fetch = async (url) => {
  upstreamCalls++;
  lastUpstreamUrl = url;
  return { ok: true, status: 200, json: async () => sample };
};

const searchQuery = { resource: 'search', ...Object.fromEntries(buildSearchParams(validateSearchInput({ q: 'lofi' }).value)) };
res = fakeRes();
await handler({ query: searchQuery }, res);
assert.equal(res.statusCode, 200);
assert.equal(normalizeSearchResponse(res.body).items.length, 2);
assert.match(lastUpstreamUrl, /\/youtube\/v3\/search\?/);
assert.match(lastUpstreamUrl, /key=test-key/);
assert.match(lastUpstreamUrl, /videoEmbeddable=true/);

res = fakeRes();
await handler({ query: searchQuery }, res);
assert.equal(upstreamCalls, 1, 'second identical request should come from cache');

res = fakeRes();
await handler({ query: { resource: 'activities', part: 'snippet' } }, res);
assert.equal(res.statusCode, 400);

globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) });
res = fakeRes();
await handler({ query: { resource: 'videos', part: 'snippet', chart: 'mostPopular' } }, res);
assert.equal(res.statusCode, 403);
assert.match(res.body.error, /โควตา/);

// owner 2026-12-15: real channel logos, many channel ids in one call
{
  const { buildChannelLogosParams, normalizeChannelLogos } = await import('../public/js/youtube-api.js');
  const a = 'UC' + 'a'.repeat(22), b = 'UC' + 'b'.repeat(22);
  const params = buildChannelLogosParams([a, b, a, 'bad id']);
  assert.equal(params.get('id'), `${a},${b}`, 'dedupes and drops bad ids');
  assert.equal(validateApiRequest({ resource: 'channels', part: 'snippet', id: `${a},${b}` }).ok, true, 'server accepts a list of channel ids');
  assert.equal(validateApiRequest({ resource: 'channels', part: 'snippet', id: `${a},<script>` }).ok, false, 'server rejects anything else');
  assert.deepEqual(normalizeChannelLogos({ items: [
    { id: a, snippet: { thumbnails: { default: { url: 'https://yt3.ggpht.com/x' } } } },
    { id: b, snippet: { thumbnails: { default: { url: 'javascript:alert(1)' } } } }
  ] }), { [a]: 'https://yt3.ggpht.com/x' }, 'keeps https pictures only');
}
console.log('youtube-api: all checks passed');

// Signed-in user's data
import { buildSubscriptionsParams, buildLikedParams, normalizeSubscriptions, normalizePlaylists } from '../public/js/youtube-api.js';
import configHandler from '../api/config.js';
assert.equal(buildSubscriptionsParams().get('mine'), 'true');
assert.equal(buildLikedParams().get('myRating'), 'like');
const subs = normalizeSubscriptions({ items: [{ snippet: { title: 'Thai PBS', resourceId: { channelId } } }, { snippet: { title: 'broken' } }], nextPageToken: 'P2' });
assert.deepEqual(subs.items.map((c) => c.id), [channelId]);
assert.equal(subs.nextPageToken, 'P2');
const lists = normalizePlaylists({ items: [{ id: 'PL123', snippet: { title: 'ขับรถ' }, contentDetails: { itemCount: 12 } }] });
assert.equal(lists.items[0].count, 12);

process.env.GOOGLE_CLIENT_ID = 'abc.apps.googleusercontent.com';
const cfgRes = fakeRes();
configHandler({}, cfgRes);
assert.equal(cfgRes.body.googleClientId, 'abc.apps.googleusercontent.com');
console.log('youtube-api: signed-in data checks passed');
