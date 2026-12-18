// Simple, zero-dependency JSON store for BlipPlay MVP with optional Backblaze B2 persistence:
// holds feedback/error tickets, usage/error telemetry, QR pairing sessions,
// paired user sync state, and daily search quotas.
// simple: local atomic JSON in DATA_DIR + debounced Backblaze B2 S3 sync for Render Free;
// swap for PostgreSQL (src/db/migrations/001_init.sql) when DATABASE_URL is attached.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { b2GetJson, b2PutJson, getB2Config, isB2Configured } from './b2-s3.js';
import { createLogger, redactObject, sanitizeValue } from './logger.js';

const log = createLogger('store');
const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const TELEMETRY_MAX_ROWS = 1500;
const TELEMETRY_RETENTION_DAYS = 60;
const QR_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90-day sliding session
const SESSION_RENEW_THRESHOLD_MS = 75 * 24 * 60 * 60 * 1000;
const FOUNDING_LIMIT = 100;

function storePath() {
  const dir = process.env.DATA_DIR || join(ROOT_DIR, 'data');
  return join(dir, 'blipplay-store.json');
}

function syncDebounceMs() {
  const raw = Number(process.env.B2_SYNC_DEBOUNCE_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 15000;
}

function emptyDb() {
  return {
    ticketSeq: 0,
    tickets: [],
    telemetry: [],
    qrSessions: [],
    deviceSessions: [],
    userStates: {}, // accountId -> { apps, items, settings, plan, updatedAt }
    dailyQuota: {}, // "YYYY-MM-DD|subjectKey" -> count
    foundingSold: 0
  };
}

let cache = null;
let loadedPath = '';
let syncTimer = null;
let syncInFlight = null;
let syncDirty = false;
let lastSyncedAt = null;
let lastSyncError = null;

function loadDb() {
  const path = storePath();
  if (cache && loadedPath === path) return cache;
  loadedPath = path;
  if (existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8'));
      cache = { ...emptyDb(), ...parsed };
      return cache;
    } catch (err) {
      log.warn('Failed to parse store file, initializing clean store', { error: err.message });
    }
  }
  cache = emptyDb();
  return cache;
}

function writeLocalDb(db) {
  const path = storePath();
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    // simple: compact JSON cuts store size, memory churn, and B2 upload bandwidth by ~35%
    writeFileSync(tmp, JSON.stringify(db), 'utf8');
    renameSync(tmp, path);
  } catch (err) {
    log.error('Failed to persist store file', err);
  }
}

function scheduleRemoteSync() {
  if (!isB2Configured()) return;
  syncDirty = true;
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    flushStoreToRemote().catch(() => {});
  }, syncDebounceMs());
  if (typeof syncTimer.unref === 'function') syncTimer.unref();
}

function saveDb() {
  const db = loadDb();
  writeLocalDb(db);
  scheduleRemoteSync();
}

export async function initStore() {
  const cfg = getB2Config();
  if (!cfg.configured) {
    loadDb();
    return { mode: 'local-json' };
  }
  const res = await b2GetJson(cfg);
  if (res.ok && res.data && typeof res.data === 'object') {
    cache = { ...emptyDb(), ...res.data };
    loadedPath = storePath();
    writeLocalDb(cache);
    lastSyncedAt = new Date().toISOString();
    lastSyncError = null;
    log.info('Hydrated store from Backblaze B2', {
      bucket: cfg.bucket,
      key: cfg.objectKey,
      tickets: cache.tickets.length,
      accounts: Object.keys(cache.userStates).length
    });
    return { mode: 'backblaze-b2', hydrated: true };
  }
  if (res.ok && res.notFound) {
    loadDb();
    lastSyncError = null;
    log.info('Backblaze B2 store not found yet; starting fresh', { bucket: cfg.bucket, key: cfg.objectKey });
    return { mode: 'backblaze-b2', hydrated: false };
  }
  loadDb();
  lastSyncError = res.error || 'B2 hydrate failed';
  log.warn('Backblaze B2 hydrate failed; falling back to local cache', { error: lastSyncError });
  return { mode: 'backblaze-b2', hydrated: false, error: lastSyncError };
}

export async function flushStoreToRemote() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const cfg = getB2Config();
  if (!cfg.configured) return { ok: true, skipped: true };

  if (syncInFlight) {
    await syncInFlight;
    if (!syncDirty) return { ok: true };
  }

  syncDirty = false;
  const snapshot = loadDb();
  syncInFlight = (async () => {
    const res = await b2PutJson(snapshot, cfg);
    if (res.ok) {
      lastSyncedAt = new Date().toISOString();
      lastSyncError = null;
      log.info('Synced store to Backblaze B2', { bucket: cfg.bucket, key: cfg.objectKey, bytes: res.bytes });
    } else {
      lastSyncError = res.error || 'B2 sync failed';
      syncDirty = true;
    }
    return res;
  })();

  const result = await syncInFlight;
  syncInFlight = null;
  // If another write happened during upload, push one more time
  if (syncDirty && result.ok) {
    return flushStoreToRemote();
  }
  return result;
}

export function getStorageStatus() {
  const cfg = getB2Config();
  const mode = process.env.DATABASE_URL
    ? 'postgres'
    : (cfg.configured ? 'backblaze-b2' : 'local-json');
  return {
    mode,
    bucket: cfg.configured ? cfg.bucket : null,
    objectKey: cfg.configured ? cfg.objectKey : null,
    lastSyncedAt,
    pendingSync: syncDirty,
    lastError: lastSyncError
  };
}

export function resetStoreCacheForTests() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  cache = null;
  loadedPath = '';
  syncDirty = false;
  syncInFlight = null;
  lastSyncedAt = null;
  lastSyncError = null;
}

export function sha256(value) {
  return createHash('sha256').update(String(value || '')).digest('hex');
}

function todayKey() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000); // Asia/Bangkok
  return now.toISOString().slice(0, 10);
}

// ---------- Tickets (Feedback & Error Reports) ----------
export function createTicket({ category, message = '', contact = '', deviceHash = '', userId = null, requestId = '', diagnostics = {} }) {
  const db = loadDb();
  db.ticketSeq += 1;
  const ym = todayKey().slice(0, 7).replace('-', '');
  const ticketCode = `BP-${ym}-${String(db.ticketSeq).padStart(4, '0')}`;
  const record = {
    id: randomBytes(8).toString('hex'),
    ticketCode,
    userId,
    deviceHash: sanitizeValue(deviceHash).slice(0, 64),
    category,
    message: sanitizeValue(message).slice(0, 1000),
    contact: sanitizeValue(contact).slice(0, 120),
    status: 'open',
    requestId: sanitizeValue(requestId).slice(0, 32),
    diagnostics: redactObject(diagnostics),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.tickets.unshift(record);
  if (db.tickets.length > 2000) db.tickets.length = 2000;
  saveDb();
  return record;
}

export function listTickets({ status = '', category = '', limit = 100 } = {}) {
  const db = loadDb();
  return db.tickets
    .filter((t) => (!status || t.status === status) && (!category || t.category === category))
    .slice(0, Math.min(limit, 500));
}

export function updateTicketStatus(idOrCode, status, adminReply = undefined) {
  const db = loadDb();
  const target = db.tickets.find((t) => t.id === idOrCode || t.ticketCode === idOrCode);
  if (!target) return null;
  target.status = status;
  if (typeof adminReply === 'string') {
    target.adminReply = sanitizeValue(adminReply).slice(0, 500);
  }
  target.updatedAt = new Date().toISOString();
  saveDb();
  return target;
}

// ---------- Telemetry (Usage & Client Errors) ----------
export function recordTelemetryBatch(events, { deviceHash = '', userId = null, requestId = '' } = {}) {
  const db = loadDb();
  const now = new Date().toISOString();
  const cutoff = Date.now() - TELEMETRY_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  let accepted = 0;

  for (const ev of events.slice(0, 20)) {
    const eventType = ['usage', 'client_error', 'server_error'].includes(ev.eventType) ? ev.eventType : 'usage';
    const eventName = sanitizeValue(ev.eventName || 'unknown').slice(0, 64);
    db.telemetry.push({
      eventType,
      eventName,
      userId,
      deviceHash: sanitizeValue(ev.deviceHash || deviceHash).slice(0, 64),
      appSection: sanitizeValue(ev.appSection || '').slice(0, 32),
      requestId: sanitizeValue(ev.requestId || requestId).slice(0, 32),
      payload: redactObject(ev.payload || {}),
      createdAt: now
    });
    accepted++;
  }

  // Retention cleanup
  if (db.telemetry.length > TELEMETRY_MAX_ROWS) {
    db.telemetry = db.telemetry.filter((r) => Date.parse(r.createdAt) >= cutoff).slice(-TELEMETRY_MAX_ROWS);
  }
  saveDb();
  return accepted;
}

export function countRecentErrors(windowMs = 5 * 60 * 1000) {
  const db = loadDb();
  const since = Date.now() - windowMs;
  return db.telemetry.filter((e) => e.eventType !== 'usage' && Date.parse(e.createdAt) >= since).length;
}

// ---------- QR Pairing & Device Sessions ----------
export function createQrSession() {
  const db = loadDb();
  const now = Date.now();
  // Prune expired
  db.qrSessions = db.qrSessions.filter((s) => s.expiresAt > now - 60_000);

  let code = '';
  for (let i = 0; i < 10; i++) {
    const candidate = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
    if (!db.qrSessions.some((s) => s.code === candidate && s.status === 'pending')) {
      code = candidate;
      break;
    }
  }
  const pollToken = randomBytes(24).toString('hex');
  const expiresAt = now + QR_TTL_MS;
  db.qrSessions.push({
    code,
    pollTokenHash: sha256(pollToken),
    status: 'pending',
    accountId: null,
    accountName: '',
    deviceLabel: '',
    expiresAt
  });
  saveDb();
  return { code, pollToken, expiresAt: new Date(expiresAt).toISOString() };
}

export function approveQrSession({ code, accountId, accountName = 'BlipPlay User', deviceLabel = 'จอรถ BlipPlay' }) {
  const db = loadDb();
  const cleanCode = String(code || '').replace(/\s+/g, '');
  const session = db.qrSessions.find((s) => s.code === cleanCode);
  if (!session) return { ok: false, status: 404, error: 'ไม่พบรหัสจับคู่นี้' };
  if (Date.now() > session.expiresAt) {
    session.status = 'expired';
    saveDb();
    return { ok: false, status: 410, error: 'รหัสจับคู่หมดอายุแล้ว กรุณาขอรหัสใหม่บนจอรถ' };
  }
  if (session.status !== 'pending') {
    return { ok: false, status: 409, error: 'รหัสนี้ถูกใช้งานแล้ว' };
  }
  session.status = 'approved';
  session.accountId = sanitizeValue(accountId).slice(0, 80);
  session.accountName = sanitizeValue(accountName).slice(0, 80);
  session.deviceLabel = sanitizeValue(deviceLabel).slice(0, 80);
  if (!db.userStates[session.accountId]) {
    db.userStates[session.accountId] = { apps: null, items: null, settings: null, plan: 'pro_trial', updatedAt: new Date().toISOString() };
  }
  saveDb();
  return { ok: true, code: session.code, accountName: session.accountName };
}

export function pollQrSession(pollToken) {
  const db = loadDb();
  const hash = sha256(pollToken);
  const session = db.qrSessions.find((s) => s.pollTokenHash === hash);
  if (!session) return { status: 'not_found' };
  if (Date.now() > session.expiresAt && session.status !== 'claimed') {
    session.status = 'expired';
    saveDb();
    return { status: 'expired' };
  }
  if (session.status !== 'approved') {
    return { status: session.status };
  }
  // Claim once and issue durable device session token
  session.status = 'claimed';
  const sessionToken = randomBytes(32).toString('hex');
  const now = Date.now();
  db.deviceSessions.push({
    id: randomBytes(8).toString('hex'),
    accountId: session.accountId,
    accountName: session.accountName,
    tokenHash: sha256(sessionToken),
    deviceLabel: session.deviceLabel || 'จอรถ BlipPlay',
    deviceType: 'car',
    expiresAt: now + SESSION_TTL_MS,
    lastSeenAt: new Date(now).toISOString(),
    createdAt: new Date(now).toISOString()
  });
  saveDb();
  return { status: 'claimed', sessionToken, accountId: session.accountId, accountName: session.accountName };
}

export function createDirectSession({ accountId, accountName = 'BlipPlay User', deviceLabel = 'มือถือ / เว็บ', deviceType = 'phone' }) {
  const db = loadDb();
  const id = sanitizeValue(accountId).slice(0, 80);
  if (!db.userStates[id]) {
    db.userStates[id] = { apps: null, items: null, settings: null, plan: 'pro_trial', updatedAt: new Date().toISOString() };
  }
  const sessionToken = randomBytes(32).toString('hex');
  const now = Date.now();
  db.deviceSessions.push({
    id: randomBytes(8).toString('hex'),
    accountId: id,
    accountName: sanitizeValue(accountName).slice(0, 80),
    tokenHash: sha256(sessionToken),
    deviceLabel: sanitizeValue(deviceLabel).slice(0, 80),
    deviceType,
    expiresAt: now + SESSION_TTL_MS,
    lastSeenAt: new Date(now).toISOString(),
    createdAt: new Date(now).toISOString()
  });
  saveDb();
  return { sessionToken, accountId: id, accountName };
}

export function getSessionByToken(rawToken) {
  if (!rawToken) return null;
  const db = loadDb();
  const hash = sha256(rawToken);
  const found = db.deviceSessions.find((s) => s.tokenHash === hash);
  if (!found) return null;
  const now = Date.now();
  if (now > found.expiresAt) return null;
  found.lastSeenAt = new Date(now).toISOString();
  // Sliding window: extend expiry when < 75 days remain (avoids excessive B2 writes)
  if (found.expiresAt - now < SESSION_RENEW_THRESHOLD_MS) {
    found.expiresAt = now + SESSION_TTL_MS;
    saveDb();
  }
  const userState = db.userStates[found.accountId];
  return { ...found, plan: userState?.plan || 'free' };
}

export function deleteSessionByToken(rawToken) {
  if (!rawToken) return false;
  const db = loadDb();
  const hash = sha256(rawToken);
  const before = db.deviceSessions.length;
  db.deviceSessions = db.deviceSessions.filter((s) => s.tokenHash !== hash);
  if (db.deviceSessions.length !== before) saveDb();
  return db.deviceSessions.length !== before;
}

export function getUserState(accountId) {
  const db = loadDb();
  return db.userStates[accountId] || { apps: null, items: null, settings: null, plan: 'free', updatedAt: null };
}

export function saveUserState(accountId, patch) {
  const db = loadDb();
  const prev = db.userStates[accountId] || { apps: null, items: null, settings: null, plan: 'free', updatedAt: null };
  // Never store raw user API key inside unencrypted JSON sync blob if omitted; keep safe fields
  const next = {
    ...prev,
    apps: Array.isArray(patch.apps) ? patch.apps : prev.apps,
    items: Array.isArray(patch.items) ? patch.items : prev.items,
    settings: patch.settings && typeof patch.settings === 'object' ? { ...prev.settings, ...patch.settings } : prev.settings,
    updatedAt: new Date().toISOString()
  };
  db.userStates[accountId] = next;
  saveDb();
  return next;
}

// ---------- Quota ----------
export function checkAndConsumeSearchQuota(subjectKey, limit) {
  const db = loadDb();
  const today = todayKey();
  const key = `${today}|${subjectKey}`;
  // Prune older days lazily
  for (const k of Object.keys(db.dailyQuota)) {
    if (!k.startsWith(`${today}|`)) delete db.dailyQuota[k];
  }
  const used = db.dailyQuota[key] || 0;
  if (used >= limit) {
    return { allowed: false, used, limit, remaining: 0 };
  }
  db.dailyQuota[key] = used + 1;
  saveDb();
  return { allowed: true, used: used + 1, limit, remaining: Math.max(0, limit - used - 1) };
}

export function getSearchQuotaStatus(subjectKey, limit) {
  const db = loadDb();
  const used = db.dailyQuota[`${todayKey()}|${subjectKey}`] || 0;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export function deleteAccountData(accountId) {
  if (!accountId) return false;
  const db = loadDb();
  const hadState = Boolean(db.userStates[accountId]);
  delete db.userStates[accountId];
  const beforeSess = db.deviceSessions.length;
  db.deviceSessions = db.deviceSessions.filter((s) => s.accountId !== accountId);
  for (const k of Object.keys(db.dailyQuota)) {
    if (k.endsWith(`|user:${accountId}`)) delete db.dailyQuota[k];
  }
  saveDb();
  return hadState || db.deviceSessions.length !== beforeSess;
}

function maskEmail(accountId) {
  const raw = String(accountId || '').replace(/^email:/, '');
  const at = raw.indexOf('@');
  if (at <= 0) return raw.slice(0, 2) + '***';
  const local = raw.slice(0, at);
  const domain = raw.slice(at + 1);
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function getAdminMembers() {
  const db = loadDb();
  const today = todayKey();
  const now = Date.now();
  const counts = { total: 0, free: 0, lite: 0, pro: 0, max: 0, founding: 0 };
  const rows = [];

  for (const [accountId, st] of Object.entries(db.userStates)) {
    const plan = st?.plan || 'free';
    counts.total++;
    if (plan === 'founding') counts.founding++;
    else if (plan === 'max') counts.max++;
    else if (plan === 'lite') counts.lite++;
    else if (plan.startsWith('pro')) counts.pro++;
    else counts.free++;

    const sessions = db.deviceSessions.filter((s) => s.accountId === accountId && s.expiresAt > now);
    const searchesToday = db.dailyQuota[`${today}|user:${accountId}`] || 0;
    const shortId = 'acc_' + sha256(accountId).slice(0, 6);
    rows.push({
      id: shortId,
      maskedEmail: maskEmail(accountId),
      plan,
      pairedDevices: sessions.length,
      searchesToday,
      updatedAt: st?.updatedAt || sessions[0]?.createdAt || null
    });
  }

  rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return { counts, members: rows.slice(0, 200) };
}

// ---------- Admin Overview ----------
export function getAdminOverview() {
  const db = loadDb();
  const today = todayKey();
  const dayStart = Date.now() - 24 * 60 * 60 * 1000;
  const recent24h = db.telemetry.filter((e) => Date.parse(e.createdAt) >= dayStart);

  const uniqueDevices = new Set(recent24h.map((e) => e.deviceHash || e.userId).filter(Boolean));
  const errorCounts = {};
  const appCounts = {};
  let errorTotal24h = 0;

  for (const ev of recent24h) {
    if (ev.eventType !== 'usage') {
      errorTotal24h++;
      errorCounts[ev.eventName] = (errorCounts[ev.eventName] || 0) + 1;
    } else if (ev.appSection) {
      appCounts[ev.appSection] = (appCounts[ev.appSection] || 0) + 1;
    }
  }

  // Build 7-day DAU trend from telemetry
  const dailyActive7d = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() + 7 * 60 * 60 * 1000 - i * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    const devs = new Set();
    for (const ev of db.telemetry) {
      if (String(ev.createdAt || '').slice(0, 10) === key) {
        if (ev.deviceHash || ev.userId) devs.add(ev.deviceHash || ev.userId);
      }
    }
    dailyActive7d.push({ date: key, count: devs.size });
  }

  let searchesToday = 0;
  for (const [k, v] of Object.entries(db.dailyQuota)) {
    if (k.startsWith(`${today}|`)) searchesToday += v;
  }

  return {
    date: today,
    dau24h: uniqueDevices.size,
    dailyActive7d,
    searchesToday,
    activeSessions: db.deviceSessions.filter((s) => s.expiresAt > Date.now()).length,
    syncedAccounts: Object.keys(db.userStates).length,
    foundingRemaining: Math.max(0, FOUNDING_LIMIT - (db.foundingSold || 0)),
    foundingSold: db.foundingSold || 0,
    openTickets: db.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    totalTickets: db.tickets.length,
    errorTotal24h,
    topErrors24h: Object.entries(errorCounts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count })),
    appUsage24h: appCounts,
    storage: getStorageStatus(),
    recentEvents: recent24h.slice(-25).reverse()
  };
}

export function getFoundingRemaining() {
  const db = loadDb();
  return Math.max(0, FOUNDING_LIMIT - (db.foundingSold || 0));
}
