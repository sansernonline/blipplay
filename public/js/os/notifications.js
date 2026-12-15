// Notifications bell in the top bar (owner 2026-12-15).
// Phase 1 has no server push, so notices come from what this device sees:
// first-run tips, losing or getting back the internet, and TV channels with a bad signal.
import { $ } from './ui.js';
import { PHASE1_TV_CHANNELS } from '../apps/phase1-data.js';

const STORAGE_KEY = 'blipplay_notifs_v1';
const MAX_NOTICES = 20;

const ICON_BY_KIND = { tip: '#i-info', net: '#i-alert', online: '#i-check', tv: '#i-tv', music: '#i-music' };

function loadNotices() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.slice(0, MAX_NOTICES) : [];
  } catch {
    return [];
  }
}

export function createNotifications(os) {
  let notices = loadNotices();
  const btn = $('btn-notif');
  const pop = $('notif-pop');
  const list = $('notif-list');

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(notices)); } catch { /* storage full: keep in memory */ }
  }

  function timeAgo(at) {
    const min = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (min < 1) return os.t('เมื่อสักครู่', 'Just now');
    if (min < 60) return os.t(`${min} นาทีที่แล้ว`, `${min} min ago`);
    const hr = Math.round(min / 60);
    if (hr < 24) return os.t(`${hr} ชม. ที่แล้ว`, `${hr} h ago`);
    return os.t(`${Math.round(hr / 24)} วันที่แล้ว`, `${Math.round(hr / 24)} d ago`);
  }

  function paint() {
    const unread = notices.filter((n) => !n.read).length;
    const badge = $('notif-badge');
    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.hidden = unread === 0;
    }
    btn?.setAttribute('aria-label', unread ? os.t(`การแจ้งเตือน ยังไม่อ่าน ${unread}`, `Notifications, ${unread} unread`) : os.t('การแจ้งเตือน'));
    if (!list) return;
    list.replaceChildren();
    if (!notices.length) {
      const empty = document.createElement('p');
      empty.className = 'notif-empty';
      empty.textContent = os.t('ยังไม่มีการแจ้งเตือน');
      list.append(empty);
      return;
    }
    for (const n of notices) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `notif-row${n.read ? '' : ' unread'}`;
      row.innerHTML = '<span class="notif-ic"><svg class="ic sm"><use></use></svg></span><span class="notif-txt"><span class="notif-t"></span><span class="notif-s"></span></span>';
      row.querySelector('use').setAttribute('href', ICON_BY_KIND[n.kind] || '#i-bell');
      row.querySelector('.notif-t').textContent = os.t(n.th, n.en);
      row.querySelector('.notif-s').textContent = timeAgo(n.at);
      row.addEventListener('click', () => {
        close();
        if (n.view) os.openView(n.view);
      });
      list.append(row);
    }
  }

  /** Add a notice; `key` stops the same notice piling up (a newer one replaces it). */
  function add({ key, kind, th, en, view = '' }) {
    notices = [{ key, kind, th, en, view, at: Date.now(), read: false }, ...notices.filter((n) => n.key !== key)].slice(0, MAX_NOTICES);
    save();
    paint();
  }

  function open() {
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    paint();
  }

  function close() {
    if (pop.hidden) return;
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    notices = notices.map((n) => ({ ...n, read: true })); // seen once the panel was open
    save();
    paint();
  }

  btn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (pop.hidden) open(); else close();
  });
  $('notif-clear')?.addEventListener('click', (e) => {
    e.stopPropagation();
    notices = [];
    save();
    paint();
  });
  document.addEventListener('click', (e) => {
    if (!pop.hidden && !pop.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  window.addEventListener('offline', () => add({ key: 'net', kind: 'net', th: 'อินเทอร์เน็ตหลุด ตอนนี้ใช้ข้อมูลในเครื่อง', en: 'Internet lost, using local data' }));
  window.addEventListener('online', () => add({ key: 'net', kind: 'online', th: 'กลับมาออนไลน์แล้ว', en: 'Back online' }));

  const warned = new Set();
  os.bus.on('tv:health', (health) => {
    for (const [id, h] of Object.entries(health || {})) {
      if (h?.status !== 'bad' || warned.has(id)) continue;
      warned.add(id);
      const ch = PHASE1_TV_CHANNELS.find((c) => c.id === id);
      if (ch) add({ key: `tv-${id}`, kind: 'tv', th: `${ch.name} สัญญาณไม่ดี ลองช่องอื่นก่อน`, en: `${ch.name} has a weak signal, try another channel`, view: 'tv' });
    }
  });
  os.bus.on('lang:changed', paint);

  if (!localStorage.getItem(STORAGE_KEY)) {
    add({ key: 'tip-lang', kind: 'tip', th: 'เปลี่ยนภาษาได้ที่รูปโปรไฟล์มุมขวาบน', en: 'Change the language from your picture, top right', view: 'settings' });
    add({ key: 'tip-music', kind: 'music', th: 'แอปเพลงจะเชื่อมบัญชีได้ในระยะถัดไป ตอนนี้ฟังวิทยุ FM ได้', en: 'Music apps can be linked in a later phase. FM radio works now', view: 'music' });
  }
  paint();

  return { add, open, close };
}
