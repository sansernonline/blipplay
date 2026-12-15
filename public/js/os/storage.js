// LocalStorage persistence for channels, apps, settings, and playback history.
import { DEFAULT_APPS, DEFAULT_ITEMS, DEFAULT_SETTINGS, MUSIC_PRESETS, PIN_ON_UPGRADE, REMOVE_ON_UPGRADE, REPLACE_ON_UPGRADE, SCHEMA_VERSION, THAI_FREE_TV_CHANNELS } from '../apps/default-config.js';
import { DEFAULT_PINS, STARTER_VIDEOS } from '../apps/phase1-data.js';

const KEYS = {
  apps: 'drivecast_v1_apps',
  items: 'drivecast_v1_items',
  settings: 'drivecast_v1_settings',
  lastId: 'drivecast_v1_last_item',
  recent: 'drivecast_v1_recent_searches',
  schema: 'drivecast_v1_schema',
  pins: 'blipplay_pins_v1',
  queue: 'blipplay_queue_v1',
  nowHero: 'blipplay_now_hero_v1',
  tvHealth: 'blipplay_tv_health_v1',
  theaterNotify: 'blipplay_theater_notify_v1'
};

// owner 2026-12-15: each app keeps its own queue
const APP_QUEUE_KEYS = {
  youtube: 'blipplay_queue_v1', // the player's own queue (loadQueue): one YouTube queue only
  music: 'blipplay_queue_music_v1',
  tv: 'blipplay_queue_tv_v1'
};
export const QUEUE_APPS = Object.keys(APP_QUEUE_KEYS);

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    const parsed = JSON.parse(raw);
    return parsed ?? structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadApps() {
  const stored = readJson(KEYS.apps, DEFAULT_APPS);
  if (!Array.isArray(stored) || !stored.length) return structuredClone(DEFAULT_APPS);
  // Ensure legacy cached apps get a boolean pinned flag
  return stored.map((app) => ({
    ...app,
    pinned: typeof app.pinned === 'boolean' ? app.pinned : true
  }));
}

/**
 * One-time upgrade of data saved by an older version:
 * v2 adds new default apps and pins the DRM new-tab apps (Netflix, Disney+),
 * v3 removes default items that were dropped (Costa Rica clip),
 * v4 turns the "YouTube (Full Site)" new-tab app into the in-app YouTube app.
 */
export function upgradeSavedData() {
  try {
    const version = Number(localStorage.getItem(KEYS.schema)) || 1;
    if (version >= SCHEMA_VERSION) return;
    const hasSavedApps = Boolean(localStorage.getItem(KEYS.apps));
    if (version < 2 && hasSavedApps) {
      const apps = loadApps();
      const knownIds = new Set(apps.map((a) => a.id));
      const added = DEFAULT_APPS.filter((a) => !knownIds.has(a.id));
      const upgraded = [...apps, ...structuredClone(added)].map((a) =>
        PIN_ON_UPGRADE.includes(a.id) ? { ...a, pinned: true } : a
      );
      saveApps(upgraded);
    }
    if (version < 3 && localStorage.getItem(KEYS.items)) {
      saveItems(loadItems().filter((item) => !REMOVE_ON_UPGRADE.includes(item.id)));
    }
    if (version < 4 && localStorage.getItem(KEYS.apps)) {
      saveApps(loadApps().map((app) => {
        const fresh = DEFAULT_APPS.find((d) => d.id === app.id);
        return fresh && REPLACE_ON_UPGRADE.includes(app.id) ? { ...structuredClone(fresh), pinned: app.pinned } : app;
      }));
    }
    if (version < 5 && localStorage.getItem(KEYS.items)) {
      const existing = loadItems();
      const knownIds = new Set(existing.map((i) => i.id));
      const newThai = THAI_FREE_TV_CHANNELS.filter((ch) => !knownIds.has(ch.id));
      if (newThai.length) saveItems([...structuredClone(newThai), ...existing]);
    }
    if (version < 6 && localStorage.getItem(KEYS.items)) {
      const existing = loadItems();
      const knownIds = new Set(existing.map((i) => i.id));
      const newMusic = MUSIC_PRESETS.filter((m) => !knownIds.has(m.id));
      if (newMusic.length) saveItems([...structuredClone(newMusic), ...existing]);
    }
    localStorage.setItem(KEYS.schema, String(SCHEMA_VERSION));
  } catch {
    // storage blocked (private mode): defaults are used each visit anyway
  }
}

export function saveApps(apps) {
  return writeJson(KEYS.apps, apps);
}

export function loadItems() {
  const stored = readJson(KEYS.items, DEFAULT_ITEMS);
  return Array.isArray(stored) ? stored : structuredClone(DEFAULT_ITEMS);
}

export function saveItems(items) {
  return writeJson(KEYS.items, items);
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(KEYS.settings, DEFAULT_SETTINGS) };
}

export function saveSettings(settings) {
  return writeJson(KEYS.settings, settings);
}

export function loadLastItemId() {
  try {
    return localStorage.getItem(KEYS.lastId) || null;
  } catch {
    return null;
  }
}

export function saveLastItemId(id) {
  try {
    if (id) localStorage.setItem(KEYS.lastId, id);
  } catch {
    // ignore quota errors
  }
}

const MAX_RECENT_SEARCHES = 8;

export function loadRecentSearches() {
  const list = readJson(KEYS.recent, []);
  return Array.isArray(list) ? list.filter((q) => typeof q === 'string') : [];
}

/** Newest first, no duplicates (case-insensitive), capped at MAX_RECENT_SEARCHES. */
export function addRecentSearch(query) {
  const q = query.trim();
  if (!q) return;
  const rest = loadRecentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase());
  writeJson(KEYS.recent, [q, ...rest].slice(0, MAX_RECENT_SEARCHES));
}

export function loadPins() {
  const stored = readJson(KEYS.pins, null);
  return Array.isArray(stored) ? stored : structuredClone(DEFAULT_PINS);
}

export function savePins(pins) {
  return writeJson(KEYS.pins, Array.isArray(pins) ? pins : []);
}

export function loadQueue() {
  const stored = readJson(KEYS.queue, null);
  return Array.isArray(stored) ? stored : structuredClone(STARTER_VIDEOS.slice(1, 6));
}

export function saveQueue(queue) {
  return writeJson(KEYS.queue, Array.isArray(queue) ? queue : []);
}

export function loadAppQueue(app) {
  const stored = readJson(APP_QUEUE_KEYS[app], []);
  return Array.isArray(stored) ? stored : [];
}

export function saveAppQueue(app, items) {
  return writeJson(APP_QUEUE_KEYS[app], items);
}

export function loadNowHero() {
  return readJson(KEYS.nowHero, {
    app: 'player',
    video: STARTER_VIDEOS[0],
    progressPct: 38,
    remainingText: '10:46'
  });
}

export function saveNowHero(hero) {
  return writeJson(KEYS.nowHero, hero);
}

export function loadTvHealth() {
  return readJson(KEYS.tvHealth, {});
}

export function saveTvHealth(health) {
  return writeJson(KEYS.tvHealth, health || {});
}

export function loadTheaterNotify() {
  try { return localStorage.getItem(KEYS.theaterNotify) === '1'; } catch { return false; }
}

export function saveTheaterNotify(val) {
  try { localStorage.setItem(KEYS.theaterNotify, val ? '1' : '0'); } catch { /* ignore */ }
}

export function resetAllData() {
  [...Object.values(KEYS), ...Object.values(APP_QUEUE_KEYS)].forEach((k) => {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  });
  try { localStorage.setItem(KEYS.schema, String(SCHEMA_VERSION)); } catch { /* ignore */ }
}

export function exportBackupPayload() {
  return {
    version: 2,
    phase: 1,
    exportedAt: new Date().toISOString(),
    pins: loadPins(),
    queue: loadQueue(),
    nowHero: loadNowHero(),
    settings: loadSettings()
  };
}

export function importBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('ไฟล์สำรองข้อมูลไม่ถูกต้อง');
  }
  if (Array.isArray(payload.apps)) saveApps(payload.apps);
  if (Array.isArray(payload.items)) saveItems(payload.items);
  if (payload.settings && typeof payload.settings === 'object') {
    saveSettings({ ...DEFAULT_SETTINGS, ...payload.settings });
  }
}
