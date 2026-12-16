// Music & Online Radio App (#v-music) — Phase 1 exact match.
// Plays via Stax OS background audio engine so playback continues when switching screens.
import { $, showToast } from '../os/ui.js';
import { badgeHtml } from './logos.js';
import { searchRadio } from './search-client.js';

const SUGGESTION_COUNT = 20;

export function createMusicApp(os) {
  let activeCategory = 'all';

  function paintNowCard() {
    const trk = os.state.musicTracks[os.state.musicIdx] || os.state.musicTracks[0];
    if (!trk) return;
    if ($('music-now-title')) $('music-now-title').textContent = trk.name;
    if ($('music-now-sub')) $('music-now-sub').textContent = trk.subtitle || '';
    const coverImg = document.querySelector('#music-cover img.ph');
    const cover = trk.cover || '/img/covers/lofi-night-drive.jpg';
    if (coverImg && coverImg.getAttribute('src') !== cover) coverImg.setAttribute('src', cover);
    $('music-play-ic')?.setAttribute('href', os.state.musicPlaying ? '#i-pause' : '#i-play');
    $('music-eq')?.classList.toggle('paused', !os.state.musicPlaying);
  }

  function renderTracks() {
    const listEl = $('tracks');
    if (!listEl) return;

    // owner 2026-12-15: 20 suggestions, what this person played lately first
    const recent = Array.isArray(os.state.settings.recentMusic) ? os.state.settings.recentMusic : [];
    const rank = (t) => { const i = recent.indexOf(t.id); return i < 0 ? recent.length : i; };
    const all = [...os.state.musicTracks].sort((a, b) => rank(a) - rank(b));
    const filtered = activeCategory === 'all'
      ? all
      : all.filter((t) => t.category === activeCategory);

    listEl.innerHTML = '';
    const activeTrack = os.state.musicTracks[os.state.musicIdx]; // musicIdx points into the unsorted list

    // Max 6 visible rows -> fits 690px with ZERO vertical scroll
    for (const trk of filtered.slice(0, SUGGESTION_COUNT)) {
      const btn = document.createElement('button');
      btn.className = `trk${activeTrack && activeTrack.id === trk.id ? ' on' : ''}`;
      btn.type = 'button';

      const avHtml = trk.type === 'youtube'
        ? `<span class="trk-av" style="background:#17191E"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></span>`
        : badgeHtml('trk-av', trk.name, trk.badge || 'FM', trk.color || '#0369A1');

      btn.innerHTML = `
        ${avHtml}
        <span style="min-width:0"><div class="trk-t"></div><div class="trk-s"></div></span>
        <svg class="ic sm" style="color:var(--text-3)"><use href="#i-play"/></svg>
      `;
      btn.querySelector('.trk-t').textContent = trk.name;
      btn.querySelector('.trk-s').textContent = trk.subtitle || '';
      btn.addEventListener('click', () => {
        const idx = os.state.musicTracks.findIndex((x) => x.id === trk.id);
        os.playMusicTrack(idx >= 0 ? idx : trk, { autoPlay: true });
      });
      listEl.appendChild(btn);
    }
  }

  $('btn-music-play')?.addEventListener('click', () => os.toggleMusicPlay());
  $('btn-music-prev')?.addEventListener('click', () => os.playMusicTrack(os.state.musicIdx - 1, { autoPlay: true }));
  $('btn-music-next')?.addEventListener('click', () => os.playMusicTrack(os.state.musicIdx + 1, { autoPlay: true }));

  const runMusicSearch = () => {
    const q = $('music-search-input')?.value.trim() || '';
    os.bus.emit('search:open', { query: q, scope: 'music' });
  };
  $('music-search-btn')?.addEventListener('click', runMusicSearch);
  $('music-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runMusicSearch();
  });

  // Top up the radio list to 20 with popular stations (Radio Browser, or the server's curated list)
  let isToppedUp = false;
  async function topUpSuggestions() {
    if (isToppedUp || os.state.musicTracks.length >= SUGGESTION_COUNT) return;
    isToppedUp = true;
    try {
      const { stations = [] } = await searchRadio('');
      const names = new Set(os.state.musicTracks.map((t) => t.name.toLowerCase()));
      for (const st of stations) {
        if (os.state.musicTracks.length >= SUGGESTION_COUNT) break;
        if (!st?.url || names.has(String(st.name).toLowerCase())) continue;
        names.add(String(st.name).toLowerCase());
        os.state.musicTracks.push({ id: st.id, name: st.name, subtitle: st.subtitle, badge: st.badge, color: st.color, url: st.url, category: 'radio', type: 'audio' });
      }
      renderTracks();
    } catch {
      isToppedUp = false; // offline: keep the built-in list and try again next visit
    }
  }

  document.querySelectorAll('#music-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeCategory = chip.dataset.mcat || 'all';
      document.querySelectorAll('#music-chips .chip').forEach((c) => {
        c.setAttribute('aria-pressed', String(c === chip));
      });
      renderTracks();
    });
  });

  os.bus.on('music:changed', () => {
    paintNowCard();
    renderTracks();
  });
  // owner 2026-12-14: choose between online FM radio and a music app · 2026-12-15: music apps first
  function setSource(src) {
    $('v-music')?.classList.toggle('apps', src === 'apps');
    document.querySelectorAll('#music-src .seg-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.src === src)));
  }
  document.querySelectorAll('#music-src .seg-tab').forEach((b) => b.addEventListener('click', () => setSource(b.dataset.src)));
  // owner 2026-12-15: music apps need account linking, which is not ready yet, so they stay grey
  document.querySelectorAll('#music-apps .m-app').forEach((b) => b.addEventListener('click', () => {
    showToast(os.t('แอปเพลงยังใช้ไม่ได้ในระยะนี้ ระหว่างนี้ฟังวิทยุ FM ได้', 'Music apps are not available yet. Try FM radio for now.'));
  }));
  os.bus.on('music:source', setSource);
  setSource('apps'); // owner 2026-12-15: music apps come first

  os.bus.on('view:changed', ({ view }) => {
    if (view === 'music') {
      paintNowCard();
      renderTracks();
      topUpSuggestions();
    }
  });

  paintNowCard();
  renderTracks();

  return { renderTracks, paintNowCard };
}
