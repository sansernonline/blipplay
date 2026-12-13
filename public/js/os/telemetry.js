// Client usage telemetry & automatic error reporting to POST /api/telemetry/batch.
// Keeps an anonymous deviceHash and tracks lastRequestId / lastError for instant Error Tickets.

const DEVICE_KEY = 'blipplay_device_id';
const FLUSH_INTERVAL_MS = 8000;
const queue = [];
let flushTimer = null;
let lastRequestId = '';
let lastError = null;
let activeSection = 'home';

export function getDeviceHash() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `dev_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'dev_ephemeral';
  }
}

export function setActiveSection(section) {
  activeSection = section || 'home';
}

export function recordResponseRequestId(res) {
  const id = res?.headers?.get?.('x-request-id');
  if (id) lastRequestId = id;
}

export function getDiagnosticsSnapshot(extra = {}) {
  return {
    userAgent: navigator.userAgent,
    screen: `${window.innerWidth}x${window.innerHeight}`,
    protocol: window.location.protocol,
    activeSection,
    lastRequestId,
    lastError,
    ...extra
  };
}

export function getLastRequestId() {
  return lastRequestId;
}

export function trackUsage(eventName, section = activeSection, payload = {}) {
  queue.push({ eventType: 'usage', eventName, appSection: section, payload });
  scheduleFlush();
}

export function reportClientError(eventName, section = activeSection, payload = {}) {
  lastError = { eventName, section, message: String(payload?.message || payload?.code || '').slice(0, 200), at: new Date().toISOString() };
  queue.push({ eventType: 'client_error', eventName, appSection: section, payload });
  flushTelemetry(true);
}

function scheduleFlush() {
  if (queue.length >= 10) {
    flushTelemetry(false);
    return;
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushTelemetry(false);
    }, FLUSH_INTERVAL_MS);
  }
}

export function flushTelemetry(useBeacon = false) {
  if (!queue.length) return;
  const batch = queue.splice(0, 20);
  const body = JSON.stringify({ deviceHash: getDeviceHash(), events: batch });
  if (useBeacon && navigator.sendBeacon) {
    try {
      const ok = navigator.sendBeacon('/api/telemetry/batch', new Blob([body], { type: 'application/json' }));
      if (ok) return;
    } catch {
      // fall through to fetch
    }
  }
  fetch('/api/telemetry/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true
  }).catch(() => {});
}

export function initTelemetry() {
  window.addEventListener('error', (e) => {
    reportClientError('window_error', activeSection, {
      message: e.message || 'Unhandled error',
      source: e.filename ? e.filename.split('/').pop() : '',
      line: e.lineno || 0
    });
  });

  window.addEventListener('unhandledrejection', (e) => {
    const msg = e.reason instanceof Error ? e.reason.message : String(e.reason || 'Unhandled rejection');
    reportClientError('unhandled_rejection', activeSection, { message: msg });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushTelemetry(true);
  });

  trackUsage('app_open', 'home', {
    screen: `${window.innerWidth}x${window.innerHeight}`,
    theme: document.documentElement.dataset.theme || 'dark'
  });
}
