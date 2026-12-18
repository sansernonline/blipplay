// Home (#v-home), Unified Search (#v-search), and YouTube Browse (#v-youtube) — Phase 1 exact match.
import { createHoldEdit } from '../os/edit-mode.js';
import { getChannelLogos, getPopularVideos, searchRadio, searchYouTube } from './search-client.js';
import { formatRelativeDate, formatViewCount } from '../youtube-api.js';
import { PHASE1_MUSIC_TRACKS, PHASE1_TV_CHANNELS, STARTER_VIDEOS, makeThumbFallback } from './phase1-data.js';
import { $, showToast } from '../os/ui.js';
import { badgeHtml } from './logos.js';
import { createYoutubeLink } from './youtube-link.js';

export function createHomeApp(os) {
  let currentScope = 'all';
  let currentQuery = '';
  let ytBrowseTab = 'home';
  let ytBrowseCat = 'all';
  let livePopularVideos = null;
  const channelLogos = {}; // channelId -> picture URL from the YouTube API
  const SUGGESTION_COUNT = 20;

  // ==================== 1. HOME (#v-home) ====================
  const pinsSection = $('pins-section');
  const pinsRow = $('pins');

  const pinEdit = createHoldEdit(pinsSection, '.pin', {
    onReorder: () => {
      const ids = [...pinsRow.querySelectorAll('.pin')].map((el) => el.dataset.pinId);
      const byId = new Map(os.state.pins.map((p) => [p.id, p]));
      os.setPins(ids.map((id) => byId.get(id)).filter(Boolean));
    }
  });

  function paintNowHero() {
    const hero = os.state.nowHero || { video: STARTER_VIDEOS[0], progressPct: 38, remainingText: '10:46' };
    const vid = hero.video || STARTER_VIDEOS[0];
    const lang = os.getLang();

    const thumbEl = $('hero-thumb');
    if (thumbEl) {
      thumbEl.src = vid.thumb || makeThumbFallback(vid.channelColor || '#B91C1C', vid.channelTitle);
      thumbEl.onerror = () => { thumbEl.src = makeThumbFallback(vid.channelColor || '#B91C1C', vid.channelTitle); };
    }
    if ($('hero-progress')) $('hero-progress').style.width = `${hero.progressPct ?? 38}%`;
    if ($('hero-eyebrow')) {
      $('hero-eyebrow').textContent = hero.remainingText
        ? os.t(`ดูค้างไว้ · เหลืออีก ${hero.remainingText}`, `Paused · ${hero.remainingText} left`)
        : os.t('พร้อมรับชม', 'Ready to watch');
    }
    if ($('hero-title')) $('hero-title').textContent = vid.title || '';
    if ($('hero-meta')) {
      const views = formatViewCount(vid.viewCount, lang);
      $('hero-meta').textContent = views ? `${vid.channelTitle || 'YouTube'} · ${views}` : (vid.channelTitle || 'YouTube');
    }

    const next = os.state.queue[0];
    if ($('hero-next-title')) {
      $('hero-next-title').textContent = next ? next.title : os.t('ยังไม่มีคลิปถัดไปในคิว', 'No upcoming clip in queue');
    }
    if ($('hero-next-dur')) $('hero-next-dur').textContent = next?.duration || '';
  }

  function renderPins() {
    if (!pinsRow) return;
    const list = os.state.pins.slice(0, 6); // Phase 1: up to 6 pins, ZERO sponsor cards!
    if (!list.length) {
      pinsRow.innerHTML = `<div class="pin-empty">${os.t('ยังไม่มีปักหมุด กด "ปักหมุดช่อง" ในหน้าเครื่องเล่น', 'No pins yet. Tap "Pin channel" in the player')}</div>`;
      return;
    }

    pinsRow.innerHTML = '';
    for (const p of list) {
      const btn = document.createElement('button');
      btn.className = 'pin';
      btn.type = 'button';
      btn.dataset.pinId = p.id;
      btn.innerHTML = `
        ${badgeHtml('pin-av', p.name, p.badge || p.name.slice(0, 2).toUpperCase(), p.color)}
        <span style="min-width:0"><div class="pin-name"></div><div class="pin-meta"></div></span>
        <span class="pin-x" role="button" tabindex="0" title="${os.t('เอาออกจากปักหมุด', 'Remove pin')}" aria-label="${os.t('เอาออกจากปักหมุด', 'Remove pin')}"><i><svg class="ic sm"><use href="#i-close"/></svg></i></span>
      `;
      btn.querySelector('.pin-name').textContent = p.name;
      btn.querySelector('.pin-meta').textContent = p.meta || '';

      btn.addEventListener('click', () => {
        if (pinEdit.isEditing()) return;
        if (p.kind === 'tv') {
          os.openView('tv');
          os.bus.emit('tv:select', p.channelId);
        } else if (p.kind === 'music') {
          os.openView('music');
          const idx = os.state.musicTracks.findIndex((t) => t.id === p.trackId);
          if (idx >= 0) os.playMusicTrack(idx, { autoPlay: true });
        } else {
          openUnifiedSearch(p.query || p.name, 'yt');
        }
      });

      btn.querySelector('.pin-x').addEventListener('click', (e) => {
        e.stopPropagation();
        os.setPins(os.state.pins.filter((x) => x.id !== p.id));
        pinEdit.bump();
      });

      pinsRow.appendChild(btn);
    }
  }

  // Home interactions
  const runHomeSearch = () => {
    const q = $('home-search-input')?.value.trim() || '';
    openUnifiedSearch(q, 'all');
  };
  $('home-search-btn')?.addEventListener('click', runHomeSearch);
  $('home-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runHomeSearch();
  });

  const resumeHero = () => {
    const vid = os.state.nowHero?.video || STARTER_VIDEOS[0];
    os.bus.emit('player:resumeVideo', vid);
  };
  $('now-hero-card')?.addEventListener('click', resumeHero);
  $('now-hero-card')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === $('now-hero-card')) resumeHero();
  });
  $('hero-resume-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    resumeHero();
  });
  $('hero-scoped-wrap')?.addEventListener('click', (e) => e.stopPropagation());
  const runScopedSearch = (e) => {
    e?.stopPropagation();
    const q = $('hero-scoped-input')?.value.trim() || '';
    openUnifiedSearch(q, 'yt');
  };
  $('hero-scoped-btn')?.addEventListener('click', runScopedSearch);
  $('hero-scoped-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runScopedSearch(e);
  });
  $('hero-up-next')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = os.state.queue[0];
    if (next) os.bus.emit('player:playVideo', next);
    else resumeHero();
  });

  // ==================== 2. UNIFIED SEARCH (#v-search) ====================
  function wireScrollArrows(wrapId, rowId) {
    const wrap = $(wrapId);
    const row = $(rowId);
    if (!wrap || !row) return () => {};
    const paint = () => {
      wrap.classList.toggle('can-l', row.scrollLeft > 4);
      wrap.classList.toggle('can-r', row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
    };
    wrap.querySelector('.rs-arrow.l')?.addEventListener('click', () => {
      row.scrollBy({ left: -row.clientWidth, behavior: 'smooth' });
    });
    wrap.querySelector('.rs-arrow.r')?.addEventListener('click', () => {
      row.scrollBy({ left: row.clientWidth, behavior: 'smooth' });
    });
    row.addEventListener('scroll', paint, { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(paint).observe(row);
    return paint;
  }

  const refreshYtArrows = wireScrollArrows('wrap-yt', 'rs-yt');
  const refreshAudioArrows = wireScrollArrows('wrap-audio', 'rs-audio');
  const refreshTvArrows = wireScrollArrows('wrap-tv', 'rs-tv');

  function setSearchScope(scope) {
    currentScope = ['all', 'yt', 'music', 'tv'].includes(scope) ? scope : 'all';
    const view = $('v-search');
    if (view) view.dataset.scope = currentScope;
    const qBtn = $('search-queue-btn');
    if (qBtn) qBtn.dataset.queueApp = currentScope === 'music' ? 'music' : (currentScope === 'tv' ? 'tv' : 'youtube');
    document.querySelectorAll('#scope-tabs .seg-tab').forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.scope === currentScope));
    });
    renderSearchResults(lastSearchData);
    requestAnimationFrame(() => {
      refreshYtArrows();
      refreshAudioArrows();
      refreshTvArrows();
    });
  }

  let lastSearchData = { videos: STARTER_VIDEOS, radio: [], tv: PHASE1_TV_CHANNELS, banner: '' };

  function buildVideoCard(v, { showQueueBtn = false } = {}) {
    const lang = os.getLang();
    const views = formatViewCount(v.viewCount, lang);
    const rel = formatRelativeDate(v.publishedAt, lang);
    const meta = [v.channelTitle || 'YouTube', views, rel].filter(Boolean).join(' · ');
    const badge = v.channelBadge || (v.channelTitle || 'YT').replace(/[^A-Za-z0-9ก-๙]/g, '').slice(0, 2).toUpperCase() || 'YT';
    const thumbUrl = v.thumb || makeThumbFallback(v.channelColor || '#1F2229', v.channelTitle);

    const card = document.createElement('button');
    card.className = 'vid';
    card.type = 'button';
    card.innerHTML = `
      <div class="vid-thumb"><img class="ph" alt="">${v.duration ? '<span class="dur"></span>' : ''}</div>
      <div class="vid-body">
        ${channelLogos[v.channelId] ? '<span class="ch-av img"><img alt=""></span>' : badgeHtml('ch-av', v.channelTitle, badge, v.channelColor || '#B91C1C')}
        <span style="min-width:0;flex:1"><div class="vid-title"></div><div class="vid-meta"></div></span>
      </div>
    `;
    card.querySelector('.vid-title').textContent = v.title || '';
    card.querySelector('.vid-meta').textContent = meta;
    const logo = card.querySelector('.ch-av.img img:not([src])');
    if (logo) logo.src = channelLogos[v.channelId];
    const img = card.querySelector('img');
    img.src = thumbUrl; // set as a property: titles and thumbs may come from saved history
    if (v.duration) card.querySelector('.dur').textContent = v.duration;
    img.onerror = () => { img.src = makeThumbFallback(v.channelColor || '#1F2229', v.channelTitle); };
    card.addEventListener('click', () => os.bus.emit('player:playVideo', v));

    if (!showQueueBtn) return card;

    const wrap = document.createElement('div');
    wrap.className = 'rs-vid';
    wrap.appendChild(card);

    const qBtn = document.createElement('button');
    qBtn.className = 'q-add';
    qBtn.type = 'button';
    qBtn.title = os.t('ต่อคิว', 'Add to queue');
    qBtn.innerHTML = `<svg class="ic sm"><use href="#i-list"/></svg><span>${os.t('+ คิว', '+ Queue')}</span>`;
    qBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = v.url || `https://www.youtube.com/watch?v=${v.id}`;
      os.bus.emit('queue:add', { app: 'youtube', item: { id: v.id, title: v.title, thumb: v.thumb, sub: v.channelTitle || 'YouTube', url } });
    });
    wrap.appendChild(qBtn);
    return wrap;
  }

  // owner 2026-12-15: every app keeps its own queue, so radio and TV results can be queued too
  function withQueueBtn(card, app, item) {
    const wrap = document.createElement('div');
    wrap.className = 'rs-q';
    const qBtn = document.createElement('button');
    qBtn.className = 'q-add sm';
    qBtn.type = 'button';
    qBtn.title = os.t('ต่อคิว', 'Add to queue');
    qBtn.setAttribute('aria-label', qBtn.title);
    qBtn.innerHTML = '<svg class="ic sm"><use href="#i-list"/></svg>';
    qBtn.addEventListener('click', () => os.bus.emit('queue:add', { app, item }));
    wrap.append(card, qBtn);
    return wrap;
  }

  function renderSearchResults(data) {
    lastSearchData = data;
    const bannerEl = $('search-banner');
    if (bannerEl) {
      if (data.banner) {
        bannerEl.classList.remove('hidden');
        bannerEl.innerHTML = `<span></span><button class="btn ghost" type="button" style="height:44px;padding:0 12px">${os.t('ตั้งค่าคีย์', 'Settings')}</button>`;
        bannerEl.querySelector('span').textContent = data.banner;
        bannerEl.querySelector('button').onclick = () => os.openView('settings', { pane: 'display' });
      } else {
        bannerEl.classList.add('hidden');
      }
    }

    // YouTube row (max 8 cards so single-tab grid fits 690px zero scroll; all-tab scrolls horizontally)
    const ytBox = $('rs-yt');
    if (ytBox) {
      ytBox.innerHTML = '';
      const ytList = (data.videos || []).slice(0, 8);
      for (const v of ytList) ytBox.appendChild(buildVideoCard(v, { showQueueBtn: true }));
    }

    // Music & Radio row (max 12 cards for single-tab 4x3 grid -> fits 690px zero scroll)
    const audioBox = $('rs-audio');
    if (audioBox) {
      audioBox.innerHTML = '';
      const aList = (data.radio || []).slice(0, 12);
      for (const st of aList) {
        const btn = document.createElement('button');
        btn.className = 'rs-card';
        btn.type = 'button';
        btn.innerHTML = `
          ${badgeHtml('trk-av', st.name, st.badge || 'FM', st.color || '#0369A1')}
          <span class="rs-txt"><div class="rs-t"></div><div class="rs-s"></div></span>
        `;
        btn.querySelector('.rs-t').textContent = st.name;
        btn.querySelector('.rs-s').textContent = st.subtitle || '';
        btn.addEventListener('click', () => {
          os.playMusicTrack({
            id: st.id || `rb-${Date.now()}`,
            name: st.name,
            subtitle: st.subtitle || 'วิทยุออนไลน์',
            badge: st.badge || 'FM',
            color: st.color || '#0369A1',
            category: 'radio',
            type: 'audio',
            url: st.url
          }, { autoPlay: true });
          os.openView('music');
        });
        audioBox.appendChild(withQueueBtn(btn, 'music', { id: st.id || st.url, title: st.name, sub: st.subtitle || '', url: st.url }));
      }
    }

    // Live TV row (max 12 cards)
    const tvBox = $('rs-tv');
    if (tvBox) {
      tvBox.innerHTML = '';
      const tvList = (data.tv || []).slice(0, 12);
      for (const ch of tvList) {
        const btn = document.createElement('button');
        btn.className = 'rs-card';
        btn.type = 'button';
        btn.innerHTML = `
          ${badgeHtml('ch-logo', ch.name, ch.badge || ch.num, ch.color || '#0369A1')}
          <span class="rs-txt"><div class="rs-t"></div><div class="rs-s"></div></span>
          <span class="tag live">LIVE</span>
        `;
        btn.querySelector('.rs-t').textContent = ch.name;
        btn.querySelector('.rs-s').textContent = ch.program;
        btn.addEventListener('click', () => {
          os.openView('tv');
          os.bus.emit('tv:select', ch.id);
        });
        tvBox.appendChild(withQueueBtn(btn, 'tv', { id: ch.id, title: ch.name, sub: ch.program || '' }));
      }
    }

    requestAnimationFrame(() => {
      refreshYtArrows();
      refreshAudioArrows();
      refreshTvArrows();
    });
  }

  async function executeSearch(query) {
    currentQuery = (query || '').trim();
    const qLower = currentQuery.toLowerCase();

    // Instant local match for TV + Music presets while live APIs resolve
    const matchedTv = qLower
      ? PHASE1_TV_CHANNELS.filter((c) => `${c.name} ${c.program} ${c.num}`.toLowerCase().includes(qLower))
      : PHASE1_TV_CHANNELS.slice(0, 8);
    const tvResults = matchedTv.length ? matchedTv : PHASE1_TV_CHANNELS.slice(0, 8);

    const matchedVideos = qLower
      ? STARTER_VIDEOS.filter((v) => `${v.title} ${v.channelTitle}`.toLowerCase().includes(qLower))
      : STARTER_VIDEOS;
    const restVideos = STARTER_VIDEOS.filter((v) => !matchedVideos.includes(v));
    let ytResults = [...matchedVideos, ...restVideos].slice(0, 8);

    const localRadioPool = [
      { id: 'rad-js100', name: 'จส.100', subtitle: 'วิทยุสด · ข่าวจราจร', badge: '100', color: '#B45309', url: 'https://ice1.somafm.com/dronezone-128-mp3' },
      { id: 'rad-mcot1005', name: 'FM 100.5 อสมท', subtitle: 'วิทยุสด · ข่าวทั้งวัน', badge: 'MC', color: '#1D4ED8', url: 'https://ice1.somafm.com/defcon-128-mp3' },
      { id: 'rad-bbc', name: 'BBC World Service', subtitle: 'วิทยุออนไลน์ · อังกฤษ · ข่าวโลก', badge: 'BBC', color: '#B91C1C', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service' },
      { id: 'rad-evpod', name: 'ข่าวรถ EV ประจำสัปดาห์', subtitle: 'พอดแคสต์ · 32 นาที', badge: 'EV', color: '#0F766E', url: 'https://ice1.somafm.com/deepspaceone-128-mp3' },
      { id: 'rad-nhk', name: 'NHK World Radio Japan', subtitle: 'วิทยุออนไลน์ · ญี่ปุ่น · มีภาษาไทย', badge: 'NHK', color: '#B91C1C', url: 'https://nhkradioakr1-i.akamaihd.net/hls/live/511633/1-r1/1-r1-01.m3u8' },
      ...PHASE1_MUSIC_TRACKS.map((m) => ({
        id: m.id, name: m.name, subtitle: m.subtitle, badge: m.badge, color: m.color, url: m.url
      }))
    ];
    const matchedRadio = qLower
      ? localRadioPool.filter((r) => `${r.name} ${r.subtitle}`.toLowerCase().includes(qLower))
      : localRadioPool;
    const restRadio = localRadioPool.filter((r) => !matchedRadio.includes(r));
    let radioResults = [...matchedRadio, ...restRadio].slice(0, 12);
    let banner = '';

    renderSearchResults({ videos: ytResults, radio: radioResults, tv: tvResults, banner });

    // Query live /api/radio & /api/youtube in parallel
    // Each app's page searches only its own source; home ('all') asks every source
    const wantsRadio = currentScope === 'all' || currentScope === 'music';
    const wantsYt = currentScope === 'all' || currentScope === 'yt';
    const [radioRes, ytRes] = await Promise.allSettled([
      wantsRadio ? searchRadio(currentQuery) : Promise.resolve(null),
      currentQuery && wantsYt ? searchYouTube({ q: currentQuery, type: 'video' }, os.state.settings) : Promise.resolve(null)
    ]);

    if (radioRes.status === 'fulfilled' && Array.isArray(radioRes.value?.stations) && radioRes.value.stations.length) {
      radioResults = radioRes.value.stations;
    }

    if (currentQuery) {
      if (ytRes.status === 'fulfilled' && Array.isArray(ytRes.value?.items) && ytRes.value.items.length) {
        ytResults = ytRes.value.items.filter((i) => i.kind === 'video');
      } else if (ytRes.status === 'rejected') {
        const err = ytRes.reason;
        if (err?.isQuotaExceeded || /โควตา|quota/i.test(err?.message || '')) {
          banner = err.message;
        }
      }
    }

    renderSearchResults({ videos: ytResults, radio: radioResults, tv: tvResults, banner });
  }

  function openUnifiedSearch(query = '', scope = 'all') {
    const input = $('search-input');
    if (input) input.value = query;
    const dockApp = scope === 'yt' ? 'youtube' : (scope === 'music' ? 'music' : (scope === 'tv' ? 'tv' : 'home'));
    os.openView('search', { dockApp });
    setSearchScope(scope);
    executeSearch(query);
  }

  $('search-back-btn')?.addEventListener('click', () => os.openView('home'));
  $('search-submit-btn')?.addEventListener('click', () => executeSearch($('search-input')?.value || ''));
  $('search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') executeSearch(e.currentTarget.value);
  });
  document.querySelectorAll('#scope-tabs .seg-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      setSearchScope(tab.dataset.scope);
      executeSearch(currentQuery); // the other sources were skipped while the scope was narrower
    });
  });
  document.querySelectorAll('[data-more]').forEach((btn) => {
    btn.addEventListener('click', () => setSearchScope(btn.dataset.more));
  });

  // ==================== 3. YOUTUBE BROWSE (#v-youtube) ====================
  const ytLink = createYoutubeLink(os, {
    onLikedChanged: () => { if (os.state.activeView === 'youtube') renderYouTubeBrowse(); }
  });

  function renderLikedState(grid) {
    const { videos, error, isLoading } = ytLink.getLiked();
    if (videos?.length) return videos;
    grid.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'yt-msg';
    if (error === 'needs-link') {
      box.innerHTML = `<p>${os.t('ต้องยืนยันกับ Google อีกครั้ง เพราะสิทธิ์อยู่ได้ราว 1 ชั่วโมง หรือแอปถูกเปิดใหม่ แตะปุ่มด้านล่างเพื่อเชื่อมต่อ', 'Google access needs a refresh: it lasts about an hour, or the app was reopened. Tap below to reconnect.')}</p><button class="btn" type="button">${os.t('เชื่อมต่ออีกครั้ง', 'Reconnect')}</button>`;
      box.querySelector('button').onclick = () => ytLink.relink();
    } else if (error) {
      box.textContent = error;
    } else if (isLoading || !videos) {
      box.textContent = os.t('กำลังโหลดคลิปที่ถูกใจ...', 'Loading liked videos...');
      setTimeout(() => ytLink.loadLiked(), 0); // after this box is on screen, since loading repaints the grid
    } else {
      box.textContent = os.t('ยังไม่มีคลิปที่กดถูกใจในบัญชีนี้', 'No liked videos in this account yet');
    }
    grid.appendChild(box);
    return null;
  }

  function renderYouTubeBrowse() {
    const grid = $('yt-grid');
    if (!grid) return;
    if (ytBrowseTab === 'liked') {
      const likedVideos = renderLikedState(grid);
      if (!likedVideos) return;
      grid.innerHTML = '';
      const shownLiked = likedVideos.slice(0, SUGGESTION_COUNT);
      for (const v of shownLiked) grid.appendChild(buildVideoCard(v, { showQueueBtn: true }));
      loadChannelLogos(shownLiked);
      return;
    }

    // owner 2026-12-15: 20 suggestions for this person: what they watched and queued first, then popular clips
    const recent = Array.isArray(os.state.settings.recentVideos) ? os.state.settings.recentVideos : [];
    const seen = new Set();
    let source = [...recent, ...os.state.queue, ...(livePopularVideos || STARTER_VIDEOS)]
      .filter((v) => v?.id && !seen.has(v.id) && seen.add(v.id));
    if (ytBrowseTab === 'popular') source = livePopularVideos || STARTER_VIDEOS;
    if (ytBrowseTab === 'queue') {
      source = os.state.queue.length ? os.state.queue : STARTER_VIDEOS;
    } else if (ytBrowseTab === 'pinned') {
      const pinnedNames = new Set(os.state.pins.filter((p) => p.kind === 'youtube-channel').map((p) => p.name.toLowerCase()));
      const matched = source.filter((v) => pinnedNames.has((v.channelTitle || '').toLowerCase()));
      source = matched.length ? matched : source;
    }

    if (ytBrowseCat === 'short') {
      const shorts = source.filter((v) => !v.durationSec || v.durationSec <= 900);
      source = shorts.length ? shorts : source;
    } else if (ytBrowseCat !== 'all') {
      const catMatch = source.filter((v) => v.category === ytBrowseCat);
      source = catMatch.length ? catMatch : source;
    }

    grid.innerHTML = '';
    const shown = source.slice(0, SUGGESTION_COUNT);
    for (const v of shown) {
      grid.appendChild(buildVideoCard(v, { showQueueBtn: true }));
    }
    loadChannelLogos(shown);
  }

  // Real channel pictures (owner 2026-12-15); without the API the known logos or letter badges stay
  async function loadChannelLogos(videos) {
    const missing = [...new Set(videos.map((v) => v.channelId).filter((id) => id && !(id in channelLogos)))];
    if (!missing.length) return;
    missing.forEach((id) => { channelLogos[id] = ''; }); // ask once per channel
    try {
      Object.assign(channelLogos, await getChannelLogos(missing, os.state.settings));
      if (os.state.activeView === 'youtube') renderYouTubeBrowse();
    } catch {
      missing.forEach((id) => { delete channelLogos[id]; }); // offline or no key: keep letter badges, try again next visit
    }
  }

  async function loadPopularIfAvailable() {
    if (livePopularVideos) return;
    try {
      const res = await getPopularVideos({}, os.state.settings);
      if (Array.isArray(res?.items) && res.items.length >= 4) {
        livePopularVideos = res.items;
        if (os.state.activeView === 'youtube') renderYouTubeBrowse();
      }
    } catch {
      // Keep starter clips gracefully
    }
  }

  document.querySelectorAll('#yt-tabs .seg-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      ytBrowseTab = tab.dataset.yttab || 'home';
      document.querySelectorAll('#yt-tabs .seg-tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      if (ytBrowseTab === 'popular') loadPopularIfAvailable();
      renderYouTubeBrowse();
    });
  });

  document.querySelectorAll('#yt-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      ytBrowseCat = chip.dataset.ytcat || 'all';
      document.querySelectorAll('#yt-chips .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      renderYouTubeBrowse();
    });
  });

  $('yt-head-search')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') openUnifiedSearch(e.currentTarget.value, 'yt');
  });
  $('yt-head-search-btn')?.addEventListener('click', () => openUnifiedSearch($('yt-head-search')?.value || '', 'yt'));

  // Remember what this person watches, so their suggestions come first (kept on this device, at most 20)
  os.bus.on('player:playVideo', (v) => {
    if (!v?.id) return;
    const slim = { id: v.id, title: v.title, channelId: v.channelId || '', channelTitle: v.channelTitle || '', thumb: v.thumb || '', duration: v.duration || '' };
    os.rememberRecent('recentVideos', slim);
  });

  // ==================== OS Bus Subscriptions ====================
  os.bus.on('pins:changed', renderPins);
  os.bus.on('hero:changed', paintNowHero);
  os.bus.on('queue:changed', paintNowHero);
  os.bus.on('search:open', ({ query = '', scope = 'all' }) => openUnifiedSearch(query, scope));
  os.bus.on('view:changed', ({ view }) => {
    if (view !== 'home') pinEdit.exit();
    if (view === 'home') { paintNowHero(); renderPins(); }
    if (view === 'youtube') { renderYouTubeBrowse(); loadPopularIfAvailable(); }
  });
  os.bus.on('lang:changed', () => {
    paintNowHero();
    renderPins();
    renderYouTubeBrowse();
    if (os.state.activeView === 'search') renderSearchResults(lastSearchData);
  });

  // Initial render
  paintNowHero();
  renderPins();
  renderYouTubeBrowse();

  return {
    openUnifiedSearch,
    pinEdit,
    enterPinEdit: () => pinEdit.enter()
  };
}
