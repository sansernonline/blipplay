// Blip Music & Radio Deck (Layer 1 — Web App, Matched to car-05-music.png):
// Plays internet radio (.mp3/.aac/HLS audio) and YouTube music streams through BlipOS.media
// with square cover art, animated equalizer, clean round transport controls & avatar track list.
import { $, el, showToast } from '../os/ui.js';

const MUSIC_PALETTE = ['#6D28D9', '#0369A1', '#E52222', '#0F766E', '#C2410C', '#1D4ED8'];

function isMusicItem(item) {
  return Boolean(item && (item.type === 'audio' || item.musicCategory || /เพลง|วิทยุ|music|radio|lo-fi/i.test(item.group || '')));
}

function trackAvatarText(name) {
  const clean = String(name || 'FM').trim();
  const words = clean.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 3).toUpperCase();
}

function trackAvatarColor(key) {
  const s = String(key || 'm');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
  return MUSIC_PALETTE[Math.abs(h) % MUSIC_PALETTE.length];
}

export function createMusicApp(os, { onOpenItemModal } = {}) {
  let activeCat = 'all';
  let isDimmed = false;

  function getTracks() {
    return os.state.items.filter(isMusicItem);
  }

  function renderList() {
    const list = $('music-track-list');
    const all = getTracks();
    if ($('home-music-count')) $('home-music-count').textContent = `${all.length} สถานี · Lo-Fi ขับรถกลางคืน`;
    if (!list) return;

    const visible = all.filter((t) => activeCat === 'all' || t.musicCategory === activeCat || (activeCat === 'radio' && t.type === 'audio' && !t.musicCategory));
    list.innerHTML = '';
    if (!visible.length) {
      list.appendChild(el('div', 'empty', 'ยังไม่มีรายการเพลงในหมวดนี้ กด "+ เพิ่มสถานี" เพื่อเพิ่มลิงก์'));
      return;
    }

    for (const track of visible) {
      const isCurrent = track.id === os.state.activeItemId;
      const row = el('button', `music-track-row${isCurrent ? ' active' : ''}`);
      row.type = 'button';

      const av = el('span', 'trk-av', trackAvatarText(track.name));
      av.style.background = trackAvatarColor(track.id || track.name);

      const info = el('div', 'music-track-info');
      info.append(
        el('div', 'music-track-title', track.name),
        el('div', 'music-track-sub', track.group || (track.type === 'audio' ? 'วิทยุสด' : 'เพลงจาก YouTube'))
      );

      const pill = el('span', `tag${isCurrent ? ' tag-music-live' : ''}`, isCurrent ? 'กำลังเล่น' : (track.type === 'audio' ? 'วิทยุสด' : 'YouTube'));
      row.append(av, info, pill);
      row.addEventListener('click', () => os.media.play(track, { openTarget: 'music' }));
      list.appendChild(row);
    }
  }

  function syncNowPlaying() {
    const cur = os.state.activeItem && isMusicItem(os.state.activeItem) ? os.state.activeItem : getTracks()[0];
    if (!cur) return;
    if ($('music-now-title')) $('music-now-title').textContent = cur.name;
    if ($('music-now-sub')) $('music-now-sub').textContent = cur.group || (cur.type === 'audio' ? 'BlipPlay Radio' : 'YouTube Music');
    if ($('music-now-badge')) $('music-now-badge').textContent = cur.type === 'audio' ? 'AUDIO LIVE' : 'YOUTUBE AUDIO';
    const isThisPlaying = os.state.activeItemId === cur.id && os.state.isPlaying;
    $('music-eq')?.classList.toggle('playing', isThisPlaying);
    $('music-play-icon')?.setAttribute('href', isThisPlaying ? '#i-pause' : '#i-play');
    $('btn-music-video')?.classList.toggle('hidden', cur.type !== 'youtube');
  }

  os.bus.on('data:changed', () => { renderList(); syncNowPlaying(); });
  os.bus.on('media:loaded', () => { renderList(); syncNowPlaying(); });
  os.bus.on('media:playstate', syncNowPlaying);

  for (const chip of document.querySelectorAll('#music-cats .chip')) {
    chip.addEventListener('click', () => {
      activeCat = chip.dataset.cat || 'all';
      for (const c of document.querySelectorAll('#music-cats .chip')) {
        const isOn = c === chip;
        c.classList.toggle('active', isOn);
        c.setAttribute('aria-pressed', String(isOn));
      }
      renderList();
    });
  }

  $('music-play')?.addEventListener('click', () => {
    if (os.state.activeItem && isMusicItem(os.state.activeItem)) {
      os.media.togglePlay();
    } else {
      const first = getTracks()[0];
      if (first) os.media.play(first, { openTarget: 'music' });
    }
  });
  $('music-prev')?.addEventListener('click', () => os.media.step(-1));
  $('music-next')?.addEventListener('click', () => os.media.step(1));
  $('btn-music-add')?.addEventListener('click', () => onOpenItemModal?.(null, 'audio'));
  $('btn-music-video')?.addEventListener('click', () => {
    if (os.state.activeItem) os.apps.open('player');
  });
  $('btn-music-dim')?.addEventListener('click', () => {
    isDimmed = !isDimmed;
    $('app-shell')?.classList.toggle('night-dim', isDimmed);
    showToast(isDimmed ? 'เปิดโหมดจอมืดถนอมสายตาขับรถกลางคืน' : 'กลับสู่ความสว่างปกติ');
  });

  const controller = {
    onEnter: () => {
      renderList();
      syncNowPlaying();
    },
    renderList,
    isMusicItem
  };

  os.apps.register('music', controller);
  return controller;
}
