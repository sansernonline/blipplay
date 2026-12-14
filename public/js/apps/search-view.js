// YouTube Browse (4-Column Grid — car-03) & Unified Search Results (2-Column Cards + Queue — car-02):
import { $, el, icon, iconButton, openInNewTab } from '../os/ui.js';
import {
  searchYouTube, searchVideos, getPopularVideos, getChannel, getChannelUploads,
  getMySubscriptions, getMyPlaylists, getMyPlaylistItems, getMyLikedVideos
} from './search-client.js';
import { formatCount } from '../youtube-api.js';
import { logoFor } from './logos.js';

const SKELETON_COUNT = 8;
const YT_FAVICON = 'https://www.google.com/s2/favicons?sz=64&domain=youtube.com';
const TAB_MODES = ['popular', 'subs', 'playlists', 'liked'];
const TAB_TITLES = { popular: 'YouTube', subs: 'ช่องที่ติดตาม', playlists: 'เพลย์ลิสต์ของฉัน', liked: 'คลิปที่ถูกใจ' };
const AV_PALETTE = ['#E52222', '#0369A1', '#6D28D9', '#0F766E', '#C2410C', '#1D4ED8', '#BE123C'];

function channelColor(name) {
  const s = String(name || 'YT');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
  return AV_PALETTE[Math.abs(h) % AV_PALETTE.length];
}

function channelInitials(name) {
  return String(name || 'YT').trim().slice(0, 2).toUpperCase();
}

export function createSearchView({
  getSettings, onPlay, onEnqueue, getTvChannels,
  onTogglePin, isPinned, onToggleChannelPin, isChannelPinned,
  onOpenSettings, onShow, isSignedIn
}) {
  const list = $('results-grid');
  const stateBox = $('results-state');
  const moreBtn = $('btn-results-more');
  const backBtn = $('btn-results-back');
  const channelHead = $('channel-head');
  const tabs = $('yt-tabs');
  const srcTabs = $('search-source-tabs');
  const ytChips = $('yt-chips');
  channelHead.querySelector('[data-channel-avatar]').addEventListener('error', (e) => e.target.classList.add('hidden'));

  let current = null;
  let parentView = null;
  let cursor = null;
  let results = [];
  let searchSourceFilter = 'all'; // 'all' | 'youtube' | 'web' | 'tv'
  let requestId = 0;

  function matchingTvResults(q) {
    const channels = typeof getTvChannels === 'function' ? getTvChannels() : [];
    const term = String(q || '').trim().toLowerCase();
    if (!term) return [];
    return channels
      .filter((c) => c.name.toLowerCase().includes(term) || (c.group || '').toLowerCase().includes(term))
      .map((c) => ({
        id: c.id,
        kind: 'tv',
        title: c.name,
        url: c.url,
        type: 'hls',
        host: 'ทีวีสด',
        creator: c.group || 'ฟรีทีวีไทย',
        thumb: c.icon || '',
        isLive: true,
        duration: 'LIVE'
      }));
  }

  async function fetchPage(view, nextCursor) {
    const settings = getSettings();
    const pageToken = nextCursor?.pageToken || '';
    if (view.mode === 'popular') return fromYouTube(await getPopularVideos({ pageToken }, settings));
    if (view.mode === 'liked') return fromYouTube(await getMyLikedVideos({ pageToken }, settings));
    if (view.mode === 'playlist') return fromYouTube(await getMyPlaylistItems({ playlistId: view.playlist.id, pageToken }, settings));
    if (view.mode === 'subs' || view.mode === 'playlists') {
      const page = view.mode === 'subs' ? await getMySubscriptions({ pageToken }, settings) : await getMyPlaylists({ pageToken }, settings);
      return { results: page.items, cursor: page.nextPageToken ? { source: 'youtube', pageToken: page.nextPageToken } : null };
    }
    if (view.mode === 'channel') {
      if (!view.channel.uploadsPlaylistId) {
        Object.assign(view.channel, await getChannel(view.channel, settings));
        renderChannelHead(view.channel);
      }
      if (!view.channel.uploadsPlaylistId) return { results: [], cursor: null };
      const page = await getChannelUploads({ playlistId: view.channel.uploadsPlaylistId, pageToken: nextCursor?.pageToken || '' }, settings);
      return fromYouTube(page);
    }

    const tvMatches = !nextCursor ? matchingTvResults(view.q) : [];
    if (searchSourceFilter === 'tv') {
      return { results: tvMatches, cursor: null };
    }

    let youtubeError = null;
    if ((!nextCursor || nextCursor.source === 'youtube') && searchSourceFilter !== 'web') {
      try {
        const page = await searchYouTube({ q: view.q, type: 'video', pageToken: nextCursor?.pageToken || '' }, settings);
        const yt = fromYouTube(page);
        return { results: [...tvMatches, ...yt.results], cursor: yt.cursor };
      } catch (err) {
        if (!err.isNotConfigured || nextCursor) {
          if (tvMatches.length) return { results: tvMatches, cursor: null };
          throw err;
        }
        youtubeError = err;
      }
    }
    try {
      const page = await searchVideos({ q: view.q, page: nextCursor?.page || 0 }, settings);
      return {
        results: [...tvMatches, ...page.results.map((r) => ({ ...r, kind: 'web' }))],
        cursor: page.nextPage === null ? null : { source: 'all', page: page.nextPage }
      };
    } catch (err) {
      if (tvMatches.length) return { results: tvMatches, cursor: null };
      throw err.isNotConfigured && youtubeError ? youtubeError : err;
    }
  }

  function fromYouTube(page) {
    const mapped = page.items
      .filter((item) => item.kind === 'video')
      .map((video) => ({
        id: video.id,
        kind: 'youtube',
        title: video.title,
        url: `https://www.youtube.com/watch?v=${video.id}`,
        host: 'YouTube',
        description: '',
        thumb: video.thumb,
        favicon: YT_FAVICON,
        creator: video.channelTitle,
        channelTitle: video.channelTitle,
        channelId: video.channelId,
        isLive: video.isLive,
        duration: video.duration || '',
        age: video.publishedAt ? new Date(video.publishedAt).toLocaleDateString('th-TH', { dateStyle: 'medium' }) : ''
      }));
    return { results: mapped, cursor: page.nextPageToken ? { source: 'youtube', pageToken: page.nextPageToken } : null };
  }

  function renderCurrentList() {
    const isSearch = current?.mode === 'search';
    list.classList.toggle('is-search-cards', isSearch);
    list.innerHTML = '';

    const filtered = isSearch
      ? results.filter((r) => {
          if (searchSourceFilter === 'all') return true;
          if (searchSourceFilter === 'tv') return r.kind === 'tv';
          if (searchSourceFilter === 'youtube') return r.kind === 'youtube';
          if (searchSourceFilter === 'web') return r.kind === 'web' || r.kind === 'all';
          return true;
        })
      : results;

    for (const item of filtered) {
      if (item.kind === 'channel' || item.kind === 'playlist') list.appendChild(collectionRow(item));
      else if (isSearch) list.appendChild(searchResultCard(item));
      else list.appendChild(videoCard(item));
    }
    if (!list.children.length) {
      showState('ไม่พบรายการที่ตรงกับคำค้นในหมวดนี้', { canOpenGoogle: isSearch });
    } else {
      stateBox.classList.add('hidden');
    }
  }

  async function run(view, { isAppend = false } = {}) {
    const myRequest = ++requestId;
    current = view;
    const isSearch = view.mode === 'search';
    $('results').classList.remove('hidden');
    onShow(true);
    $('results-title').textContent = view.title;
    backBtn.classList.toggle('hidden', !parentView && !isSearch);
    $('btn-results-google').classList.toggle('hidden', !isSearch);
    srcTabs?.classList.toggle('hidden', !isSearch);
    ytChips?.classList.toggle('hidden', isSearch);
    list.classList.toggle('is-search-cards', isSearch);

    if (view.mode === 'channel') renderChannelHead(view.channel);
    else channelHead.classList.add('hidden');
    syncTabs();
    stateBox.classList.add('hidden');
    moreBtn.classList.add('hidden');
    if (!isAppend) {
      results = [];
      renderSkeletons();
    }
    moreBtn.disabled = true;

    try {
      const page = await fetchPage(view, isAppend ? cursor : null);
      if (myRequest !== requestId) return;
      for (const item of page.results) results.push(item);
      renderCurrentList();
      cursor = page.cursor;
      moreBtn.classList.toggle('hidden', !cursor);
    } catch (err) {
      if (myRequest !== requestId) return;
      if (!isAppend) list.innerHTML = '';
      showState(err.message, { canOpenSettings: err.isNotConfigured, canRetry: !err.isNotConfigured, canOpenGoogle: isSearch });
    } finally {
      moreBtn.disabled = false;
    }
  }

  function renderSkeletons() {
    list.innerHTML = '';
    for (let i = 0; i < (current?.mode === 'search' ? 6 : SKELETON_COUNT); i++) {
      const card = el('div', 'skeleton-card');
      card.appendChild(el('div', 'skeleton'));
      list.appendChild(card);
    }
  }

  function image(src, className) {
    const img = el('img', className);
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove());
    img.src = src;
    return img;
  }

  function renderChannelHead(channel) {
    channelHead.classList.remove('hidden');
    const avatar = channelHead.querySelector('[data-channel-avatar]');
    if (channel.thumb) {
      avatar.src = channel.thumb;
      avatar.classList.remove('hidden');
    } else {
      avatar.classList.add('hidden');
    }
    channelHead.querySelector('[data-channel-name]').textContent = channel.title || '';
    const subs = formatCount(channel.subscriberCount ?? NaN);
    channelHead.querySelector('[data-channel-subs]').textContent = subs ? `ผู้ติดตาม ${subs} คน` : '';
    syncChannelPin(channel);
  }

  function syncChannelPin(channel) {
    const btn = channelHead.querySelector('[data-channel-pin]');
    const pinned = Boolean(channel.id) && isChannelPinned(channel.id);
    btn.setAttribute('aria-pressed', String(pinned));
    btn.querySelector('span').textContent = pinned ? 'ปักหมุดแล้ว' : 'ปักหมุดช่องไว้หน้าหลัก';
    btn.disabled = !channel.id;
  }

  // 2-Column Search Result Card with [▶ เล่น] + [ต่อคิว] (car-02-search.png)
  function searchResultCard(result) {
    const card = el('article', 'result-card');
    const play = () => onPlay(result, results.slice());

    const thumb = el('button', 'result-card-thumb');
    thumb.type = 'button';
    thumb.style.background = channelColor(result.creator || result.title);
    if (result.thumb) thumb.appendChild(image(result.thumb));
    else thumb.textContent = channelInitials(result.title);
    if (result.isLive) thumb.appendChild(el('span', 'thumb-live', 'LIVE'));
    else if (result.duration) thumb.appendChild(el('span', 'vduration', result.duration));
    thumb.addEventListener('click', play);

    const body = el('div', 'result-card-body');
    const title = el('div', 'result-card-title', result.title);
    const meta = el('div', 'result-card-meta');
    const tagLabel = result.kind === 'tv' ? 'ช่องทีวี' : (result.kind === 'youtube' ? 'YouTube' : 'วิดีโอจากเว็บ');
    meta.append(el('span', 'tag', tagLabel), el('span', '', result.creator || result.host || ''));

    const actions = el('div', 'result-card-actions');
    const playBtn = el('button', 'btn btn-sm');
    playBtn.type = 'button';
    playBtn.append(icon('play', 'ic ic-sm'), el('span', '', 'เล่น'));
    playBtn.addEventListener('click', play);

    const queueBtn = el('button', 'btn btn-sm btn-ghost');
    queueBtn.type = 'button';
    queueBtn.append(icon('list', 'ic ic-sm'), el('span', '', 'ต่อคิว'));
    queueBtn.addEventListener('click', () => onEnqueue?.(result));

    actions.append(playBtn, queueBtn);
    body.append(title, meta, actions);
    card.append(thumb, body);
    return card;
  }

  // 4-Column YouTube Browse Card (car-03-youtube.png)
  function videoCard(result) {
    const card = el('article', 'vid-card');
    const play = () => onPlay(result, results.slice());

    const thumbBtn = el('button', 'vid-thumb-btn');
    thumbBtn.type = 'button';
    thumbBtn.title = result.title;
    if (result.thumb) thumbBtn.appendChild(image(result.thumb));
    if (result.isLive) thumbBtn.appendChild(el('span', 'thumb-live', 'LIVE'));
    else if (result.duration) thumbBtn.appendChild(el('span', 'vduration', result.duration));
    thumbBtn.addEventListener('click', play);

    const body = el('div', 'vid-body');
    const who = result.creator || result.host;
    const logo = logoFor(who);
    const av = el('span', logo ? 'ch-av img' : 'ch-av', logo ? '' : channelInitials(who));
    if (logo) {
      const img = el('img', 'logo-img');
      img.src = logo;
      img.alt = who;
      av.appendChild(img);
    } else {
      av.style.background = channelColor(who);
    }

    const text = el('div', 'vid-text');
    const titleBtn = el('button', 'vtitle-btn');
    titleBtn.type = 'button';
    titleBtn.appendChild(el('span', 'vtitle', result.title));
    titleBtn.addEventListener('click', play);

    const meta = el('div', 'vid-meta-row');
    if (result.creator) {
      const isSameChannel = current?.mode === 'channel' && current.channel.id === result.channelId;
      if (result.channelId && !isSameChannel) {
        const channelBtn = el('button', 'vchannel', result.creator);
        channelBtn.type = 'button';
        channelBtn.addEventListener('click', () => openChannel({ id: result.channelId, title: result.creator }));
        meta.appendChild(channelBtn);
      } else {
        meta.appendChild(el('span', '', result.creator));
      }
    } else if (result.host) {
      meta.appendChild(el('span', '', result.host));
    }
    if (result.age) meta.append(el('span', '', '·'), el('span', '', result.age));
    text.append(titleBtn, meta);

    const pin = iconButton('pin', 'ปักหมุดคลิปไว้หน้าหลัก', 'icon-btn vpin');
    const syncPin = () => pin.setAttribute('aria-pressed', String(isPinned(result.url)));
    syncPin();
    pin.addEventListener('click', () => {
      onTogglePin(result);
      syncPin();
    });

    body.append(av, text, pin);
    card.append(thumbBtn, body);
    return card;
  }

  function collectionRow(entry) {
    const row = el('button', `crow crow-${entry.kind}`);
    row.type = 'button';
    const pic = el('span', 'crow-pic');
    if (entry.thumb) pic.appendChild(image(entry.thumb));
    const text = el('span', 'crow-text');
    text.appendChild(el('span', 'crow-title', entry.title));
    const meta = entry.kind === 'playlist'
      ? (Number.isFinite(entry.count) ? `${entry.count} คลิป` : 'เพลย์ลิสต์')
      : entry.description || 'ช่อง YouTube';
    text.appendChild(el('span', 'crow-meta', meta));
    row.append(pic, text);
    row.addEventListener('click', () => {
      if (entry.kind === 'channel') openChannel({ id: entry.id, title: entry.title, thumb: entry.thumb });
      else {
        parentView = current;
        run({ mode: 'playlist', playlist: { id: entry.id }, title: entry.title });
      }
    });
    return row;
  }

  function syncTabs() {
    const isShown = Boolean(current) && TAB_MODES.includes(current.mode) && isSignedIn();
    tabs.classList.toggle('hidden', !isShown);
    for (const btn of tabs.querySelectorAll('.seg')) {
      const isActive = btn.dataset.tab === current?.mode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    }
  }

  function showTab(tab) {
    parentView = null;
    run({ mode: tab, title: TAB_TITLES[tab] });
  }

  function showState(message, { canOpenSettings = false, canRetry = false, canOpenGoogle = false } = {}) {
    stateBox.classList.remove('hidden');
    stateBox.querySelector('[data-results-msg]').textContent = message;
    stateBox.querySelector('[data-results-settings]').classList.toggle('hidden', !canOpenSettings);
    stateBox.querySelector('[data-results-retry]').classList.toggle('hidden', !canRetry);
    stateBox.querySelector('[data-results-google]').classList.toggle('hidden', !canOpenGoogle);
  }

  function openChannel(channel) {
    if (!channel.id && !channel.handle) return;
    if (current && current.mode !== 'channel') parentView = current;
    run({ mode: 'channel', channel: { ...channel }, title: 'ช่อง YouTube' });
  }

  function close() {
    requestId++;
    current = null;
    parentView = null;
    results = [];
    list.innerHTML = '';
    channelHead.classList.add('hidden');
    srcTabs?.classList.add('hidden');
    $('results').classList.add('hidden');
    onShow(false);
  }

  function googleVideoUrl() {
    return `https://www.google.com/search?tbm=vid&q=${encodeURIComponent(current?.q || '')}`;
  }

  // Search source filter tabs (ทั้งหมด / YouTube / วิดีโอจากเว็บ / ช่องทีวี)
  for (const tab of document.querySelectorAll('#search-source-tabs [data-src]')) {
    tab.addEventListener('click', () => {
      searchSourceFilter = tab.dataset.src || 'all';
      for (const t of document.querySelectorAll('#search-source-tabs [data-src]')) {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      }
      if (current?.mode === 'search') {
        if (results.length) renderCurrentList();
        else run(current);
      }
    });
  }

  $('btn-results-close').addEventListener('click', close);
  backBtn.addEventListener('click', () => {
    if (parentView) {
      const prev = parentView;
      parentView = null;
      run(prev);
    } else {
      close();
    }
  });
  moreBtn.addEventListener('click', () => current && cursor && run(current, { isAppend: true }));
  channelHead.querySelector('[data-channel-pin]').addEventListener('click', () => {
    if (current?.mode !== 'channel' || !current.channel.id) return;
    onToggleChannelPin(current.channel);
    syncChannelPin(current.channel);
  });
  for (const btn of tabs.querySelectorAll('.seg')) {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
  }
  stateBox.querySelector('[data-results-settings]').addEventListener('click', onOpenSettings);
  stateBox.querySelector('[data-results-retry]').addEventListener('click', () => current && run(current));
  stateBox.querySelector('[data-results-google]').addEventListener('click', () => openInNewTab(googleVideoUrl()));
  $('btn-results-google').addEventListener('click', () => openInNewTab(googleVideoUrl()));

  return {
    showPopular: () => showTab('popular'),
    search: (q) => {
      parentView = null;
      searchSourceFilter = 'all';
      for (const t of document.querySelectorAll('#search-source-tabs [data-src]')) {
        const on = t.dataset.src === 'all';
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', String(on));
      }
      run({ mode: 'search', q, title: `ผลค้นหา: ${q}` });
    },
    openChannel,
    close,
    refreshAccountTabs: () => {
      if (current) syncTabs();
    }
  };
}
