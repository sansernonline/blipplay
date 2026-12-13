// The picture shown for an app or channel: its own logo when we can find one, else a line icon.
//   1. an icon URL the user set, or a channel logo from an IPTV playlist (tvg-logo)
//   2. a YouTube clip -> its thumbnail
//   3. a website -> the site's favicon (Google's favicon service, 64 px)
//   4. otherwise (raw .m3u8 / .mp4 streams) -> the line icon for its type
import { parseYouTubeInput } from '../url-parser.js';
import { el, icon } from '../os/ui.js';

const FAVICON_SERVICE = 'https://www.google.com/s2/favicons?sz=64&domain=';
const STREAM_TYPES = new Set(['hls', 'video']);

function appIconUrl(data) {
  if (data.icon) return data.icon;
  if (data.type === 'youtube') {
    const yt = parseYouTubeInput(data.url || '');
    if (yt?.videoId) return `https://i.ytimg.com/vi/${yt.videoId}/mqdefault.jpg`;
  }
  if (STREAM_TYPES.has(data.type) || !data.url) return '';
  try {
    const host = new URL(/^https?:\/\//i.test(data.url) ? data.url : `https://${data.url}`).hostname;
    return FAVICON_SERVICE + encodeURIComponent(host);
  } catch {
    return '';
  }
}

/** A box holding the app's picture; falls back to the line icon if the picture fails to load. */
export function appIcon(data, fallbackIconName, className = 'tile-icon') {
  const box = el('span', className);
  const url = appIconUrl(data);
  if (!url) {
    box.appendChild(icon(fallbackIconName));
    return box;
  }
  const img = el('img');
  img.alt = '';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  if (url.includes('i.ytimg.com')) box.classList.add('is-thumb');
  img.addEventListener('error', () => {
    box.classList.remove('is-thumb', 'has-img');
    img.replaceWith(icon(fallbackIconName));
  });
  img.src = url;
  box.classList.add('has-img');
  box.appendChild(img);
  return box;
}
