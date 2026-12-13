import assert from 'node:assert/strict';
import {
  parseYouTubeInput,
  buildYouTubeEmbedUrl,
  isYouTubeNonEmbeddablePage,
  isLikelyUrlOrMedia,
  parseTwitchInput,
  resolveMediaSource,
  parseM3uPlaylist,
  isMixedContentRisk,
  isM3uPlaylistUrl
} from '../public/js/url-parser.js';

// 1. YouTube URL variants
assert.deepEqual(parseYouTubeInput('https://www.youtube.com/watch?v=jfKfPfyJRdk'), {
  videoId: 'jfKfPfyJRdk',
  playlistId: null
});
assert.deepEqual(parseYouTubeInput('https://youtu.be/xRPjKQtRXR8?t=30'), {
  videoId: 'xRPjKQtRXR8',
  playlistId: null
});
assert.deepEqual(parseYouTubeInput('https://www.youtube.com/live/LXb3EKWsInQ'), {
  videoId: 'LXb3EKWsInQ',
  playlistId: null
});
assert.deepEqual(parseYouTubeInput('https://www.youtube.com/shorts/dQw4w9WgXcQ'), {
  videoId: 'dQw4w9WgXcQ',
  playlistId: null
});
assert.deepEqual(parseYouTubeInput('https://www.youtube.com/playlist?list=PL12345'), {
  videoId: null,
  playlistId: 'PL12345'
});
assert.deepEqual(parseYouTubeInput('jfKfPfyJRdk'), {
  videoId: 'jfKfPfyJRdk',
  playlistId: null
});

// 2. Embed URL builder (clean URL without fragile origin/enablejsapi params)
const embedUrl = buildYouTubeEmbedUrl(
  { videoId: 'LXb3EKWsInQ', playlistId: null },
  { noCookie: true, autoplay: true }
);
assert.ok(embedUrl.startsWith('https://www.youtube-nocookie.com/embed/LXb3EKWsInQ?'));
assert.ok(!embedUrl.includes('enablejsapi=1'));

// 2b. YouTube non-embeddable page & Omnibox URL/Search classifier
assert.equal(isYouTubeNonEmbeddablePage('https://www.youtube.com'), true);
assert.equal(isYouTubeNonEmbeddablePage('https://www.youtube.com/results?search_query=tesla'), true);
assert.equal(isYouTubeNonEmbeddablePage('https://www.youtube.com/watch?v=LXb3EKWsInQ'), false);
assert.equal(isLikelyUrlOrMedia('windy.com'), true);
assert.equal(isLikelyUrlOrMedia('LXb3EKWsInQ'), true);
assert.equal(isLikelyUrlOrMedia('lofi hip hop'), false);

const ytHomeResolved = resolveMediaSource('https://www.youtube.com');
assert.equal(ytHomeResolved.blocksIframe, true);

// 3. Twitch parser & parent domain injection
assert.deepEqual(parseTwitchInput('https://www.twitch.tv/nasa'), {
  kind: 'channel',
  id: 'nasa'
});
const twResolved = resolveMediaSource('https://www.twitch.tv/nasa', 'auto', {
  hostname: 'my-tesla-app.pages.dev'
});
assert.equal(twResolved.ok, true);
assert.equal(twResolved.type, 'twitch');
assert.ok(twResolved.playUrl.includes('parent=my-tesla-app.pages.dev'));

// 4. HLS & MP4 auto-detection
const hlsResolved = resolveMediaSource('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8?token=abc');
assert.equal(hlsResolved.ok, true);
assert.equal(hlsResolved.type, 'hls');

const mp4Resolved = resolveMediaSource('https://cdn.example.com/clip.mp4');
assert.equal(mp4Resolved.ok, true);
assert.equal(mp4Resolved.type, 'video');

// 5. M3U playlist parsing
const m3uSample = `#EXTM3U
#EXTINF:-1 group-title="News",Thai PBS
https://example.com/thaipbs/playlist.m3u8
#EXTINF:-1,Sample MP4
https://example.com/video.mp4
`;
const parsedList = parseM3uPlaylist(m3uSample);
assert.equal(parsedList.length, 2);
assert.deepEqual(parsedList[0], {
  title: 'Thai PBS',
  group: 'News',
  logo: '',
  url: 'https://example.com/thaipbs/playlist.m3u8',
  type: 'hls'
});
assert.equal(parsedList[1].type, 'video');

// 6. Mixed content check
assert.equal(isMixedContentRisk('http://iptv.local/live.m3u8', 'https:'), true);
assert.equal(isMixedContentRisk('https://iptv.local/live.m3u8', 'https:'), false);

console.log('All url-parser tests passed!');

// DRM / iframe-blocking sites always open in a new tab
for (const url of ['https://www.netflix.com/browse', 'disneyplus.com', 'https://www.primevideo.com']) {
  const drm = resolveMediaSource(url);
  assert.equal(drm.ok, true);
  assert.equal(drm.blocksIframe, true, url);
}
assert.equal(resolveMediaSource('https://embed.windy.com/embed2.html').blocksIframe, undefined);

// .m3u playlist files are channel lists, .m3u8 is one stream
assert.equal(isM3uPlaylistUrl('https://iptv-org.github.io/iptv/countries/th.m3u'), true);
assert.equal(isM3uPlaylistUrl('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'), false);
assert.equal(resolveMediaSource('https://example.com/live/index.m3u8?token=abc').type, 'hls');

console.log('url-parser: new-tab hosts and playlist checks passed');

// IPTV channel logos (tvg-logo) are kept, https only
const withLogo = parseM3uPlaylist('#EXTM3U\n#EXTINF:-1 tvg-logo="https://example.com/a.png" group-title="ข่าว",ช่อง A\nhttps://example.com/a.m3u8\n#EXTINF:-1 tvg-logo="http://example.com/b.png",ช่อง B\nhttps://example.com/b.m3u8');
assert.equal(withLogo[0].logo, 'https://example.com/a.png');
assert.equal(withLogo[1].logo, '');
console.log('url-parser: playlist logo checks passed');

// Video sites from search results: framing-blocked ones open a new tab, Vimeo/Dailymotion use their embed players
assert.equal(resolveMediaSource('https://www.facebook.com/watch/?v=123').blocksIframe, true);
assert.equal(resolveMediaSource('https://www.tiktok.com/@a/video/1').blocksIframe, true);
assert.equal(resolveMediaSource('https://vimeo.com/76979871').playUrl, 'https://player.vimeo.com/video/76979871');
assert.equal(resolveMediaSource('https://www.dailymotion.com/video/x8abc12').playUrl, 'https://www.dailymotion.com/embed/video/x8abc12');
assert.equal(resolveMediaSource('https://www.dailymotion.com/video/x8abc12').externalUrl, 'https://www.dailymotion.com/video/x8abc12');
console.log('url-parser: video-site checks passed');
