// Streaming Theater & Web Apps Launcher (Layer 1 — Web App, Matched to car-07-theater.png):
// Clean 4-column neutral dark cards with crisp brand badges, DRM new-tab indicators & dashed Add tile.
import { $, el, icon } from '../os/ui.js';

const BRAND_STYLE = {
  Netflix: { code: 'N', bg: '#E50914', sub: 'หนังและซีรีส์' },
  'Disney+': { code: 'D+', bg: '#113CCF', sub: 'Hotstar ไทย' },
  'Prime Video': { code: 'PV', bg: '#00A8E1', sub: 'Amazon Originals' },
  'Twitch Live': { code: 'Tw', bg: '#9146FF', sub: 'ไลฟ์เกมและพูดคุย' },
  PlugShare: { code: 'PS', bg: '#2563EB', sub: 'หาหัวชาร์จใกล้ตัว' },
  'Windy Radar': { code: 'W', bg: '#DC2626', sub: 'เรดาร์ฝนเส้นทาง' },
  Spotify: { code: 'Sp', bg: '#1DB954', sub: 'เว็บเพลเยอร์' },
  OpenStreetMap: { code: 'OSM', bg: '#0F766E', sub: 'แผนที่เปิดดูเร็ว' }
};

function brandMeta(data) {
  const preset = BRAND_STYLE[data.name];
  if (preset) return preset;
  const palette = ['#0369A1', '#6D28D9', '#0F766E', '#C2410C', '#1D4ED8'];
  const s = String(data.name || 'W');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
  return {
    code: s.slice(0, 2).toUpperCase(),
    bg: palette[Math.abs(h) % palette.length],
    sub: data.group || (data.openMode === 'newtab' ? 'สตรีมมิง' : 'เว็บแอป')
  };
}

export function createTheaterApp(os, { onOpenEntry, onOpenItemModal } = {}) {
  function render() {
    const grid = $('theater-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const entries = [
      ...os.state.apps.filter((a) => a.type === 'web' || a.type === 'twitch' || a.openMode === 'newtab').map((data) => ({ kind: 'app', data })),
      ...os.state.items.filter((i) => i.type === 'web' || i.type === 'twitch' || i.openMode === 'newtab').map((data) => ({ kind: 'item', data }))
    ];

    for (const entry of entries) {
      const { data } = entry;
      const meta = brandMeta(data);
      const isNewTab = data.openMode === 'newtab';

      const card = el('button', 'theater-card');
      card.type = 'button';

      const head = el('div', 'theater-card-head');
      const logo = el('span', 'theater-card-logo', meta.code);
      logo.style.background = meta.bg;
      head.append(logo, el('span', 'theater-card-title', data.name));

      const foot = el('div', 'theater-card-foot');
      const pill = el('span', 'theater-mode-pill');
      if (isNewTab) pill.append(icon('external', 'ic ic-sm'), el('span', '', 'แท็บใหม่'));
      else pill.textContent = 'เล่นในจอนี้';

      foot.append(el('span', '', meta.sub), pill);
      card.append(head, foot);
      card.addEventListener('click', () => onOpenEntry?.(entry));
      grid.appendChild(card);
    }

    // Dashed "+ วางลิงก์เว็บที่ใช้บ่อย" tile matching car-07-theater.png
    const addTile = el('button', 'theater-card theater-add-tile');
    addTile.type = 'button';
    addTile.append(icon('plus', 'ic'), el('span', '', 'วางลิงก์เว็บที่ใช้บ่อย'));
    addTile.addEventListener('click', () => onOpenItemModal?.(null, 'web'));
    grid.appendChild(addTile);
  }

  os.bus.on('data:changed', render);
  $('btn-theater-add')?.addEventListener('click', () => onOpenItemModal?.(null, 'web'));

  const controller = { onEnter: render, render };
  os.apps.register('theater', controller);
  return controller;
}
