// LocalStorage persistence for channels, apps, settings, and playback history.
import { DEFAULT_APPS, DEFAULT_ITEMS, DEFAULT_SETTINGS, MUSIC_PRESETS, PIN_ON_UPGRADE, REMOVE_ON_UPGRADE, REPLACE_ON_UPGRADE, SCHEMA_VERSION, THAI_FREE_TV_CHANNELS } from '../apps/default-config.js';

const KEYS = {
  apps: 'drivecast_v1_apps',
  items: 'drivecast_v1_items',
  settings: 'drivecast_v1_settings',
  lastId: 'drivecast_v1_last_item',
  recent: 'drivecast_v1_recent_searches',
  schema: 'drivecast_v1_schema'
};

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

export function resetAllData() {
  localStorage.removeItem(KEYS.apps);
  localStorage.removeItem(KEYS.items);
  localStorage.removeItem(KEYS.settings);
  localStorage.removeItem(KEYS.lastId);
  localStorage.removeItem(KEYS.recent);
  localStorage.setItem(KEYS.schema, String(SCHEMA_VERSION));
}

export function exportBackupPayload() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    apps: loadApps(),
    items: loadItems(),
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
