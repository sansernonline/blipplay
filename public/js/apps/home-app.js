// Home Launcher, Hero Resume + Queue, Omnibox Search, Pinned Pills & Manage Modal (Layer 1 — Web App):
// Coordinates Home Hub + YouTube browse/search view and delegates playback to BlipOS.media.
import { createSearchView } from './search-view.js';
import { createSuggest } from './suggest.js';
import { appIcon } from './app-icon.js';
import { TYPE_LABELS } from '../os/kernel.js';
import { loadRecentSearches, addRecentSearch } from '../os/storage.js';
import { parseChannelInput } from '../youtube-api.js';
import { resolveMediaSource, isLikelyUrlOrMedia, isM3uPlaylistUrl } from '../url-parser.js';
import { $, el, iconButton, showToast, openModal, closeModal } from '../os/ui.js';

const TYPE_ICONS = { youtube: 'yt', ythome: 'yt', ytchannel: 'yt', hls: 'tv', audio: 'music', video: 'film', twitch: 'radio', web: 'globe' };
const VIEW_TYPES = new Set(['ythome', 'ytchannel']);
const PIN_PALETTE = ['#0369A1', '#6D28D9', '#E52222', '#0F766E', '#C2410C', '#1D4ED8', '#BE123C'];

function badgeText(name) {
  const clean = String(name || 'BP').trim();
  const words = clean.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 3).toUpperCase();
}

function badgeColor(key) {
  const s = String(key || 'a');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
  return PIN_PALETTE[Math.abs(h) % PIN_PALETTE.length];
}

function resultToItem(result) {
  return {
    id: result.kind === 'tv' ? result.id : `yt-${result.id || Date.now()}`,
    name: result.title,
    url: result.url,
    type: result.type || (result.kind === 'tv' ? 'hls' : (result.embedUrl ? 'web' : 'youtube')),
    openMode: result.blocksIframe ? 'newtab' : 'embed',
    group: result.channelTitle || result.creator || result.source || 'YouTube',
    icon: result.thumb || '',
    pinned: false
  };
}

function normalizeUrl(raw) {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export function createHomeApp(os, { onOpenSettings, onImportM3uText, onImportM3uUrl } = {}) {
  let resumeItem = null;

  const searchView = createSearchView({
    getSettings: () => os.state.settings,
    onPlay: (result, list) => {
      const queue = list.map(resultToItem);
      const picked = queue[list.indexOf(result)] || resultToItem(result);
      os.media.play(picked, { queue, queueTitle: $('results-title')?.textContent || 'YouTube' });
    },
    onEnqueue: (result) => os.media.enqueue(resultToItem(result)),
    getTvChannels: () => os.state.items.filter((i) => i.type === 'hls'),
    onToggleChannelPin: (channel) => toggleChannelPin(channel),
    isChannelPinned: (channelId) => os.state.items.some((i) => i.type === 'ytchannel' && i.channelId === channelId && i.pinned),
    onTogglePin: (result) => toggleResultPin(result),
    isPinned: (url) => os.state.items.some((i) => i.url === url && i.pinned),
    onOpenSettings: () => onOpenSettings?.(),
    onShow: (isShown) => {
      $('home-sections')?.classList.toggle('hidden', isShown);
      if (isShown) os.apps.syncDock('youtube');
    },
    isSignedIn: () => false
  });

  function allEntries() {
    return [
      ...os.state.apps.map((data) => ({ kind: 'app', data })),
      ...os.state.items.map((data) => ({ kind: 'item', data }))
    ];
  }

  function entryIcon(entry) {
    const d = entry?.data || entry || {};
    return d.openMode === 'newtab' ? 'external' : (TYPE_ICONS[d.type] || 'globe');
  }

  function entryLabel(entry) {
    const d = entry?.data || entry || {};
    return d.openMode === 'newtab' ? 'แท็บใหม่' : (TYPE_LABELS[d.type] || d.type || '');
  }

  function launchAppEntry(app) {
    if (app.type === 'ythome') { os.apps.open('youtube'); return; }
    if (app.type === 'hls') { os.apps.open('tv'); return; }
    if (app.url) {
      os.media.play({ id: app.id, name: app.name, url: app.url, type: app.type, openMode: app.openMode, group: 'แอป' });
      return;
    }
    const target =
      os.state.items.find((i) => i.id === app.defaultChannelId) ||
      os.state.items.find((i) => i.type === app.type) ||
      os.state.items[0];
    if (target) os.media.play(target);
    else showToast(`ยังไม่มีช่องสำหรับ ${app.name}`);
  }

  function openEntry({ kind, data }) {
    if (kind === 'app') { launchAppEntry(data); return; }
    if (data.type === 'ytchannel') {
      os.apps.open('home');
      searchView.openChannel({ id: data.channelId, title: data.name, thumb: data.icon || '' });
      return;
    }
    os.media.play(data);
  }

  function togglePin(kind, id) {
    const list = kind === 'app' ? os.state.apps : os.state.items;
    const target = list.find((x) => x.id === id);
    if (!target) return;
    target.pinned = !target.pinned;
    os.system.persistData();
  }

  function toggleChannelPin(channel) {
    const existing = os.state.items.find((i) => i.type === 'ytchannel' && i.channelId === channel.id);
    if (existing) existing.pinned = !existing.pinned;
    else {
      os.state.items.unshift({
        id: `ytch-${channel.id}`,
        name: channel.title,
        url: `https://www.youtube.com/channel/${channel.id}`,
        type: 'ytchannel',
        channelId: channel.id,
        openMode: 'embed',
        group: 'ช่อง YouTube',
        icon: channel.thumb || '',
        pinned: true
      });
    }
    os.system.persistData();
    const isPinned = os.state.items.find((i) => i.type === 'ytchannel' && i.channelId === channel.id)?.pinned;
    showToast(isPinned ? `ปักหมุดช่อง "${channel.title}" ไว้หน้าหลักแล้ว` : `เอาช่อง "${channel.title}" ออกจากหน้าหลักแล้ว`);
  }

  function toggleResultPin(result) {
    const existing = os.state.items.find((i) => i.url === result.url);
    if (existing) existing.pinned = !existing.pinned;
    else os.state.items.unshift({ ...resultToItem(result), id: `item-${Date.now()}`, pinned: true });
    os.system.persistData();
    const isPinned = os.state.items.find((i) => i.url === result.url)?.pinned;
    showToast(isPinned ? `ปักหมุด "${result.title}" แล้ว` : `เอา "${result.title}" ออกจากหน้าหลักแล้ว`);
  }

  // ---------- Home Hero Row (Resume Card + Next in Queue) ----------
  function pickHeroItem() {
    return os.state.activeItem
      || resumeItem
      || os.state.items.find((i) => i.type === 'youtube' && i.musicCategory)
      || os.state.items.find((i) => i.type === 'hls')
      || os.state.items[0]
      || null;
  }

  function renderHeroAndQueue() {
    const hero = pickHeroItem();
    const isActive = Boolean(os.state.activeItem && hero && os.state.activeItem.id === hero.id);
    if (hero) {
      if ($('hero-resume-eyebrow')) {
        $('hero-resume-eyebrow').textContent = isActive
          ? 'กำลังเล่นอยู่ · แตะเพื่อขยายจอ'
          : (resumeItem ? 'ดูค้างไว้' : 'แนะนำสำหรับพักชาร์จ');
      }
      if ($('hero-resume-title')) $('hero-resume-title').textContent = hero.name;
      if ($('hero-resume-meta')) {
        $('hero-resume-meta').textContent = [TYPE_LABELS[hero.type] || hero.type, hero.group].filter(Boolean).join(' · ');
      }
      if ($('hero-resume-type')) $('hero-resume-type').textContent = TYPE_LABELS[hero.type] || 'สื่อ';
      if ($('hero-resume-short')) $('hero-resume-short').textContent = hero.name.split('—')[0].trim().slice(0, 18);
      if ($('btn-resume-label')) $('btn-resume-label').textContent = isActive ? 'เปิดจอเล่น' : (resumeItem ? 'เล่นต่อ' : 'เล่นเลย');

      const img = $('hero-resume-img');
      if (img) {
        let thumbUrl = hero.icon && /^https?:\/\//i.test(hero.icon) ? hero.icon : '';
        if (!thumbUrl && hero.url) {
          const m = String(hero.url).match(/(?:youtu\.be\/|v=)([A-Za-z0-9_-]{11})/);
          if (m) thumbUrl = `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`;
        }
        if (thumbUrl) {
          img.referrerPolicy = 'no-referrer';
          img.onload = () => {
            if (img.naturalWidth <= 120) img.classList.add('hidden');
            else img.classList.remove('hidden');
          };
          img.onerror = () => img.classList.add('hidden');
          img.classList.add('hidden');
          img.src = thumbUrl;
        } else {
          img.classList.add('hidden');
        }
      }
    }

    // Queue list (3 compact clickable items)
    const queueEl = $('home-queue-list');
    if (!queueEl) return;
    queueEl.innerHTML = '';

    const queuePool = os.state.queue.length
      ? os.state.queue.filter((i) => !hero || i.id !== hero.id)
      : os.state.items.filter((i) => (!hero || i.id !== hero.id) && (i.type === 'hls' || i.type === 'audio' || i.type === 'youtube'));

    const picks = queuePool.slice(0, 3);
    if (!picks.length) {
      queueEl.appendChild(el('div', 'empty', 'เปิด YouTube หรือทีวีสดเพื่อสร้างคิวอัตโนมัติ'));
      return;
    }

    for (const item of picks) {
      const btn = el('button', 'fit-item');
      btn.type = 'button';

      const thumb = el('span', 'fit-thumb');
      thumb.style.background = badgeColor(item.id || item.name);
      if (item.icon && /^https?:\/\//i.test(item.icon)) {
        const im = el('img');
        im.src = item.icon;
        im.alt = '';
        im.referrerPolicy = 'no-referrer';
        im.addEventListener('error', () => { thumb.textContent = badgeText(item.name); });
        thumb.appendChild(im);
      } else {
        thumb.textContent = badgeText(item.name);
      }

      const tagText = item.type === 'hls' ? 'LIVE' : (TYPE_LABELS[item.type] || 'เล่น');
      btn.append(thumb, el('span', 'fit-title', item.name), el('span', 'fit-dur', tagText));
      btn.addEventListener('click', () => os.media.play(item));
      queueEl.appendChild(btn);
    }
  }

  // ---------- Home Pinned Row (Compact 64px Horizontal Pill Cards + Subtle Free Sponsor) ----------
  function renderHome() {
    renderHeroAndQueue();
    const grid = $('pinned-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const pinned = allEntries().filter((e) => e.data.pinned);

    const maxPins = os.state.isPro ? 6 : 5;
    for (const entry of pinned.slice(0, maxPins)) {
      const { data } = entry;
      const pin = el('button', 'pin');
      pin.type = 'button';

      const av = el('span', 'pin-av');
      av.style.background = badgeColor(data.id || data.name);
      if (data.icon && /^https?:\/\//i.test(data.icon)) {
        av.classList.add('has-img');
        const im = el('img');
        im.src = data.icon;
        im.alt = '';
        im.referrerPolicy = 'no-referrer';
        im.addEventListener('error', () => {
          av.classList.remove('has-img');
          av.textContent = badgeText(data.name);
        });
        av.appendChild(im);
      } else {
        av.textContent = badgeText(data.name);
      }

      const info = el('span', 'pin-info');
      const metaLabel = data.openMode === 'newtab' ? 'แท็บใหม่' : (TYPE_LABELS[data.type] || data.type);
      info.append(el('div', 'pin-name', data.name), el('div', 'pin-meta', metaLabel));
      pin.append(av, info);
      pin.addEventListener('click', () => openEntry(entry));
      grid.appendChild(pin);
    }

    // Subtle Free-tier Sponsor / Pro trial tile (replaces heavy banner; hidden for Pro)
    if (!os.state.isPro) {
      const sp = el('button', 'pin sponsor');
      sp.type = 'button';
      const av = el('span', 'pin-av');
      av.style.background = 'var(--bg-raised)';
      av.style.color = 'var(--accent-text)';
      av.textContent = 'Pro';
      const info = el('span', 'pin-info');
      info.append(el('div', 'pin-name', 'ทดลอง Pro ฟรี 7 วัน'), el('div', 'pin-meta', 'ผู้สนับสนุน · Free'));
      sp.append(av, info);
      sp.addEventListener('click', () => os.system.qrSync.open());
      grid.appendChild(sp);
    }

    if (!grid.children.length) {
      grid.appendChild(el('div', 'empty', 'ยังไม่ได้ปักหมุดแอป กด "จัดการ" เพื่อเลือก'));
    }
  }

  function renderManageList() {
    const list = $('manage-list');
    if (!list) return;
    list.innerHTML = '';
    for (const entry of allEntries()) {
      const { kind, data } = entry;
      const row = el('div', 'manage-row');
      const pinBtn = iconButton('pin', data.pinned ? 'เอาออกจากหน้าหลัก' : 'ปักหมุดไว้หน้าหลัก', () => togglePin(kind, data.id));
      pinBtn.setAttribute('aria-pressed', String(Boolean(data.pinned)));

      const info = el('button', 'manage-info');
      info.type = 'button';
      info.append(appIcon(data, TYPE_ICONS[data.type] || 'globe', 'row-icon'), el('span', 'manage-name', data.name), el('span', 'manage-type', entryLabel(entry)));
      info.addEventListener('click', () => { closeModal('modal-manage'); openEntry(entry); });

      row.append(pinBtn, info);
      if (kind === 'item') {
        const editBtn = el('button', 'btn btn-sm btn-ghost', 'แก้ไข');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => openItemModal(data));
        row.appendChild(editBtn);
      }
      list.appendChild(row);
    }
  }

  function openItemModal(item = null, presetType = null) {
    $('modal-item-title').textContent = item ? 'แก้ไขช่อง' : 'เพิ่มแอปหรือช่อง';
    $('item-id').value = item?.id || '';
    $('item-name').value = item?.name || '';
    $('item-url').value = item?.url || '';
    $('item-type').value = item?.type || presetType || 'auto';
    $('item-open-mode').value = item?.openMode || 'embed';
    $('item-group').value = item?.group || (presetType === 'hls' ? 'ทีวีสด' : presetType === 'audio' ? 'วิทยุสด' : '');
    $('item-icon').value = item?.icon || '';
    $('item-pinned').checked = item ? Boolean(item.pinned) : true;
    $('btn-delete-item')?.classList.toggle('hidden', !item);
    if ($('btn-delete-item')) {
      $('btn-delete-item').onclick = () => {
        if (!item) return;
        os.state.items = os.state.items.filter((x) => x.id !== item.id);
        os.system.persistData();
        closeModal('modal-item');
        showToast(`ลบ "${item.name}" แล้ว`);
      };
    }
    openModal('modal-item');
    $('item-name').focus();
  }

  function saveItemFromForm() {
    const id = $('item-id').value.trim();
    const name = $('item-name').value.trim();
    const url = $('item-url').value.trim();
    const rawType = $('item-type').value;
    const openMode = $('item-open-mode').value;
    const group = $('item-group').value.trim() || 'ทั่วไป';
    const iconUrl = $('item-icon').value.trim();
    const pinned = $('item-pinned').checked;
    if (!name || !url) { showToast('กรอกชื่อและลิงก์ก่อน'); return; }

    let type = rawType;
    if (type === 'auto') {
      const resolved = resolveMediaSource(url, 'auto', os.runtimeOptions());
      type = resolved.ok ? resolved.type : 'web';
    }
    const existing = id ? os.state.items.find((x) => x.id === id) : null;
    const record = { ...(existing || {}), id: id || `item-${Date.now()}`, name, url, type, openMode, group, icon: iconUrl, pinned };
    if (existing) os.state.items = os.state.items.map((x) => (x.id === id ? record : x));
    else os.state.items.unshift(record);

    os.system.persistData();
    closeModal('modal-item');
    showToast(existing ? `อัปเดต "${name}" แล้ว` : `เพิ่ม "${name}" แล้ว`);
  }

  async function openLink(raw) {
    const channel = parseChannelInput(raw);
    if (channel) { searchView.openChannel(channel); return; }
    searchView.close();
    if (isM3uPlaylistUrl(raw)) { await onImportM3uUrl?.(normalizeUrl(raw)); return; }
    const resolved = resolveMediaSource(raw, 'auto', os.runtimeOptions());
    if (!resolved.ok) { showToast(resolved.error); return; }
    os.media.play({ id: `temp-${Date.now()}`, name: raw, url: raw, type: resolved.type, openMode: 'embed', group: 'ลิงก์ด่วน' });
  }

  async function handleSearchSubmit() {
    const raw = $('omnibox-input').value.trim();
    if (!raw) { $('omnibox-input').focus(); return; }
    if (!isLikelyUrlOrMedia(raw)) {
      addRecentSearch(raw);
      searchView.search(raw);
      return;
    }
    await openLink(raw);
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(os.system.exportBackupPayload(), null, 2)], { type: 'application/json' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = `blipplay-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Subscribe to OS Bus
  os.bus.on('data:changed', () => { renderHome(); renderManageList(); });
  os.bus.on('auth:changed', renderHome);
  os.bus.on('media:loaded', ({ item }) => { resumeItem = item; renderHeroAndQueue(); });
  os.bus.on('media:resume_available', (item) => { resumeItem = item; renderHeroAndQueue(); });
  os.bus.on('media:queue', renderHeroAndQueue);

  // Home Hero buttons & Launcher Cards
  $('btn-hero-restart')?.addEventListener('click', () => os.apps.open('youtube'));
  $('btn-home-see-queue')?.addEventListener('click', () => os.apps.open('tv'));
  for (const card of document.querySelectorAll('[data-launch-app]')) {
    card.addEventListener('click', () => {
      const target = card.dataset.launchApp;
      if (target === 'qr') os.system.qrSync.open();
      else os.apps.open(target);
    });
  }
  $('btn-results-report')?.addEventListener('click', () => {
    os.system.feedback.open('video_error', $('results-state')?.querySelector('[data-results-msg]')?.textContent || '');
  });

  // YouTube Category Filter Chips (car-03-youtube.png)
  for (const chip of document.querySelectorAll('#yt-chips .chip')) {
    chip.addEventListener('click', () => {
      for (const c of document.querySelectorAll('#yt-chips .chip')) {
        c.setAttribute('aria-pressed', String(c === chip));
      }
      const q = chip.dataset.ytQ || '';
      if (q) searchView.search(q);
      else searchView.showPopular();
    });
  }

  // Omnibox Search + Suggest
  const input = $('omnibox-input');
  input?.addEventListener('input', () => $('btn-omnibox-clear')?.classList.toggle('hidden', !input.value));
  $('btn-omnibox-clear')?.addEventListener('click', () => {
    input.value = '';
    $('btn-omnibox-clear').classList.add('hidden');
    searchView.close();
    os.apps.syncDock('home');
    input.focus();
  });
  if (input) {
    createSuggest({
      input,
      box: $('suggest'),
      getEntries: allEntries,
      getRecent: loadRecentSearches,
      isUrl: isLikelyUrlOrMedia,
      iconFor: entryIcon,
      labelFor: entryLabel,
      onSearch: (q) => {
        input.value = q;
        $('btn-omnibox-clear')?.classList.remove('hidden');
        handleSearchSubmit();
      },
      onOpenUrl: (q) => openLink(q),
      onPickEntry: (entry) => openEntry(entry)
    });
  }
  $('omnibox-form')?.addEventListener('submit', (e) => { e.preventDefault(); handleSearchSubmit(); });

  // Manage, Add/Edit, M3U & Backup
  $('btn-open-manage')?.addEventListener('click', () => { renderManageList(); openModal('modal-manage'); });
  $('btn-manage-add')?.addEventListener('click', () => openItemModal());
  $('form-item')?.addEventListener('submit', (e) => { e.preventDefault(); saveItemFromForm(); });
  $('btn-import-m3u-text')?.addEventListener('click', () => onImportM3uText?.($('m3u-text-input').value));
  $('btn-import-m3u-url')?.addEventListener('click', () => {
    const rawUrl = $('m3u-url-input').value.trim();
    if (rawUrl) onImportM3uUrl?.(rawUrl);
    else showToast('วาง URL เพลย์ลิสต์ก่อน');
  });
  $('btn-export-json')?.addEventListener('click', exportBackup);
  $('input-import-json')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      os.system.importBackupPayload(JSON.parse(await file.text()));
      os.system.reloadFromStorage();
      os.system.qrSync.pushCloudState();
      showToast('นำเข้าข้อมูลสำรองแล้ว');
    } catch (err) {
      showToast(`นำเข้าไม่สำเร็จ: ${err.message}`);
    }
    e.target.value = '';
  });
  $('btn-reset-defaults')?.addEventListener('click', () => {
    os.system.resetAllData();
    os.system.reloadFromStorage();
    showToast('รีเซ็ตเป็นค่าเริ่มต้นแล้ว');
  });

  // Register Home & YouTube apps with Blip OS Router
  os.apps.register('home', {
    onEnter: () => {
      searchView.close();
      renderHome();
    }
  });
  os.apps.register('youtube', {
    onEnter: () => {
      for (const c of document.querySelectorAll('#yt-chips .chip')) {
        c.setAttribute('aria-pressed', String(!c.dataset.ytQ));
      }
      searchView.showPopular();
    }
  });

  return { renderHome, renderManageList, openItemModal, openEntry, VIEW_TYPES };
}
