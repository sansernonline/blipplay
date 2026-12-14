// Music & Online Radio App (#v-music) — Phase 1 exact match.
// Plays via Blip OS background audio engine so playback continues when switching screens.
import { $ } from '../os/ui.js';
import { badgeHtml } from './logos.js';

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

    const all = os.state.musicTracks;
    const filtered = activeCategory === 'all'
      ? all
      : all.filter((t) => t.category === activeCategory);

    listEl.innerHTML = '';
    const activeTrack = all[os.state.musicIdx];

    // Max 6 visible rows -> fits 690px with ZERO vertical scroll
    for (const trk of filtered.slice(0, 6)) {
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

  const runRadioSearch = () => {
    const q = $('radio-search-input')?.value.trim() || '';
    os.bus.emit('search:open', { query: q, scope: 'music' });
  };
  $('radio-search-btn')?.addEventListener('click', runRadioSearch);
  $('radio-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runRadioSearch();
  });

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
  // owner 2026-12-14: choose between online FM radio and a music app's web player
  function setSource(src) {
    $('v-music')?.classList.toggle('apps', src === 'apps');
    document.querySelectorAll('#music-src .seg-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.src === src)));
  }
  document.querySelectorAll('#music-src .seg-tab').forEach((b) => b.addEventListener('click', () => setSource(b.dataset.src)));
  document.querySelectorAll('#music-apps .m-app').forEach((b) => b.addEventListener('click', () => {
    window.open(b.dataset.url, '_blank', 'noopener');
  }));

  os.bus.on('view:changed', ({ view }) => {
    if (view === 'music') {
      paintNowCard();
      renderTracks();
    }
  });

  paintNowCard();
  renderTracks();

  return { renderTracks, paintNowCard };
}
