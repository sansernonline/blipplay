// Thai Free TV & Live IPTV Zapper App (Layer 1 — Web App, Matched to car-06-tv.png):
// Renders 360px Thai Free TV guide with 4 category tabs, colored channel logos, and zapper controls.
import { THAI_FREE_TV_M3U_URL } from './default-config.js';
import { DEFAULT_PROXY } from './settings-app.js';
import { parseM3uPlaylist } from '../url-parser.js';
import { $, el, showToast, openModal } from '../os/ui.js';

const CHANNEL_STYLE = {
  'th-thaipbs': { code: 'PBS', bg: '#0369A1' },
  'th-altv': { code: 'AL4', bg: '#0E7490' },
  'th-ch3': { code: '3HD', bg: '#1E293B' },
  'th-ch5': { code: 'TV5', bg: '#1D4ED8' },
  'th-ch7': { code: '7HD', bg: '#DC2626' },
  'th-one31': { code: 'one', bg: '#334155' },
  'th-thairath': { code: 'TR', bg: '#16A34A' },
  'th-amarin': { code: '34', bg: '#7C3AED' },
  'th-mono29': { code: 'M29', bg: '#EA580C' },
  'th-mcot': { code: '30', bg: '#2563EB' },
  'th-tnn16': { code: 'TNN', bg: '#EA580C' },
  'th-nation': { code: 'N22', bg: '#1E40AF' },
  'th-true4u': { code: '24', bg: '#BE123C' },
  'th-gmm25': { code: 'G25', bg: '#9333EA' },
  'th-nbt': { code: 'NBT', bg: '#0F766E' }
};

function channelBadge(ch) {
  const preset = CHANNEL_STYLE[ch.id];
  if (preset) return preset;
  const palette = ['#0369A1', '#DC2626', '#16A34A', '#EA580C', '#7C3AED', '#2563EB'];
  const s = String(ch.name || 'TV');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
  return { code: s.slice(0, 3).toUpperCase(), bg: palette[Math.abs(h) % palette.length] };
}

function matchesTvCat(ch, cat) {
  if (cat === 'all') return true;
  const text = `${ch.group || ''} ${ch.name || ''}`;
  if (cat === 'news') return /ข่าว|pbs|tnn|nation|ไทยรัฐ|อมรินทร์/i.test(text);
  if (cat === 'ent') return /บันเทิง|ภาพยนตร์|one|mono|gmm|true4u/i.test(text);
  if (cat === 'general') return /ทั่วไป|การศึกษา|ช่อง 3|ช่อง 7|ททบ|nbt|mcot/i.test(text);
  return true;
}

export function createTvApp(os, { onOpenItemModal, onOpenManage } = {}) {
  let filterText = '';
  let activeCat = 'all';

  function getTvChannels() {
    return os.state.items.filter((i) => i.type === 'hls');
  }

  function render() {
    const list = $('tv-channel-list');
    const allChannels = getTvChannels();
    if ($('home-tv-count')) $('home-tv-count').textContent = `ฟรีทีวีไทย ${allChannels.length} ช่อง`;
    if ($('tv-guide-count')) $('tv-guide-count').textContent = `ฟรีทีวีไทย ${allChannels.length} ช่อง`;
    if (!list) return;

    const q = filterText.trim().toLowerCase();
    const channels = allChannels.filter((c) =>
      matchesTvCat(c, activeCat) && (!q || c.name.toLowerCase().includes(q) || (c.group || '').toLowerCase().includes(q))
    );

    list.innerHTML = '';
    if (!channels.length) {
      list.appendChild(el('div', 'empty', 'ไม่พบช่องทีวีในหมวดนี้ กด "อัปเดตฟรีทีวี" หรือ "+" เพื่อเพิ่มช่อง'));
      return;
    }

    channels.forEach((ch, idx) => {
      const isCurrent = ch.id === os.state.activeItemId;
      const row = el('button', `tv-ch-row${isCurrent ? ' active' : ''}`);
      row.type = 'button';

      const badge = channelBadge(ch);
      const logo = el('span', 'ch-logo', badge.code);
      logo.style.background = badge.bg;
      if (ch.icon && /^https?:\/\//i.test(ch.icon)) {
        logo.textContent = '';
        const img = el('img');
        img.src = ch.icon;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { logo.textContent = badge.code; });
        logo.appendChild(img);
      }

      const info = el('div', 'tv-ch-info');
      info.append(el('div', 'tv-ch-name', ch.name), el('div', 'tv-ch-group', ch.group || 'ทีวีสด'));
      row.append(
        el('span', 'tv-ch-num', String(idx + 1).padStart(2, '0')),
        logo,
        info,
        isCurrent ? el('span', 'tv-live-pill', 'LIVE') : el('span', '', '')
      );
      row.addEventListener('click', () => os.media.play(ch, { openTarget: 'tv' }));
      list.appendChild(row);
    });
  }

  function importM3uText(text) {
    const parsed = parseM3uPlaylist(text);
    if (!parsed.length) {
      showToast('ไม่พบรายการช่อง (#EXTINF) หรือ URL สตรีมในเพลย์ลิสต์');
      return;
    }
    const existingUrls = new Set(os.state.items.map((i) => i.url));
    const stamp = Date.now();
    const fresh = parsed.filter((ch) => !existingUrls.has(ch.url));
    fresh.forEach((ch, i) => {
      os.state.items.push({
        id: `m3u-${stamp}-${i}`,
        name: ch.title,
        url: ch.url,
        type: ch.type,
        openMode: 'embed',
        group: ch.group || 'ทีวีสด',
        icon: '',
        pinned: false
      });
    });
    os.system.persistData();
    showToast(`นำเข้าช่องทีวี ${fresh.length} ช่องแล้ว`);
  }

  async function importM3uFromUrl(rawUrl, { forceProxy = false } = {}) {
    const proxyUrl = (os.state.settings.proxyTemplate || DEFAULT_PROXY).replace('{url}', encodeURIComponent(rawUrl));
    const urls = (forceProxy || os.state.settings.useCorsProxy) ? [proxyUrl] : [rawUrl, proxyUrl];
    let lastErr = null;
    for (const target of urls) {
      try {
        const res = await fetch(target);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        importM3uText(await res.text());
        return;
      } catch (err) {
        lastErr = err;
      }
    }
    os.system.reportClientError('m3u_import_failed', 'tv', { message: lastErr?.message || 'unknown' });
    showToast(`ดึงเพลย์ลิสต์ไม่สำเร็จ (${lastErr?.message || 'network error'})`);
  }

  os.bus.on('data:changed', render);
  os.bus.on('media:loaded', render);

  for (const tab of document.querySelectorAll('#tv-cats .tv-cat')) {
    tab.addEventListener('click', () => {
      activeCat = tab.dataset.tvCat || 'all';
      for (const t of document.querySelectorAll('#tv-cats .tv-cat')) {
        const on = t === tab;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', String(on));
      }
      render();
    });
  }

  $('btn-tv-prev')?.addEventListener('click', () => os.media.step(-1));
  $('btn-tv-play')?.addEventListener('click', () => os.media.togglePlay());
  $('btn-tv-next')?.addEventListener('click', () => os.media.step(1));
  $('btn-tv-fullscreen')?.addEventListener('click', () => os.hud.setMode('fullscreen'));
  $('btn-tv-add')?.addEventListener('click', () => onOpenItemModal?.(null, 'hls'));
  $('btn-tv-load-thai')?.addEventListener('click', async () => {
    showToast('กำลังอัปเดตรายการฟรีทีวีไทยล่าสุด...');
    await importM3uFromUrl(THAI_FREE_TV_M3U_URL);
  });
  $('btn-tv-import')?.addEventListener('click', () => {
    onOpenManage?.();
    if ($('details-m3u')) $('details-m3u').open = true;
    openModal('modal-manage');
  });
  $('btn-tv-report')?.addEventListener('click', () => {
    os.system.feedback.open('tv_error', `ช่องทีวีมีปัญหา: ${os.state.activeItem?.name || ''}`);
  });
  $('tv-filter-input')?.addEventListener('input', (e) => {
    filterText = e.target.value;
    render();
  });

  const controller = {
    onEnter: ({ skipAutoStart = false } = {}) => {
      render();
      if (!skipAutoStart && os.state.activeItem?.type !== 'hls') {
        const channels = getTvChannels();
        if (channels.length) os.media.play(channels[0], { openTarget: 'tv' });
      }
    },
    render,
    importM3uText,
    importM3uFromUrl
  };

  os.apps.register('tv', controller);
  return controller;
}
