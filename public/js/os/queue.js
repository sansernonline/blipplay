// Per-app queues (owner 2026-12-15: each app keeps its own queue, shown from a list icon in that app).
// Other pages add with os.bus.emit('queue:add', { app, item }) where item = { id, title, thumb?, sub?, url? }.
import { showToast } from './ui.js';
import { QUEUE_APPS, loadAppQueue, saveAppQueue } from './storage.js';

const MAX_ITEMS = 50;
const MAX_TEXT = 200;
const isWebUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
const text = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');

// Input comes from other pages: keep only known fields and web URLs
function cleanItem(item) {
  if (!item || (typeof item.id !== 'string' && typeof item.id !== 'number') || !String(item.id)) return null;
  const clean = { id: String(item.id).slice(0, MAX_TEXT), title: text(item.title) || String(item.id).slice(0, MAX_TEXT) };
  if (text(item.sub)) clean.sub = text(item.sub);
  if (isWebUrl(item.thumb)) clean.thumb = item.thumb;
  if (isWebUrl(item.url)) clean.url = item.url;
  return clean;
}

export function createQueues(os) {
  let lists;
  const reload = () => { lists = Object.fromEntries(QUEUE_APPS.map((app) => [app, loadAppQueue(app)])); };
  reload();
  let openApp = null;

  function commit(app) {
    saveAppQueue(app, lists[app]);
    os.bus.emit('queues:changed', { app });
  }

  function add(app, rawItem) {
    const item = cleanItem(rawItem);
    if (!QUEUE_APPS.includes(app) || !item) return false;
    if (lists[app].some((q) => q.id === item.id)) {
      showToast(os.t('อยู่ในคิวแล้ว', 'Already in the queue'));
      return false;
    }
    lists[app] = [...lists[app], item].slice(-MAX_ITEMS);
    commit(app);
    showToast(os.t(`เพิ่ม "${item.title}" เข้าคิวแล้ว`, `Added "${item.title}" to the queue`));
    return true;
  }

  function remove(app, id) {
    lists[app] = lists[app].filter((q) => q.id !== id);
    commit(app);
  }

  function clear(app) {
    lists[app] = [];
    commit(app);
  }

  function play(app, item) {
    if (app === 'youtube') {
      os.bus.emit('player:playVideo', { id: item.id, title: item.title, thumb: item.thumb, channelTitle: item.sub || '', duration: '', viewCount: NaN, publishedAt: '' });
    } else if (app === 'music') {
      os.playMusicTrack({ id: item.id, name: item.title, subtitle: item.sub || '', url: item.url, thumb: item.thumb, category: 'radio', type: 'audio' }, { autoPlay: true });
    } else {
      os.bus.emit('tv:select', item.id); // the TV page starts the channel that was just picked
      os.openView('tv');
    }
    remove(app, item.id);
  }

  const $ = (id) => document.getElementById(id);
  const APP_NAMES = { youtube: ['คิว YouTube', 'YouTube queue'], music: ['คิวเพลง', 'Music queue'], tv: ['คิวทีวีสด', 'Live TV queue'] };

  function row(app, item) {
    const li = document.createElement('div');
    li.className = 'q-item';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qs-play';
    if (item.thumb) {
      const img = document.createElement('img');
      img.className = 'qs-thumb'; img.alt = ''; img.src = item.thumb;
      btn.append(img);
    }
    const label = document.createElement('span');
    label.className = 'q-text';
    const title = document.createElement('div');
    title.className = 'q-title'; title.textContent = item.title;
    const sub = document.createElement('div');
    sub.className = 'q-sub'; sub.textContent = item.sub || '';
    label.append(title, sub);
    btn.append(label);
    btn.addEventListener('click', () => { closeSheet(); play(app, item); });
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'q-del'; del.style.display = 'flex';
    del.title = os.t('เอาออกจากคิว', 'Remove from queue'); del.setAttribute('aria-label', del.title);
    del.innerHTML = '<svg class="ic sm"><use href="#i-close"/></svg>';
    del.addEventListener('click', () => remove(app, item.id));
    li.append(btn, del);
    return li;
  }

  function paintSheet() {
    if (!openApp) return;
    const items = lists[openApp];
    $('qs-h').textContent = os.t(...APP_NAMES[openApp]);
    $('qs-clear').disabled = !items.length;
    const list = $('qs-list');
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'q-empty';
      empty.textContent = os.t('ยังไม่มีอะไรในคิว', 'Nothing in the queue yet');
      list.replaceChildren(empty);
      return;
    }
    list.replaceChildren(...items.map((item) => row(openApp, item)));
  }

  function openSheet(app) {
    openApp = app;
    paintSheet();
    $('queue-sheet').classList.add('open');
  }

  function closeSheet() {
    openApp = null;
    $('queue-sheet')?.classList.remove('open');
  }

  document.querySelectorAll('[data-queue-app]').forEach((btn) => btn.addEventListener('click', () => openSheet(btn.dataset.queueApp)));
  $('qs-close')?.addEventListener('click', closeSheet);
  $('qs-clear')?.addEventListener('click', () => openApp && clear(openApp));
  $('queue-sheet')?.addEventListener('click', (e) => { if (e.target === $('queue-sheet')) closeSheet(); });
  os.bus.on('queue:add', ({ app, item } = {}) => add(app, item));
  os.bus.on('queues:changed', paintSheet);
  os.bus.on('view:changed', ({ view }) => { if (view === 'consent') { reload(); closeSheet(); } }); // after "clear local data"

  return { get: (app) => [...lists[app]], add, remove, clear };
}
